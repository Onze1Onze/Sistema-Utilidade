export const CHANNEL = "com.onze11.outro-lado.painel-exibicao/v1";
export const META_KEY = "com.onze11.outro-lado.painel-exibicao/publication";
export const LOCAL_CHANNEL = "ol-painel-exibicao-local-v1";
export const DB_NAME = "ol-painel-exibicao-v1";
export const DB_STORE = "records";
export const MAX_DOCUMENT_BYTES = 2 * 1024 * 1024;
export const TRANSFER_CHUNK_BYTES = 10 * 1024;
export const ACK_TIMEOUT_MS = 5000;
export const ACK_RETRIES = 3;
export const DEFAULT_PUBLICATION = Object.freeze({
  status: "removed",
  version: null,
  fileName: null,
  byteLength: 0,
  updatedAt: 0
});
