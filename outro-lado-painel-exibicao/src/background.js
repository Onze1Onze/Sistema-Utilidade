import OBR from "https://cdn.jsdelivr.net/npm/@owlbear-rodeo/sdk@3.1.0/+esm";
import {
  CHANNEL, META_KEY, LOCAL_CHANNEL, DEFAULT_PUBLICATION,
  TRANSFER_CHUNK_BYTES, MAX_DOCUMENT_BYTES, ACK_TIMEOUT_MS, ACK_RETRIES
} from "./constants.js";
import {
  getDocument, saveDocument, getDraft, savePublication,
  deleteDocument, clearDraft
} from "./storage.js";
import {
  splitBytes, bytesToBase64, base64ToBytes, concatChunks,
  decodeUtf8, hashBytes
} from "./transfer.js";
import { acknowledgementKey, createRequestId, isPublishedState, isRequestId } from "./protocol.js";

let role = "PLAYER";
let currentPublication = { ...DEFAULT_PUBLICATION };
let roomPublicationRevision = 0;
let transferQueue = Promise.resolve();
let playerTransfer = null;
let retryTimer = null;
let retryVersion = null;
let retryCount = 0;
let lastCommittedRequestId = null;
const pendingAcknowledgements = new Map();
const lastRequestAt = new Map();
const activeSnapshotConnections = new Set();
const localChannel = typeof BroadcastChannel === "function" ? new BroadcastChannel(LOCAL_CHANNEL) : null;

function replayBufferedOwlbearReady() {
  if (OBR.isReady) return;
  const pending = window.__OL_OBR_READY_BUFFER__;
  if (!pending || pending.replayed) return;
  pending.replayed = true;
  window.dispatchEvent(new MessageEvent("message", { data: pending.data, origin: pending.origin }));
}

function currentRoomPublication(metadata) {
  return metadata?.[META_KEY] ?? { ...DEFAULT_PUBLICATION };
}

function emitLocal(message) {
  try { localChannel?.postMessage(message); } catch (error) {
    console.warn("[Outro Lado — Painel de Exibição] Falha ao notificar a interface:", error);
  }
}

async function handleRoomPublication(metadata) {
  const revision = ++roomPublicationRevision;
  const previousVersion = currentPublication.version;
  const next = currentRoomPublication(metadata);
  currentPublication = { ...DEFAULT_PUBLICATION, ...next };
  await savePublication(currentPublication);
  if (revision !== roomPublicationRevision) return;
  emitLocal({ type: "PUBLICATION_STATE", publication: currentPublication });

  if (role !== "PLAYER") return;
  if (next.status !== "published" || !isPublishedState(next)) {
    clearTimeout(retryTimer);
    retryTimer = null;
    retryVersion = null;
    retryCount = 0;
    playerTransfer = null;
    if (next.status === "removed" && previousVersion && previousVersion !== next.version) {
      await deleteDocument(previousVersion);
    }
    emitLocal({ type: "DOCUMENT_HIDDEN", publication: next });
    return;
  }

  const requestedVersion = next.version;
  const cached = await getDocument(requestedVersion);
  // A delayed IndexedDB read must never restore a document after a newer HIDE,
  // REMOVE, or publication update has already arrived.
  if (revision !== roomPublicationRevision
    || currentPublication.status !== "published"
    || currentPublication.version !== requestedVersion) return;
  if (cached?.html) {
    clearTimeout(retryTimer);
    retryTimer = null;
    retryVersion = null;
    retryCount = 0;
    playerTransfer = null;
    emitLocal({ type: "DOCUMENT_READY", document: cached });
    return;
  }
  requestCurrentPublication(requestedVersion);
}

function scheduleRetry(version) {
  if (role !== "PLAYER" || retryVersion !== version) return;
  clearTimeout(retryTimer);
  const delay = Math.min(15000, 2500 + retryCount * 2500);
  retryTimer = setTimeout(() => {
    if (role !== "PLAYER" || retryVersion !== version) return;
    const active = playerTransfer;
    if (active?.version === version && Date.now() - (active.lastProgressAt ?? active.createdAt) < 12000) {
      retryCount += 1;
      scheduleRetry(version);
      return;
    }
    playerTransfer = null;
    retryCount += 1;
    void sendSnapshotRequest(version);
    scheduleRetry(version);
  }, delay);
}

function requestCurrentPublication(version) {
  if (role !== "PLAYER" || !version) return;
  if (playerTransfer?.version === version && Date.now() - playerTransfer.lastProgressAt < 12000) return;
  if (retryVersion !== version) {
    clearTimeout(retryTimer);
    retryVersion = version;
    retryCount = 0;
  }
  sendSnapshotRequest(version);
  scheduleRetry(version);
}

async function sendSnapshotRequest(version) {
  if (!OBR.isReady || role !== "PLAYER" || currentPublication.version !== version || currentPublication.status !== "published") return;
  try {
    const requestId = createRequestId();
    playerTransfer = { requestId, version, chunks: [], nextIndex: 0, byteLength: 0, chunkCount: 0, fileName: "", createdAt: Date.now(), lastProgressAt: Date.now(), began: false };
    await OBR.broadcast.sendMessage(CHANNEL, {
      type: "snapshot-request",
      requestId,
      version
    }, { destination: "REMOTE" });
  } catch (error) {
    console.warn("[Outro Lado — Painel de Exibição] Falha ao solicitar o documento:", error);
  }
}

function ackKey(message) {
  return acknowledgementKey(message);
}

function resolveAcknowledgement(message, connectionId) {
  const key = ackKey(message);
  if (!key) return false;
  const pending = pendingAcknowledgements.get(key);
  if (!pending || pending.connectionId !== connectionId) return false;
  pending.resolve(true);
  return true;
}

function waitForAcknowledgement(key, connectionId) {
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      pendingAcknowledgements.delete(key);
      resolve(false);
    }, ACK_TIMEOUT_MS);
    pendingAcknowledgements.set(key, {
      connectionId,
      resolve: (value) => {
        clearTimeout(timer);
        pendingAcknowledgements.delete(key);
        resolve(value);
      }
    });
  });
}

async function sendAndConfirm(payload, expectedKey, connectionId) {
  for (let attempt = 0; attempt < ACK_RETRIES; attempt += 1) {
    const acknowledgement = waitForAcknowledgement(expectedKey, connectionId);
    try {
      await OBR.broadcast.sendMessage(CHANNEL, payload, { destination: "REMOTE" });
    } catch (error) {
      pendingAcknowledgements.get(expectedKey)?.resolve(false);
      if (attempt === ACK_RETRIES - 1) throw error;
      continue;
    }
    if (await acknowledgement) return true;
  }
  return false;
}

async function sendSnapshot(request, connectionId) {
  const publication = currentPublication;
  if (publication.status !== "published" || publication.version !== request.version) return;
  const documentRecord = await getDocument(publication.version);
  if (!documentRecord?.html) {
    await OBR.broadcast.sendMessage(CHANNEL, {
      type: "snapshot-error", requestId: request.requestId,
      version: request.version, message: "O documento ativo não está disponível no dispositivo do Mestre."
    }, { destination: "REMOTE" });
    return;
  }

  const bytes = new TextEncoder().encode(documentRecord.html);
  if (bytes.byteLength > MAX_DOCUMENT_BYTES) {
    await OBR.broadcast.sendMessage(CHANNEL, {
      type: "snapshot-error", requestId: request.requestId,
      version: request.version, message: "O documento excede o limite de transferência."
    }, { destination: "REMOTE" });
    return;
  }
  const chunks = splitBytes(bytes, TRANSFER_CHUNK_BYTES);
  const begin = {
    type: "snapshot-begin",
    requestId: request.requestId,
    version: publication.version,
    fileName: documentRecord.fileName,
    byteLength: bytes.byteLength,
    chunkCount: chunks.length
  };
  const ready = await sendAndConfirm(begin, `${request.requestId}:snapshot-ready`, connectionId);
  if (!ready) throw new Error("O jogador não confirmou o início da transferência.");

  for (let index = 0; index < chunks.length; index += 1) {
    const payload = {
      type: "snapshot-chunk",
      requestId: request.requestId,
      version: publication.version,
      index,
      data: bytesToBase64(chunks[index])
    };
    const confirmed = await sendAndConfirm(payload, `${request.requestId}:snapshot-ack:${index}`, connectionId);
    if (!confirmed) throw new Error(`O bloco ${index + 1} não foi confirmado pelo jogador.`);
  }

  const end = { type: "snapshot-end", requestId: request.requestId, version: publication.version };
  const committed = await sendAndConfirm(end, `${request.requestId}:snapshot-committed`, connectionId);
  if (!committed) throw new Error("O jogador não confirmou a integridade do documento recebido.");
}

function queueSnapshot(request, connectionId) {
  if (activeSnapshotConnections.has(connectionId)) return;
  activeSnapshotConnections.add(connectionId);
  transferQueue = transferQueue
    .then(() => sendSnapshot(request, connectionId))
    .catch((error) => console.warn("[Outro Lado — Painel de Exibição] Transferência interrompida:", error))
    .finally(() => activeSnapshotConnections.delete(connectionId));
}

async function isPlayerConnection(connectionId) {
  if (typeof connectionId !== "string") return false;
  const players = await OBR.party.getPlayers();
  return players.some((player) => player.connectionId === connectionId && player.role === "PLAYER");
}

async function handleMasterBroadcast(message, connectionId) {
  if (message.type === "snapshot-ready" || message.type === "snapshot-ack" || message.type === "snapshot-committed") {
    resolveAcknowledgement(message, connectionId);
    return;
  }
  if (message.type !== "snapshot-request" || !isRequestId(message.requestId)) return;
  if (!await isPlayerConnection(connectionId)) return;
  if (message.version !== currentPublication.version || currentPublication.status !== "published") return;
  // Throttle duplicate requests per player and version, but allow a newly published
  // version to be requested immediately after a recent transfer of the old one.
  const requestKey = `${connectionId}:${message.version}`;
  const now = Date.now();
  const previous = lastRequestAt.get(requestKey) ?? 0;
  if (now - previous < 1500) return;
  lastRequestAt.set(requestKey, now);
  queueSnapshot({ requestId: message.requestId, version: message.version }, connectionId);
}

async function sendAcknowledgement(type, requestId, index) {
  const message = { type, requestId };
  if (Number.isInteger(index)) message.index = index;
  await OBR.broadcast.sendMessage(CHANNEL, message, { destination: "REMOTE" });
}

async function handlePlayerBroadcast(message) {
  if (!message || typeof message !== "object") return;
  if (message.type === "snapshot-error" && playerTransfer?.requestId === message.requestId) {
    playerTransfer = null;
    emitLocal({ type: "TRANSFER_ERROR", message: message.message ?? "Falha ao receber o documento." });
    return;
  }
  if (message.type === "snapshot-begin") {
    if (!playerTransfer || message.requestId !== playerTransfer.requestId
      || message.version !== playerTransfer.version
      || !Number.isInteger(message.byteLength) || message.byteLength < 1 || message.byteLength > MAX_DOCUMENT_BYTES
      || !Number.isInteger(message.chunkCount)
      || message.chunkCount !== Math.ceil(message.byteLength / TRANSFER_CHUNK_BYTES)) return;
    playerTransfer = {
      ...playerTransfer,
      began: true,
      lastProgressAt: Date.now(),
      fileName: String(message.fileName ?? "documento.html").slice(0, 160),
      byteLength: message.byteLength,
      chunkCount: message.chunkCount,
      chunks: [],
      nextIndex: 0
    };
    await sendAcknowledgement("snapshot-ready", message.requestId);
    return;
  }
  if (message.type === "snapshot-chunk") {
    if (!playerTransfer || message.requestId !== playerTransfer.requestId
      || message.version !== playerTransfer.version || !Number.isInteger(message.index)
      || message.index < 0 || message.index >= playerTransfer.chunkCount) return;
    if (message.index < playerTransfer.nextIndex) {
      await sendAcknowledgement("snapshot-ack", message.requestId, message.index);
      return;
    }
    if (message.index !== playerTransfer.nextIndex || typeof message.data !== "string") return;
    const bytes = base64ToBytes(message.data);
    if (bytes.byteLength > TRANSFER_CHUNK_BYTES) return;
    playerTransfer.chunks.push(bytes);
    playerTransfer.nextIndex += 1;
    playerTransfer.lastProgressAt = Date.now();
    await sendAcknowledgement("snapshot-ack", message.requestId, message.index);
    return;
  }
  if (message.type === "snapshot-end") {
    if (!playerTransfer && lastCommittedRequestId === message.requestId) {
      await sendAcknowledgement("snapshot-committed", message.requestId);
      return;
    }
    if (!playerTransfer || message.requestId !== playerTransfer.requestId
      || message.version !== playerTransfer.version
      || playerTransfer.nextIndex !== playerTransfer.chunkCount) return;
    const finishedTransfer = playerTransfer;
    const bytes = concatChunks(finishedTransfer.chunks, finishedTransfer.byteLength);
    const version = await hashBytes(bytes);
    if (version !== finishedTransfer.version) throw new Error("O hash SHA-256 do documento recebido não confere.");
    const html = decodeUtf8(bytes);
    const record = {
      version,
      fileName: finishedTransfer.fileName,
      byteLength: bytes.byteLength,
      html,
      updatedAt: Date.now()
    };
    await saveDocument(record);
    lastCommittedRequestId = message.requestId;
    playerTransfer = null;
    clearTimeout(retryTimer);
    retryTimer = null;
    retryVersion = null;
    emitLocal({ type: "DOCUMENT_READY", document: record });
    await sendAcknowledgement("snapshot-committed", message.requestId);
  }
}

async function handleBroadcast(event) {
  const message = event?.data;
  if (!message || typeof event.connectionId !== "string") return;
  if (role === "GM") await handleMasterBroadcast(message, event.connectionId);
  else await handlePlayerBroadcast(message);
}

async function updateRoomPublication(publication) {
  if (role !== "GM") throw new Error("Somente o Mestre pode alterar a publicação.");
  const safe = { ...DEFAULT_PUBLICATION, ...publication, updatedAt: Date.now() };
  await OBR.room.setMetadata({ [META_KEY]: safe });
  currentPublication = safe;
  await savePublication(safe);
  emitLocal({ type: "PUBLICATION_STATE", publication: safe });
  return safe;
}

async function handleAdminCommand(message) {
  if (role !== "GM" || !message || message.type !== "COMMAND" || message.source !== "admin-ui") return;
  const commandId = message.commandId;
  if (typeof commandId !== "string") return;
  try {
    let result;
    if (message.command === "PUBLISH") {
      const draft = await getDraft();
      if (!draft?.html || !draft.version || draft.version !== message.version) {
        throw new Error("O documento selecionado não está mais disponível. Selecione o arquivo novamente.");
      }
      await saveDocument({ ...draft, updatedAt: Date.now() });
      result = await updateRoomPublication({
        status: "published", version: draft.version,
        fileName: draft.fileName, byteLength: draft.byteLength
      });
    } else if (message.command === "HIDE") {
      if (!currentPublication.version) throw new Error("Não existe documento publicado para ocultar.");
      result = await updateRoomPublication({ ...currentPublication, status: "hidden" });
    } else if (message.command === "REMOVE") {
      const previousVersion = currentPublication.version;
      result = await updateRoomPublication({
        status: "removed", version: null, fileName: null, byteLength: 0
      });
      await clearDraft();
      // O documento anterior deixa de estar acessível para novos pedidos.
      if (previousVersion) await deleteDocument(previousVersion);
    } else {
      throw new Error("Comando administrativo desconhecido.");
    }
    emitLocal({ type: "COMMAND_RESULT", commandId, command: message.command, ok: true, publication: result,
      message: message.command === "PUBLISH" ? "Documento publicado para a sala." : message.command === "HIDE" ? "Documento ocultado. Os jogadores voltaram à tela preta." : "Documento removido." });
  } catch (error) {
    emitLocal({ type: "COMMAND_RESULT", commandId, ok: false,
      publication: currentPublication,
      message: error?.message ?? "Não foi possível concluir a operação." });
  }
}

function handleLocalMessage(event) {
  const message = event.data;
  if (!message || message.source !== "admin-ui" || message.type !== "COMMAND") return;
  void handleAdminCommand(message);
}

async function initialize() {
  if (!OBR.isAvailable) throw new Error("O processo de fundo não foi carregado dentro do Owlbear Rodeo.");
  role = await OBR.player.getRole();
  OBR.broadcast.onMessage(CHANNEL, (event) => {
    void handleBroadcast(event).catch((error) => {
      console.error("[Outro Lado — Painel de Exibição] Erro ao processar sincronização:", error);
      if (role === "PLAYER") emitLocal({ type: "TRANSFER_ERROR", message: "Não foi possível concluir a transferência do documento." });
    });
  });
  OBR.room.onMetadataChange((metadata) => { void handleRoomPublication(metadata); });
  await handleRoomPublication(await OBR.room.getMetadata());
  if (role === "GM") {
    localChannel?.addEventListener("message", handleLocalMessage);
  }
  console.info("[Outro Lado — Painel de Exibição] Processo de fundo pronto:", role);
}

replayBufferedOwlbearReady();
OBR.onReady(() => {
  initialize().catch((error) => console.error("[Outro Lado — Painel de Exibição] Falha ao iniciar o processo de fundo:", error));
});
