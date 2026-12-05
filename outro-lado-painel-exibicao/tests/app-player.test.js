import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../src/app.js", import.meta.url), "utf8");

test("a interface do Jogador assina BroadcastChannel antes de sincronizar a sala", () => {
  const start = source.indexOf("async function initialize() {");
  const end = source.indexOf("\nreplayBufferedOwlbearReady();", start);
  assert.notEqual(start, -1, "initialize precisa existir");
  assert.ok(end > start, "o bloco initialize precisa terminar");
  const initialize = source.slice(start, end);
  const subscribeAt = initialize.indexOf('localChannel.addEventListener("message", onLocalMessage)');
  const roleBranchAt = initialize.indexOf('if (role === "GM")');
  assert.notEqual(subscribeAt, -1, "o app precisa assinar o canal local");
  assert.ok(subscribeAt < roleBranchAt, "a inscrição deve acontecer antes da separação Mestre/Jogador");
  assert.equal(initialize.slice(roleBranchAt).includes('localChannel.addEventListener("message", onLocalMessage)'), false,
    "a inscrição não pode existir somente dentro do ramo GM");
});

test("o evento DOCUMENT_READY é encaminhado à renderização do Jogador", () => {
  const start = source.indexOf("function onLocalMessage(event) {");
  const end = source.indexOf("\nfunction buildPlayer()", start);
  assert.notEqual(start, -1, "onLocalMessage precisa existir");
  assert.ok(end > start, "o bloco onLocalMessage precisa terminar");
  const handler = source.slice(start, end);
  let displayed = null;
  const onLocalMessage = new Function(
    "pendingCommands", "clearTimeout", "publication", "draft", "updatePublicationControls",
    "updateFileInformation", "setStatus", "renderPreview", "document", "role", "showPlayerDocument",
    handler + "\nreturn onLocalMessage;"
  )(
    new Map(), () => {}, {}, null, () => {}, () => {}, () => {}, () => {},
    { querySelector: () => null }, "PLAYER", (record) => { displayed = record; }
  );
  const record = { version: "hash-v2", html: "<!doctype html><html><body>Olá</body></html>" };
  onLocalMessage({ data: { type: "DOCUMENT_READY", document: record } });
  assert.equal(displayed, record);
});


test("o iframe do Jogador usa a mesma camada de enquadramento da prévia", () => {
  assert.match(source, /className: "document-frame player-document"/);
  assert.match(source, /applyLayout\(activeLayoutFrame, layoutSettings\)/);
});


test("leituras antigas do IndexedDB não ressuscitam publicação após ocultar ou substituir", () => {
  assert.match(source, /let playerPublicationRevision = 0/);
  assert.match(source, /const revision = \\+\\+playerPublicationRevision/);
  assert.match(source, /revision !== playerPublicationRevision/);
  assert.match(source, /publication\\.status !== "published"/);
  assert.match(source, /publication\\.version !== requestedVersion/);
});

test("DOCUMENT_READY só é exibido quando corresponde à publicação ativa", () => {
  const start = source.indexOf("function showPlayerDocument(documentRecord) {");
  const end = source.indexOf("\\nasync function refreshPlayerFromRoom", start);
  assert.notEqual(start, -1);
  assert.ok(end > start);
  const handler = source.slice(start, end);
  assert.match(handler, /publication\\.status !== "published"/);
  assert.match(handler, /publication\\.version !== documentRecord\\.version/);
});

test("a restauração do rascunho do Mestre não sobrescreve uma seleção mais recente", () => {
  assert.match(source, /let adminPublicationRevision = 0/);
  assert.match(source, /revision !== adminPublicationRevision \\|\\| draft/);
});
