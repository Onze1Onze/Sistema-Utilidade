import { MAX_DOCUMENT_BYTES, TRANSFER_CHUNK_BYTES } from "./constants.js";

export async function hashBytes(bytes) {
  if (!globalThis.crypto?.subtle) throw new Error("Este navegador não oferece SHA-256 neste contexto seguro.");
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((value) => value.toString(16).padStart(2, "0")).join("");
}

export async function encodeDocument(html, maxBytes = MAX_DOCUMENT_BYTES) {
  const bytes = new TextEncoder().encode(html);
  if (bytes.byteLength > maxBytes) throw new Error("Documento acima do limite permitido.");
  return {
    bytes,
    version: await hashBytes(bytes),
    byteLength: bytes.byteLength
  };
}

export function splitBytes(bytes, chunkSize = TRANSFER_CHUNK_BYTES) {
  if (!(bytes instanceof Uint8Array)) throw new TypeError("A transferência exige Uint8Array.");
  if (!Number.isInteger(chunkSize) || chunkSize < 1) throw new RangeError("Tamanho de bloco inválido.");
  const chunks = [];
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    chunks.push(bytes.slice(offset, Math.min(offset + chunkSize, bytes.length)));
  }
  return chunks;
}

export function bytesToBase64(bytes) {
  let binary = "";
  const windowSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += windowSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, Math.min(offset + windowSize, bytes.length)));
  }
  return btoa(binary);
}

export function base64ToBytes(base64) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

export function concatChunks(chunks, expectedBytes) {
  const total = chunks.reduce((sum, chunk) => sum + chunk.byteLength, 0);
  if (total !== expectedBytes) throw new Error("A quantidade de dados recebida não corresponde ao tamanho anunciado.");
  const result = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return result;
}

export function decodeUtf8(bytes) {
  return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
}
