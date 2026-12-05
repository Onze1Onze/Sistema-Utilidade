import OBR from "https://cdn.jsdelivr.net/npm/@owlbear-rodeo/sdk@3.1.0/+esm";
import { LOCAL_CHANNEL, META_KEY, DEFAULT_PUBLICATION, MAX_DOCUMENT_BYTES } from "./constants.js";
import { saveDraft, getDraft, getDocument, getLayoutSettings, saveLayoutSettings } from "./storage.js";
import { readHtmlFile } from "./validation.js";
import { encodeDocument } from "./transfer.js";
import { createSandboxFrame, addDocumentPolicy } from "./sandbox.js";
import { createRequestId } from "./protocol.js";
import { DEFAULT_LAYOUT, normalizeLayout, applyLayout } from "./layout.js";

const root = document.querySelector("#app");
const localChannel = typeof BroadcastChannel === "function" ? new BroadcastChannel(LOCAL_CHANNEL) : null;
const pendingCommands = new Map();
let role = "PLAYER";
let publication = { ...DEFAULT_PUBLICATION };
let draft = null;
let currentViewerVersion = null;
let layoutSettings = { ...DEFAULT_LAYOUT };
let layoutScope = "gm";
let activeLayoutFrame = null;
let playerPublicationRevision = 0;
let adminPublicationRevision = 0;

function replayBufferedOwlbearReady() {
  if (OBR.isReady) return;
  const pending = window.__OL_OBR_READY_BUFFER__;
  if (!pending || pending.replayed) return;
  pending.replayed = true;
  window.dispatchEvent(new MessageEvent("message", { data: pending.data, origin: pending.origin }));
}

function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 KB";
  return bytes < 1024 * 1024 ? `${(bytes / 1024).toFixed(1)} KB` : `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}

function getPublication(metadata) {
  return metadata?.[META_KEY] ?? { ...DEFAULT_PUBLICATION };
}

function setStatus(message, tone = "neutral") {
  const status = document.querySelector("#status");
  if (!status) return;
  status.textContent = message;
  status.dataset.tone = tone;
}

function updatePublicationControls() {
  const status = document.querySelector("#publication-state");
  const hideButton = document.querySelector("#hide-button");
  const removeButton = document.querySelector("#remove-button");
  const publishButton = document.querySelector("#publish-button");
  if (!status) return;
  const labels = {
    published: "PUBLICADO",
    hidden: "OCULTO",
    removed: "SEM PUBLICAÇÃO"
  };
  status.textContent = labels[publication.status] ?? "SEM PUBLICAÇÃO";
  status.dataset.state = publication.status ?? "removed";
  if (hideButton) hideButton.disabled = publication.status !== "published";
  if (removeButton) removeButton.disabled = !draft && !publication.version;
  if (publishButton) publishButton.disabled = !draft;
}

function updateFileInformation() {
  const name = document.querySelector("#file-name");
  const details = document.querySelector("#file-details");
  if (!name || !details) return;
  name.textContent = draft?.fileName ?? "Nenhum documento selecionado";
  details.textContent = draft ? `${formatBytes(draft.byteLength)} · HTML validado` : "Selecione um arquivo .html";
  updatePublicationControls();
}

function layoutControlsMarkup(id, subtitle) {
  return `
    <section id="${id}" class="layout-controls" aria-label="Ajuste do enquadramento">
      <div class="layout-controls-heading">
        <span>ENQUADRAMENTO</span>
        <small>${subtitle}</small>
      </div>
      <label class="layout-field">
        <span>ESCALA <output data-layout-output="zoom">100%</output></span>
        <input type="range" min="50" max="200" step="5" value="100" data-layout-control="zoom" />
      </label>
      <label class="layout-field">
        <span>POSIÇÃO HORIZONTAL <output data-layout-output="x">0%</output></span>
        <input type="range" min="-50" max="50" step="1" value="0" data-layout-control="x" />
      </label>
      <label class="layout-field">
        <span>POSIÇÃO VERTICAL <output data-layout-output="y">0%</output></span>
        <input type="range" min="-50" max="50" step="1" value="0" data-layout-control="y" />
      </label>
      <div class="layout-actions">
        <button class="button button-secondary layout-action" type="button" data-layout-action="center">CENTRALIZAR</button>
        <button class="button button-secondary layout-action" type="button" data-layout-action="reset">REINICIAR</button>
      </div>
    </section>`;
}

function updateLayoutControlDisplay(container = root) {
  if (!container) return;
  container.querySelectorAll("[data-layout-control]").forEach((control) => {
    control.value = String(layoutSettings[control.dataset.layoutControl]);
  });
  container.querySelectorAll("[data-layout-output]").forEach((output) => {
    const key = output.dataset.layoutOutput;
    output.textContent = `${layoutSettings[key]}%`;
  });
}

function persistLayoutSettings() {
  void saveLayoutSettings(layoutScope, layoutSettings).catch((error) => {
    console.warn("[Outro Lado — Painel de Exibição] Não foi possível salvar o enquadramento:", error);
  });
}

function updateLayout(nextSettings, persist = false) {
  layoutSettings = normalizeLayout({ ...layoutSettings, ...nextSettings });
  applyLayout(activeLayoutFrame, layoutSettings);
  updateLayoutControlDisplay();
  if (persist) persistLayoutSettings();
}

function bindLayoutControls(selector) {
  const container = root.querySelector(selector);
  if (!container) return;
  container.querySelectorAll("[data-layout-control]").forEach((control) => {
    const key = control.dataset.layoutControl;
    control.addEventListener("input", () => updateLayout({ [key]: Number(control.value) }));
    control.addEventListener("change", () => persistLayoutSettings());
  });
  container.querySelectorAll("[data-layout-action]").forEach((button) => {
    button.addEventListener("click", () => {
      if (button.dataset.layoutAction === "center") {
        updateLayout({ x: 0, y: 0 }, true);
      } else {
        updateLayout(DEFAULT_LAYOUT, true);
      }
    });
  });
  updateLayoutControlDisplay(container);
}

function renderPreview(html) {
  const preview = document.querySelector("#preview");
  if (!preview) return;
  preview.replaceChildren();
  activeLayoutFrame = null;
  if (!html) {
    preview.classList.add("preview-empty");
    return;
  }
  preview.classList.remove("preview-empty");
  const stage = document.createElement("div");
  stage.className = "document-stage";
  const frame = createSandboxFrame(html, { className: "document-frame", title: "Pré-visualização HTML" });
  stage.append(frame);
  preview.append(stage);
  activeLayoutFrame = frame;
  applyLayout(activeLayoutFrame, layoutSettings);
}

function buildAdmin() {
  document.body.className = "admin-mode";
  root.className = "admin-root";
  root.innerHTML = `
    <header class="topbar">
      <div class="brand"><span class="brand-mark">OL</span><span>OUTRO LADO <i>/</i> PAINEL DE EXIBIÇÃO</span></div>
      <div id="publication-state" class="publication-state" data-state="removed">SEM PUBLICAÇÃO</div>
    </header>
    <section class="workspace">
      <aside class="manager">
        <div class="section-label">DOCUMENTO</div>
        <input id="file-input" class="visually-hidden" type="file" accept=".html,text/html" />
        <button id="select-button" class="button button-secondary" type="button">SELECIONAR HTML</button>
        <div class="file-card">
          <div class="file-symbol">HTML</div>
          <div class="file-copy"><strong id="file-name">Nenhum documento selecionado</strong><span id="file-details">Selecione um arquivo .html</span></div>
        </div>
        <div class="section-label section-spaced">PUBLICAÇÃO</div>
        <button id="publish-button" class="button button-primary" type="button" disabled>PUBLICAR</button>
        <div class="button-row">
          <button id="hide-button" class="button button-secondary" type="button" disabled>OCULTAR</button>
          <button id="remove-button" class="button button-danger" type="button" disabled>REMOVER</button>
        </div>
        ${layoutControlsMarkup("admin-layout-controls", "AJUSTE LOCAL · MESTRE")}
        <p id="status" class="status-line" data-tone="neutral" role="status">Aguardando um documento HTML.</p>
        <div class="manager-note">O documento é executado isoladamente. Recursos externos precisam usar URLs acessíveis ou estar incorporados no próprio HTML.</div>
      </aside>
      <section class="preview-panel">
        <div class="preview-heading"><span>PRÉ-VISUALIZAÇÃO</span><span class="preview-tag">LOCAL</span></div>
        <div id="preview" class="preview preview-empty"></div>
      </section>
    </section>`;

  document.querySelector("#select-button").addEventListener("click", () => document.querySelector("#file-input").click());
  document.querySelector("#file-input").addEventListener("change", onFileSelected);
  document.querySelector("#publish-button").addEventListener("click", () => dispatchCommand("PUBLISH"));
  document.querySelector("#hide-button").addEventListener("click", () => dispatchCommand("HIDE"));
  document.querySelector("#remove-button").addEventListener("click", () => dispatchCommand("REMOVE"));
  bindLayoutControls("#admin-layout-controls");
  updatePublicationControls();
  updateFileInformation();
}

async function onFileSelected(event) {
  const input = event.currentTarget;
  const file = input.files?.[0];
  if (!file) return;
  const button = document.querySelector("#select-button");
  button.disabled = true;
  setStatus("LENDO E VALIDANDO DOCUMENTO…", "working");
  try {
    const loaded = await readHtmlFile(file, MAX_DOCUMENT_BYTES);
    const encoded = await encodeDocument(loaded.html, MAX_DOCUMENT_BYTES);
    draft = {
      ...loaded,
      version: encoded.version,
      updatedAt: Date.now()
    };
    await saveDraft(draft);
    updateFileInformation();
    renderPreview(draft.html);
    setStatus("Pré-visualização pronta. A publicação atual não foi alterada.", "success");
  } catch (error) {
    setStatus(error?.message ?? "Falha ao carregar o documento.", "error");
  } finally {
    button.disabled = false;
    input.value = "";
  }
}

function dispatchCommand(command) {
  if (role !== "GM") {
    setStatus("Somente o Mestre pode alterar a publicação.", "error");
    return;
  }
  if (!localChannel) {
    setStatus("Este navegador não oferece o canal local necessário para o processo de fundo.", "error");
    return;
  }
  const commandId = createRequestId();
  const timeout = setTimeout(() => {
    pendingCommands.delete(commandId);
    setStatus("O processo de fundo não confirmou a operação. A publicação anterior foi preservada.", "error");
    const selectButton = document.querySelector("#select-button");
    if (selectButton) selectButton.disabled = false;
    updatePublicationControls();
  }, 12000);
  pendingCommands.set(commandId, { timeout });
  const buttons = ["#publish-button", "#hide-button", "#remove-button", "#select-button"];
  buttons.forEach((selector) => {
    const button = document.querySelector(selector);
    if (button) button.disabled = true;
  });
  setStatus(command === "PUBLISH" ? "PREPARANDO PUBLICAÇÃO…" : command === "HIDE" ? "OCULTANDO…" : "REMOVENDO…", "working");
  localChannel.postMessage({ source: "admin-ui", type: "COMMAND", command, commandId, version: draft?.version ?? null });
}

function onLocalMessage(event) {
  const message = event.data;
  if (!message || typeof message !== "object") return;
  if (message.type === "COMMAND_RESULT") {
    const pending = pendingCommands.get(message.commandId);
    if (pending) {
      clearTimeout(pending.timeout);
      pendingCommands.delete(message.commandId);
    }
    if (message.publication) publication = message.publication;
    if (message.ok && message.command === "REMOVE") {
      draft = null;
      renderPreview(null);
    }
    updatePublicationControls();
    updateFileInformation();
    if (message.ok) setStatus(message.message ?? "Operação concluída.", "success");
    else setStatus(message.message ?? "Não foi possível concluir a operação.", "error");
    ["#select-button"].forEach((selector) => {
      const button = document.querySelector(selector);
      if (button) button.disabled = false;
    });
    updatePublicationControls();
    return;
  }
  if (message.type === "PUBLICATION_STATE" && message.publication) {
    publication = message.publication;
    updatePublicationControls();
    return;
  }
  if (message.type === "DOCUMENT_READY" && role !== "GM") {
    showPlayerDocument(message.document);
  }
}

function buildPlayer() {
  document.body.className = "player-mode";
  root.className = "player-root";
  root.innerHTML = `
    <div id="player-stage" class="document-stage" aria-label="Documento publicado"></div>
    <div class="player-adjuster">
      <button id="player-adjust-toggle" class="adjust-toggle" type="button" aria-expanded="false" aria-controls="player-layout-controls">AJUSTAR TELA</button>
      ${layoutControlsMarkup("player-layout-controls", "AJUSTE LOCAL · JOGADOR")}
    </div>`;
  root.setAttribute("aria-label", "Área de exibição");
  const toggle = root.querySelector("#player-adjust-toggle");
  const panel = root.querySelector("#player-layout-controls");
  panel.hidden = true;
  toggle.addEventListener("click", () => {
    panel.hidden = !panel.hidden;
    toggle.setAttribute("aria-expanded", String(!panel.hidden));
    toggle.textContent = panel.hidden ? "AJUSTAR TELA" : "FECHAR AJUSTE";
  });
  bindLayoutControls("#player-layout-controls");
}

function clearPlayerDocument() {
  currentViewerVersion = null;
  root.querySelector("#player-stage")?.replaceChildren();
  activeLayoutFrame = null;
}

function showPlayerDocument(documentRecord) {
  if (role !== "PLAYER" || !documentRecord?.html || !documentRecord.version) return;
  // Ignora snapshots atrasados: só a versão ainda publicada pode entrar na tela.
  if (publication.status !== "published" || publication.version !== documentRecord.version) return;
  if (currentViewerVersion === documentRecord.version) return;
  const stage = root.querySelector("#player-stage");
  if (!stage) return;
  stage.replaceChildren();
  const frame = createSandboxFrame(documentRecord.html, { className: "document-frame player-document", title: "Documento publicado pelo Mestre" });
  stage.append(frame);
  activeLayoutFrame = frame;
  applyLayout(activeLayoutFrame, layoutSettings);
  currentViewerVersion = documentRecord.version;
}

async function refreshPlayerFromRoom(metadata) {
  const revision = ++playerPublicationRevision;
  publication = getPublication(metadata);
  if (publication.status !== "published" || !publication.version) {
    clearPlayerDocument();
    return;
  }
  const requestedVersion = publication.version;
  const cached = await getDocument(requestedVersion);
  // IndexedDB é assíncrono: uma leitura antiga pode terminar depois de um HIDE,
  // REMOVE ou de uma nova publicação. Nunca ressuscite conteúdo obsoleto.
  if (revision !== playerPublicationRevision
    || publication.status !== "published"
    || publication.version !== requestedVersion) return;
  if (cached?.html) showPlayerDocument(cached);
  // Uma versão nova só substitui a tela anterior depois que a transferência foi validada.
  // Se ela falhar, o último HTML íntegro continua visível.
}

async function refreshAdminFromRoom(metadata) {
  const revision = ++adminPublicationRevision;
  publication = getPublication(metadata);
  updatePublicationControls();
  if (!draft && publication.version) {
    const requestedVersion = publication.version;
    const current = await getDocument(requestedVersion);
    // Não sobrescreva um rascunho escolhido pelo Mestre enquanto a leitura aguarda.
    if (revision !== adminPublicationRevision || draft
      || publication.version !== requestedVersion || !current?.html) return;
    draft = { ...current };
    updateFileInformation();
    renderPreview(draft.html);
  }
}

async function initialize() {
  replayBufferedOwlbearReady();
  if (!OBR.isAvailable) throw new Error("Esta página precisa ser aberta dentro do Owlbear Rodeo.");
  role = await OBR.player.getRole();
  const initialMetadata = await OBR.room.getMetadata();
  publication = getPublication(initialMetadata);

  // The background process sends DOCUMENT_READY through BroadcastChannel for players.
  // Subscribe before requesting room state so a fast snapshot cannot be missed.
  if (localChannel) localChannel.addEventListener("message", onLocalMessage);

  if (role === "GM") {
    layoutScope = "gm";
    layoutSettings = normalizeLayout(await getLayoutSettings(layoutScope));
    buildAdmin();
    draft = await getDraft();
    await refreshAdminFromRoom(initialMetadata);
    if (draft?.html) renderPreview(draft.html);
    OBR.room.onMetadataChange((metadata) => { void refreshAdminFromRoom(metadata); });
  } else {
    layoutScope = "player";
    layoutSettings = normalizeLayout(await getLayoutSettings(layoutScope));
    buildPlayer();
    await refreshPlayerFromRoom(initialMetadata);
    OBR.room.onMetadataChange((metadata) => { void refreshPlayerFromRoom(metadata); });
  }
}

replayBufferedOwlbearReady();
OBR.onReady(() => {
  initialize().catch((error) => {
    console.error("[Outro Lado — Painel de Exibição] Falha ao inicializar:", error);
    document.body.className = "player-mode";
    root.className = "player-root";
    root.replaceChildren();
  });
});

window.addEventListener("pagehide", () => {
  for (const pending of pendingCommands.values()) clearTimeout(pending.timeout);
  pendingCommands.clear();
  localChannel?.close();
});
