import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { CHANNEL, META_KEY, LOCAL_CHANNEL, DEFAULT_PUBLICATION, TRANSFER_CHUNK_BYTES, MAX_DOCUMENT_BYTES, ACK_TIMEOUT_MS, ACK_RETRIES } from "../src/constants.js";
import { createRequestId, acknowledgementKey, isPublishedState, isRequestId } from "../src/protocol.js";
import { hashBytes, splitBytes, bytesToBase64, base64ToBytes, concatChunks, decodeUtf8 } from "../src/transfer.js";

const source = await readFile(new URL("../src/background.js", import.meta.url), "utf8");

function stripImports(value) {
  return value
    .replace(/^import OBR from [^\n]+\n/, "")
    .replace(/^import \{[\s\S]*?\} from "\.\/constants\.js";\n/m, "")
    .replace(/^import \{[\s\S]*?\} from "\.\/storage\.js";\n/m, "")
    .replace(/^import \{[\s\S]*?\} from "\.\/transfer\.js";\n/m, "")
    .replace(/^import \{[\s\S]*?\} from "\.\/protocol\.js";\n/m, "");
}

function createMemoryStorage(initialRecords = []) {
  const records = new Map(initialRecords);
  return {
    records,
    async getDocument(version) { return records.get(`document:${version}`) ?? null; },
    async saveDocument(record) { records.set(`document:${record.version}`, record); },
    async getDraft() { return records.get("draft") ?? null; },
    async clearDraft() { records.delete("draft"); },
    async deleteDocument(version) { records.delete(`document:${version}`); },
    async savePublication(publication) { records.set("publication", publication); }
  };
}

function makeRoom(initialMetadata) {
  let metadata = structuredClone(initialMetadata);
  const listeners = new Set();
  return {
    async getMetadata() { return structuredClone(metadata); },
    async setMetadata(patch) {
      metadata = { ...metadata, ...structuredClone(patch) };
      for (const listener of listeners) listener(structuredClone(metadata));
    },
    onMetadataChange(listener) { listeners.add(listener); }
  };
}

function createNetwork() {
  const clients = new Map();
  return {
    register(clientId) {
      const client = { clientId, listener: null };
      clients.set(clientId, client);
      return {
        onMessage(channel, listener) {
          assert.equal(channel, CHANNEL);
          client.listener = listener;
        },
        async sendMessage(channel, data, options = {}) {
          assert.equal(channel, CHANNEL);
          if (options.destination !== "REMOTE") return;
          const payload = structuredClone(data);
          for (const recipient of clients.values()) {
            if (recipient.clientId === clientId || !recipient.listener) continue;
            queueMicrotask(() => {
              void recipient.listener({ data: payload, connectionId: clientId });
            });
          }
        }
      };
    }
  };
}

function createBackground({ role, connectionId, room, network, storage, players }) {
  const broadcast = network.register(connectionId);
  const OBR = {
    isReady: true,
    isAvailable: true,
    onReady(callback) { this.ready = callback; },
    player: { async getRole() { return role; } },
    broadcast,
    room,
    party: { async getPlayers() { return structuredClone(players); } }
  };
  const windowMock = {
    __OL_OBR_READY_BUFFER__: null,
    location: { search: "?obrref=mock" },
    dispatchEvent() {}
  };
  class LocalChannel {
    addEventListener() {}
    postMessage() {}
    close() {}
  }
  const silentConsole = { info() {}, warn() {}, error() {} };
  const execute = new Function(
    "OBR", "window", "BroadcastChannel", "console",
    "CHANNEL", "META_KEY", "LOCAL_CHANNEL", "DEFAULT_PUBLICATION",
    "TRANSFER_CHUNK_BYTES", "MAX_DOCUMENT_BYTES", "ACK_TIMEOUT_MS", "ACK_RETRIES",
    "getDocument", "saveDocument", "getDraft", "savePublication", "deleteDocument", "clearDraft",
    "splitBytes", "bytesToBase64", "base64ToBytes", "concatChunks", "decodeUtf8", "hashBytes",
    "acknowledgementKey", "createRequestId", "isPublishedState", "isRequestId",
    `${stripImports(source)}\nreturn () => OBR.ready();`
  );
  const ready = execute(
    OBR, windowMock, LocalChannel, silentConsole,
    CHANNEL, META_KEY, LOCAL_CHANNEL, DEFAULT_PUBLICATION,
    TRANSFER_CHUNK_BYTES, MAX_DOCUMENT_BYTES, ACK_TIMEOUT_MS, ACK_RETRIES,
    storage.getDocument, storage.saveDocument, storage.getDraft, storage.savePublication, storage.deleteDocument, storage.clearDraft,
    splitBytes, bytesToBase64, base64ToBytes, concatChunks, decodeUtf8, hashBytes,
    acknowledgementKey, createRequestId, isPublishedState, isRequestId
  );
  return ready;
}

test("pacote Broadcast de 10 KiB permanece abaixo do limite de 16 KiB", () => {
  const payload = {
    type: "snapshot-chunk",
    requestId: "12345678-1234-4234-9234-123456789012",
    version: "a".repeat(64),
    index: 100,
    data: bytesToBase64(new Uint8Array(TRANSFER_CHUNK_BYTES))
  };
  assert.ok(Buffer.byteLength(JSON.stringify(payload), "utf8") < 16 * 1024);
});

test("Mestre transfere HTML validado ao jogador, com ACK e verificação SHA-256", async () => {
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>body{background:#111;color:#eee}</style></head><body><button id="test">interativo</button><script>document.querySelector('#test').textContent='JS ativo';</script></body></html>`;
  const bytes = new TextEncoder().encode(html);
  const version = await hashBytes(bytes);
  const publication = {
    status: "published", version, fileName: "handout.html", byteLength: bytes.byteLength, updatedAt: Date.now()
  };
  const room = makeRoom({ [META_KEY]: publication });
  const network = createNetwork();
  const masterStorage = createMemoryStorage([[`document:${version}`, {
    version, fileName: publication.fileName, byteLength: publication.byteLength, html, updatedAt: Date.now()
  }]]);
  const playerStorage = createMemoryStorage();
  const players = [{ connectionId: "player-connection", role: "PLAYER" }];

  const masterReady = createBackground({ role: "GM", connectionId: "gm-connection", room, network, storage: masterStorage, players });
  await masterReady();
  const playerReady = createBackground({ role: "PLAYER", connectionId: "player-connection", room, network, storage: playerStorage, players });
  await playerReady();

  const deadline = Date.now() + 3000;
  let received = null;
  while (Date.now() < deadline) {
    received = await playerStorage.getDocument(version);
    if (received) break;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }

  assert.ok(received, "jogador deve salvar a versão recebida no próprio IndexedDB");
  assert.equal(received.html, html);
  assert.equal(received.fileName, "handout.html");
  assert.equal(received.byteLength, bytes.byteLength);
  assert.equal(await hashBytes(new TextEncoder().encode(received.html)), version);
});

test("substituição, ocultação e remoção propagam o estado sem publicar HTML parcial", async () => {
  const htmlA = "<!doctype html><html><body><h1>Versão A</h1></body></html>";
  const htmlB = "<!doctype html><html><body><h1>Versão B</h1><script>window.ready=true</script></body></html>";
  const record = async (html, fileName) => {
    const bytes = new TextEncoder().encode(html);
    return {
      version: await hashBytes(bytes), html, fileName,
      byteLength: bytes.byteLength, updatedAt: Date.now()
    };
  };
  const a = await record(htmlA, "a.html");
  const b = await record(htmlB, "b.html");
  const publicationA = { status: "published", version: a.version, fileName: a.fileName, byteLength: a.byteLength, updatedAt: Date.now() };
  const room = makeRoom({ [META_KEY]: publicationA });
  const network = createNetwork();
  const masterStorage = createMemoryStorage([[`document:${a.version}`, a], [`document:${b.version}`, b]]);
  const playerStorage = createMemoryStorage();
  const players = [{ connectionId: "player-2", role: "PLAYER" }];

  const masterReady = createBackground({ role: "GM", connectionId: "gm-2", room, network, storage: masterStorage, players });
  await masterReady();
  const playerReady = createBackground({ role: "PLAYER", connectionId: "player-2", room, network, storage: playerStorage, players });
  await playerReady();

  const waitForDocument = async (version) => {
    const end = Date.now() + 3000;
    while (Date.now() < end) {
      const item = await playerStorage.getDocument(version);
      if (item) return item;
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    return null;
  };
  assert.equal((await waitForDocument(a.version))?.html, htmlA);

  const publicationB = { status: "published", version: b.version, fileName: b.fileName, byteLength: b.byteLength, updatedAt: Date.now() };
  await room.setMetadata({ [META_KEY]: publicationB });
  assert.equal((await waitForDocument(b.version))?.html, htmlB);

  await room.setMetadata({ [META_KEY]: { ...publicationB, status: "hidden" } });
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.ok(await playerStorage.getDocument(b.version), "ocultar não apaga a cópia em cache; somente esconde a visualização");

  await room.setMetadata({ [META_KEY]: { status: "removed", version: null, fileName: null, byteLength: 0, updatedAt: Date.now() } });
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.equal(await playerStorage.getDocument(b.version), null, "remover apaga a cópia local da versão ativa");
});


test("ocultar ou remover invalida transferências pendentes e leituras antigas da publicação", () => {
  assert.match(source, /let roomPublicationRevision = 0/);
  assert.match(source, /const revision = \\+\\+roomPublicationRevision/);
  assert.match(source, /revision !== roomPublicationRevision/);
  assert.match(source, /retryCount = 0;\\s*playerTransfer = null/);
  assert.match(source, /currentPublication\\.version !== requestedVersion/);
});
