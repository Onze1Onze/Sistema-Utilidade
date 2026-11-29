import { MAX_DOCUMENT_BYTES } from "./constants.js";

export function validateHtmlName(name) {
  return typeof name === "string" && /\.html$/i.test(name.trim());
}

export function validateHtmlText(text, name, maxBytes = MAX_DOCUMENT_BYTES) {
  if (!validateHtmlName(name)) {
    throw new Error("Selecione um arquivo com extensão .html.");
  }
  if (typeof text !== "string" || !text.trim()) {
    throw new Error("O documento está vazio.");
  }
  if (!/<html(?:\s|>)/i.test(text)) {
    throw new Error("O arquivo precisa conter um documento HTML completo, incluindo a tag <html>.");
  }
  const byteLength = new TextEncoder().encode(text).byteLength;
  if (byteLength > maxBytes) {
    const limit = (maxBytes / 1024 / 1024).toFixed(0);
    throw new Error(`O documento excede o limite de ${limit} MB.`);
  }
  return { byteLength };
}

export async function readHtmlFile(file, maxBytes = MAX_DOCUMENT_BYTES) {
  if (!file || typeof file.name !== "string") throw new Error("Nenhum arquivo foi selecionado.");
  if (!validateHtmlName(file.name)) throw new Error("Selecione um arquivo com extensão .html.");
  if (Number.isFinite(file.size) && file.size > maxBytes) {
    throw new Error(`O documento excede o limite de ${(maxBytes / 1024 / 1024).toFixed(0)} MB.`);
  }
  const buffer = await file.arrayBuffer();
  if (buffer.byteLength > maxBytes) {
    throw new Error(`O documento excede o limite de ${(maxBytes / 1024 / 1024).toFixed(0)} MB.`);
  }
  let text;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(buffer);
  } catch {
    throw new Error("Não foi possível interpretar o arquivo como UTF-8.");
  }
  const validation = validateHtmlText(text, file.name, maxBytes);
  return {
    fileName: file.name,
    html: text,
    byteLength: validation.byteLength
  };
}
