export function createRequestId() {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID();
  const random = Math.random().toString(36).slice(2);
  return `req-${Date.now().toString(36)}-${random}`;
}

export function isRequestId(value) {
  return typeof value === "string" && value.length >= 8 && value.length <= 80;
}

export function acknowledgementKey(message) {
  if (!message || typeof message.requestId !== "string" || typeof message.type !== "string") return null;
  if (message.type === "snapshot-ack" && Number.isInteger(message.index)) {
    return `${message.requestId}:snapshot-ack:${message.index}`;
  }
  if (message.type === "snapshot-ready" || message.type === "snapshot-committed") {
    return `${message.requestId}:${message.type}`;
  }
  return null;
}

export function isPublishedState(value) {
  return Boolean(value && value.status === "published"
    && typeof value.version === "string" && /^[a-f0-9]{64}$/i.test(value.version)
    && typeof value.fileName === "string"
    && Number.isInteger(value.byteLength) && value.byteLength > 0);
}
