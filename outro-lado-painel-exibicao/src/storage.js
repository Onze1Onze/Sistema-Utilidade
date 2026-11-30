import { DB_NAME, DB_STORE } from "./constants.js";

let databasePromise;

function openDatabase() {
  if (databasePromise) return databasePromise;
  if (!globalThis.indexedDB) {
    return Promise.reject(new Error("Este navegador não disponibiliza IndexedDB."));
  }

  databasePromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(DB_STORE)) {
        database.createObjectStore(DB_STORE, { keyPath: "id" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Falha ao abrir o armazenamento local."));
    request.onblocked = () => reject(new Error("O armazenamento está bloqueado por outra versão da extensão."));
  });

  return databasePromise;
}

async function transact(mode, operation) {
  const database = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(DB_STORE, mode);
    const store = transaction.objectStore(DB_STORE);
    let result;
    try {
      result = operation(store);
    } catch (error) {
      reject(error);
      return;
    }
    transaction.oncomplete = () => resolve(result?.result);
    transaction.onerror = () => reject(transaction.error ?? new Error("Falha na transação do armazenamento."));
    transaction.onabort = () => reject(transaction.error ?? new Error("Transação do armazenamento cancelada."));
  });
}

export async function putRecord(record) {
  if (!record || typeof record.id !== "string") throw new TypeError("Registro inválido.");
  return transact("readwrite", (store) => store.put(record));
}

export async function getRecord(id) {
  const database = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(DB_STORE, "readonly");
    const request = transaction.objectStore(DB_STORE).get(id);
    request.onsuccess = () => resolve(request.result ?? null);
    request.onerror = () => reject(request.error ?? new Error("Falha ao ler o armazenamento."));
  });
}

export async function deleteRecord(id) {
  return transact("readwrite", (store) => store.delete(id));
}

export async function saveDraft(documentRecord) {
  return putRecord({ ...documentRecord, id: "draft" });
}

export async function getDraft() {
  return getRecord("draft");
}

export async function clearDraft() {
  return deleteRecord("draft");
}

export async function saveDocument(documentRecord) {
  if (!documentRecord?.version) throw new TypeError("Documento sem identificador de versão.");
  return putRecord({ ...documentRecord, id: `document:${documentRecord.version}` });
}

export async function getDocument(version) {
  if (!version) return null;
  return getRecord(`document:${version}`);
}

export async function deleteDocument(version) {
  if (!version) return;
  return deleteRecord(`document:${version}`);
}

export async function savePublication(publication) {
  return putRecord({ id: "publication", ...publication });
}

export async function getPublication() {
  return getRecord("publication");
}

export async function clearAllDocuments() {
  const database = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(DB_STORE, "readwrite");
    const store = transaction.objectStore(DB_STORE);
    const request = store.openCursor();
    request.onsuccess = () => {
      const cursor = request.result;
      if (!cursor) return;
      if (cursor.key === "draft" || String(cursor.key).startsWith("document:")) cursor.delete();
      cursor.continue();
    };
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error("Falha ao limpar os documentos."));
  });
}


export async function getLayoutSettings(scope) {
  if (scope !== "gm" && scope !== "player") throw new TypeError("Perfil de enquadramento inválido.");
  return getRecord(`layout:${scope}`);
}

export async function saveLayoutSettings(scope, settings) {
  if (scope !== "gm" && scope !== "player") throw new TypeError("Perfil de enquadramento inválido.");
  if (!settings || typeof settings !== "object") throw new TypeError("Configuração de enquadramento inválida.");
  return putRecord({
    id: `layout:${scope}`,
    x: settings.x,
    y: settings.y,
    zoom: settings.zoom,
    updatedAt: Date.now()
  });
}
