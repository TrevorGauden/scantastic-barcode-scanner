const DATABASE_NAME = "scantastic.assets.v1";
const STORE_NAME = "models";
const DATABASE_VERSION = 1;

let databasePromise;

function openDatabase() {
  if (!("indexedDB" in window)) {
    return Promise.reject(new Error("This browser does not support persistent model storage"));
  }
  if (databasePromise) return databasePromise;
  databasePromise = new Promise(function (resolve, reject) {
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    request.onupgradeneeded = function () {
      if (!request.result.objectStoreNames.contains(STORE_NAME)) {
        request.result.createObjectStore(STORE_NAME, { keyPath: "productId" });
      }
    };
    request.onsuccess = function () { resolve(request.result); };
    request.onerror = function () { reject(request.error || new Error("Could not open model storage")); };
  });
  return databasePromise;
}

export async function saveModelAsset(productId, blob, fileName) {
  const database = await openDatabase();
  return new Promise(function (resolve, reject) {
    const transaction = database.transaction(STORE_NAME, "readwrite");
    transaction.objectStore(STORE_NAME).put({
      productId: productId,
      blob: blob,
      fileName: fileName
    });
    transaction.oncomplete = resolve;
    transaction.onerror = function () { reject(transaction.error || new Error("Could not save model asset")); };
    transaction.onabort = function () { reject(transaction.error || new Error("Model asset save was aborted")); };
  });
}

export async function getModelAsset(productId) {
  const database = await openDatabase();
  return new Promise(function (resolve, reject) {
    const request = database.transaction(STORE_NAME, "readonly")
      .objectStore(STORE_NAME)
      .get(productId);
    request.onsuccess = function () { resolve(request.result || null); };
    request.onerror = function () { reject(request.error || new Error("Could not read model asset")); };
  });
}
