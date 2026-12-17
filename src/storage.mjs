import { gzipSync, gunzipSync, strToU8, strFromU8 } from "fflate";

export const DATABASE_NAME = "yjcm-stargazer-v1";
export const pack = (value) =>
  gzipSync(strToU8(JSON.stringify(value)), { level: 3 });
export const unpack = (bytes) => JSON.parse(strFromU8(gunzipSync(bytes)));

export function prepareCommit(snapshot, report, old) {
  const changed =
    !report.baseline &&
    report.counts.added + report.counts.modified + report.counts.removed > 0;
  const packedReport = pack(report);
  return {
    hash: snapshot.hash,
    at: snapshot.capturedAt,
    checkedAt: snapshot.capturedAt,
    snapshot: old?.hash === snapshot.hash ? null : pack(snapshot),
    report: packedReport,
    lastChanges: changed ? packedReport : null,
  };
}

export class Store {
  constructor(indexedDB = globalThis.indexedDB) {
    this.indexedDB = indexedDB;
  }

  open() {
    this.opening ??= new Promise((resolve, reject) => {
      const request = this.indexedDB.open(DATABASE_NAME, 1);
      let blocked = false;
      request.onupgradeneeded = () => request.result.createObjectStore("state");
      request.onsuccess = () => {
        const db = request.result;
        if (blocked) {
          db.close();
          return;
        }
        db.onversionchange = () => this.close();
        resolve(db);
      };
      request.onerror = () => reject(request.error);
      request.onblocked = () => {
        blocked = true;
        reject(new Error("数据库升级被其他标签页占用，请关闭旧标签页"));
      };
    }).catch((error) => {
      this.opening = null;
      throw error;
    });
    return this.opening;
  }

  close() {
    const opening = this.opening;
    this.opening = null;
    opening?.then(
      (db) => db.close(),
      () => {},
    );
  }

  async get(key) {
    const db = await this.open();
    return new Promise((resolve, reject) => {
      const request = db.transaction("state").objectStore("state").get(key);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  async set(key, value) {
    const db = await this.open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction("state", "readwrite");
      tx.objectStore("state").put(value, key);
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error || new Error("设置保存事务中止"));
    });
  }

  read(source) {
    return this.get("source:" + source);
  }

  commit(source, snapshot, report, old) {
    return this.commitPrepared(
      source,
      prepareCommit(snapshot, report, old),
      old,
    );
  }

  async commitPrepared(source, prepared, expected, { signal, primary } = {}) {
    const db = await this.open();
    if (signal?.aborted) throw new Error("快照保存已取消");
    return new Promise((resolve, reject) => {
      const tx = db.transaction("state", "readwrite");
      const values = tx.objectStore("state");
      const key = "source:" + source;
      const read = values.get(key);
      let saved, failure;
      function abort() {
        try {
          tx.abort();
        } catch {}
      }
      signal?.addEventListener("abort", abort, { once: true });
      tx.oncomplete = () => {
        signal?.removeEventListener("abort", abort);
        resolve(saved);
      };
      tx.onabort = () => {
        signal?.removeEventListener("abort", abort);
        reject(failure || tx.error || new Error("快照保存事务中止"));
      };
      read.onsuccess = () => {
        const old = read.result;
        if ((old?.revision ?? 0) !== (expected?.revision ?? 0)) {
          failure = new Error("另一个标签页已更新此基线，请重新检测");
          abort();
          return;
        }
        const same = old?.hash === prepared.hash;
        const history = old?.history || [];
        saved = {
          revision: (old?.revision ?? 0) + 1,
          hash: prepared.hash,
          at: same ? old.at : prepared.at,
          checkedAt: prepared.checkedAt,
          snapshot: same ? old.snapshot : prepared.snapshot,
          report: prepared.report,
          history:
            same || !old?.snapshot
              ? history
              : [
                  { at: old.at, hash: old.hash, snapshot: old.snapshot },
                  ...history,
                ].slice(0, 4),
          lastChanges: prepared.lastChanges || old?.lastChanges || null,
        };
        values.put(saved, key);
        if (primary) values.put({ primary, key: source }, "lastConfig");
      };
    });
  }
}
