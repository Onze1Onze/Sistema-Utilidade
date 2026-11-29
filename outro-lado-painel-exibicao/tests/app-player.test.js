import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../src/app.js", import.meta.url), "utf8");

test("a interface do Jogador assina BroadcastChannel antes de sincronizar a sala", () => {
  const initialize = source.match(/async function initialize\\(\\) \\{([\\s\\S]*?)\\n\\}/)?.[1];
  assert.ok(initialize, "initialize precisa existir");
  const subscribeAt = initialize.indexOf('localChannel.addEventListener("message", onLocalMessage)');
  const roleBranchAt = initialize.indexOf('if (role === "GM")');
  assert.notEqual(subscribeAt, -1, "o app precisa assinar o canal local");
  assert.ok(subscribeAt < roleBranchAt, "a inscrição deve acontecer antes da separação Mestre/Jogador");
  assert.doesNotMatch(initialize.slice(roleBranchAt), /localChannel\\.addEventListener\\("message", onLocalMessage\\)/,
    "a inscrição não pode existir somente dentro do ramo GM");
});

test("o evento DOCUMENT_READY é encaminhado à renderização do Jogador", () => {
  const handler = source.match(/function onLocalMessage\\(event\\) \\{[\\s\\S]*?\\n\\}/)?.[0];
  assert.ok(handler, "onLocalMessage precisa existir");
  let displayed = null;
  const onLocalMessage = new Function(
    "pendingCommands", "clearTimeout", "publication", "draft", "updatePublicationControls",
    "updateFileInformation", "setStatus", "renderPreview", "document", "role", "showPlayerDocument",
    `${handler}\\nreturn onLocalMessage;`
  )(
    new Map(), () => {}, {}, null, () => {}, () => {}, () => {}, () => {},
    { querySelector: () => null }, "PLAYER", (record) => { displayed = record; }
  );
  const record = { version: "hash-v2", html: "<!doctype html><html><body>Olá</body></html>" };
  onLocalMessage({ data: { type: "DOCUMENT_READY", document: record } });
  assert.equal(displayed, record);
});
