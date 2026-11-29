import test from "node:test";
import assert from "node:assert/strict";
import { addDocumentPolicy, CONTENT_SECURITY_POLICY } from "../src/sandbox.js";
import { readFile } from "node:fs/promises";

test("insere CSP no head sem reescrever a estrutura original", () => {
  const source = "<!doctype html><html><head><title>Original</title></head><body><script>window.ok=1</script></body></html>";
  const secured = addDocumentPolicy(source);
  assert.match(secured, /Content-Security-Policy/);
  assert.match(secured, /<title>Original<\/title>/);
  assert.match(secured, /window\.ok=1/);
});

test("adiciona head de política quando o HTML não possui head", () => {
  const secured = addDocumentPolicy("<html><body>Conteúdo</body></html>");
  assert.match(secured, /<head><meta http-equiv="Content-Security-Policy"/);
  assert.match(secured, /<body>Conteúdo<\/body>/);
});

test("iframe é isolado sem allow-same-origin, popups ou navegação superior", async () => {
  const source = await readFile(new URL("../src/sandbox.js", import.meta.url), "utf8");
  assert.match(source, /setAttribute\("sandbox", "allow-scripts"\)/);
  assert.doesNotMatch(source, /allow-same-origin/);
  assert.doesNotMatch(source, /allow-popups/);
  assert.doesNotMatch(source, /allow-top-navigation/);
  assert.match(CONTENT_SECURITY_POLICY, /object-src 'none'/);
  assert.match(CONTENT_SECURITY_POLICY, /form-action 'none'/);
});
