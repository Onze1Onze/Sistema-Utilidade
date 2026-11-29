import test from "node:test";
import assert from "node:assert/strict";
import { splitBytes, concatChunks, encodeDocument, bytesToBase64, base64ToBytes, decodeUtf8 } from "../src/transfer.js";
import { TRANSFER_CHUNK_BYTES } from "../src/constants.js";

test("divide documentos em blocos pequenos sem perder bytes", () => {
  const source = new TextEncoder().encode("á漢字".repeat(6000));
  const chunks = splitBytes(source);
  assert.ok(chunks.every((chunk) => chunk.byteLength <= TRANSFER_CHUNK_BYTES));
  assert.deepEqual(concatChunks(chunks, source.byteLength), source);
});

test("converte blocos binários para Base64 e volta", () => {
  const source = new TextEncoder().encode("Documento HTML — conteúdo: 🜏");
  assert.deepEqual(base64ToBytes(bytesToBase64(source)), source);
  assert.equal(decodeUtf8(source), "Documento HTML — conteúdo: 🜏");
});

test("gera uma versão SHA-256 determinística", async () => {
  const first = await encodeDocument("<html><body>um</body></html>");
  const second = await encodeDocument("<html><body>um</body></html>");
  const changed = await encodeDocument("<html><body>dois</body></html>");
  assert.equal(first.version, second.version);
  assert.notEqual(first.version, changed.version);
  assert.match(first.version, /^[a-f0-9]{64}$/);
});

test("recusa concatenação quando o tamanho não confere", () => {
  assert.throws(() => concatChunks([new Uint8Array([1, 2])], 3), /tamanho anunciado/i);
});
