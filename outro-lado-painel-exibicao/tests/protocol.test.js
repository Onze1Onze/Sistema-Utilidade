import test from "node:test";
import assert from "node:assert/strict";
import { acknowledgementKey, isPublishedState, isRequestId } from "../src/protocol.js";

test("chaves de confirmação distinguem o bloco de cada transferência", () => {
  assert.equal(acknowledgementKey({ type: "snapshot-ack", requestId: "request-123", index: 4 }), "request-123:snapshot-ack:4");
  assert.equal(acknowledgementKey({ type: "snapshot-ready", requestId: "request-123" }), "request-123:snapshot-ready");
  assert.equal(acknowledgementKey({ type: "snapshot-committed", requestId: "request-123" }), "request-123:snapshot-committed");
  assert.equal(acknowledgementKey({ type: "snapshot-ack", requestId: "request-123" }), null);
});

test("valida estado ativo e identificadores de requisição", () => {
  assert.equal(isPublishedState({ status: "published", version: "a".repeat(64), fileName: "x.html", byteLength: 12 }), true);
  assert.equal(isPublishedState({ status: "published", version: "bad", fileName: "x.html", byteLength: 12 }), false);
  assert.equal(isRequestId("request-123"), true);
  assert.equal(isRequestId("short"), false);
});
