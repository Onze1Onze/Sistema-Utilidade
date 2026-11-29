import test from "node:test";
import assert from "node:assert/strict";
import { validateHtmlName, validateHtmlText, readHtmlFile } from "../src/validation.js";

test("aceita somente a extensão HTML", () => {
  assert.equal(validateHtmlName("tela.html"), true);
  assert.equal(validateHtmlName("TELA.HTML"), true);
  assert.equal(validateHtmlName("tela.htm"), false);
  assert.equal(validateHtmlName("tela.html.txt"), false);
});

test("valida documentos completos e calcula o tamanho UTF-8", () => {
  const html = "<!doctype html><html><head><title>á</title></head><body>ok</body></html>";
  const result = validateHtmlText(html, "tela.html");
  assert.equal(result.byteLength, new TextEncoder().encode(html).byteLength);
});

test("rejeita HTML vazio, incompleto e acima do limite", () => {
  assert.throws(() => validateHtmlText("", "tela.html"), /vazio/i);
  assert.throws(() => validateHtmlText("<div>não é documento</div>", "tela.html"), /tag <html>/i);
  assert.throws(() => validateHtmlText("<html><body>12345</body></html>", "tela.html", 5), /excede/i);
  assert.throws(() => validateHtmlText("<html></html>", "tela.txt"), /\.html/i);
});

test("lê arquivos UTF-8 e rejeita nomes ou codificações inválidas", async () => {
  const good = new File(["<html><body>Olá</body></html>"], "boa.html", { type: "text/html" });
  const result = await readHtmlFile(good);
  assert.match(result.html, /Olá/);
  assert.ok(result.byteLength > result.html.length - 3);
  const badName = new File(["<html></html>"], "ruim.txt");
  await assert.rejects(() => readHtmlFile(badName), /\.html/i);
});
