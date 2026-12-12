const DATABASE = "yjcm-stargazer-match-audio";

export function createMatchAudioStore(indexedDB) {
  let opening;
  function open() {
    return (opening ??= new Promise((resolve, reject) => {
      const request = indexedDB.open(DATABASE, 1);
      request.onupgradeneeded = () =>
        request.result.createObjectStore("settings");
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => {
          db.close();
          opening = null;
        };
        resolve(db);
      };
      request.onerror = () => reject(request.error);
    }).catch((error) => {
      opening = null;
      throw error;
    }));
  }

  async function transact(mode, action) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction("settings", mode);
      const request = action(tx.objectStore("settings"));
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = () => reject(tx.error ?? new Error("音效设置保存失败"));
    });
  }

  return {
    read: () => transact("readonly", (store) => store.getAll()),
    write: (key, value) =>
      transact("readwrite", (store) => store.put({ key, value }, key)),
    remove: (key) => transact("readwrite", (store) => store.delete(key)),
    close() {
      opening?.then(
        (db) => db.close(),
        () => {},
      );
      opening = null;
    },
  };
}
