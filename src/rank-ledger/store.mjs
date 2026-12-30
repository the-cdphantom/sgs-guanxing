export const RANK_DATABASE = "yjcm-stargazer-rank-ledger-v1";
const sameValue = (a, b) =>
  a.score === b.score &&
  JSON.stringify(a.breakdown) === JSON.stringify(b.breakdown);
const day = (at) => Math.floor((at + 28800000) / 86400000);

export class RankStore {
  constructor(indexedDB) {
    this.indexedDB = indexedDB;
  }
  open() {
    return (this.opening ??= new Promise((resolve, reject) => {
      const req = this.indexedDB.open(RANK_DATABASE, 1);
      let blocked = false;
      req.onupgradeneeded = () => {
        const db = req.result;
        db.createObjectStore("settings");
        db.createObjectStore("periods", { keyPath: "key" });
        db.createObjectStore("profiles", { keyPath: "id" }).createIndex(
          "identity",
          "identity",
          { unique: true },
        );
        db.createObjectStore("samples", {
          keyPath: "id",
          autoIncrement: true,
        }).createIndex("profile", "profileId");
      };
      req.onsuccess = () => {
        if (blocked) return req.result.close();
        req.result.onversionchange = () => this.close();
        resolve(req.result);
      };
      req.onerror = () => reject(req.error);
      req.onblocked = () => {
        blocked = true;
        reject(new Error("帅点数据库被占用"));
      };
    }).catch((error) => {
      this.opening = null;
      throw error;
    }));
  }
  close() {
    this.opening?.then(
      (db) => db.close(),
      () => {},
    );
    this.opening = null;
  }
  async transact(names, mode, run) {
    const db = await this.open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(names, mode);
      let result;
      tx.oncomplete = () => resolve(result);
      tx.onabort = () => reject(tx.error || new Error("帅点记录操作失败"));
      try {
        run(
          (name) => tx.objectStore(name),
          (value) => {
            result = value;
          },
        );
      } catch (error) {
        tx.abort();
        reject(error);
      }
    });
  }
  salt(generate) {
    const candidate = generate();
    return this.transact(["settings"], "readwrite", (get, set) => {
      const table = get("settings");
      table.get("identitySalt").onsuccess = ({ target }) => {
        const salt = target.result || candidate;
        if (!target.result) table.add(salt, "identitySalt");
        set(salt);
      };
    });
  }
  findOrCreateProfile({ id, identity, pending = false, name }) {
    return this.transact(["profiles"], "readwrite", (get, set) => {
      const table = get("profiles");
      const req = identity
        ? table.index("identity").get(identity)
        : table.get(id);
      req.onsuccess = ({ target }) => {
        if (target.result) return set(target.result);
        table.count().onsuccess = ({ target }) => {
          const profile = {
            id,
            name:
              name || (pending ? "待确认档案" : "档案 " + (target.result + 1)),
            pending,
            ...(identity ? { identity } : {}),
          };
          table.add(profile);
          set(profile);
        };
      };
    });
  }
  listProfiles() {
    return this.transact(["profiles"], "readonly", (get, set) => {
      get("profiles").getAll().onsuccess = ({ target }) => set(target.result);
    });
  }
  rename(id, name) {
    return this.transact(["profiles"], "readwrite", (get, set) => {
      const table = get("profiles");
      table.get(id).onsuccess = ({ target }) => {
        if (!target.result) return set(false);
        table.put({ ...target.result, name });
        set(true);
      };
    });
  }
  append(sample) {
    return this.transact(["profiles", "samples"], "readwrite", (get, set) => {
      const table = get("samples");
      get("profiles").getKey(sample.profileId).onsuccess = ({ target }) => {
        if (target.result === undefined) return set(false);
        table.index("profile").openCursor(sample.profileId, "prev").onsuccess =
          ({ target }) => {
            const cursor = target.result,
              old = cursor?.value;
            // Compress repeat observations only within the same session/Beijing day.
            // Keeping both endpoints preserves zero-change evidence and boundaries.
            if (
              old &&
              old.sessionId === sample.sessionId &&
              old.lastAt <= sample.at &&
              day(old.at) === day(sample.at) &&
              sameValue(old, sample)
            ) {
              if (old.lastAt !== sample.at)
                cursor.update({ ...old, lastAt: sample.at });
            } else if (
              !old ||
              old.lastAt !== sample.at ||
              !sameValue(old, sample)
            )
              table.add({ ...sample, lastAt: sample.at });
            set(true);
          };
      };
    });
  }
  // Pending rows can be reassigned with their original ids. Compare time, not insertion order.
  latestScores(ids) {
    return this.transact(["samples"], "readonly", (get, set) => {
      const index = get("samples").index("profile");
      const latest = new Map();
      set(latest);
      for (const id of ids) {
        index.openCursor(id).onsuccess = ({ target }) => {
          const cursor = target.result;
          if (!cursor) return;
          const row = cursor.value;
          if (!latest.has(id) || latest.get(id).lastAt <= row.lastAt)
            latest.set(id, { lastAt: row.lastAt, score: row.score });
          cursor.continue();
        };
      }
    });
  }
  samples(id) {
    return this.transact(["samples"], "readonly", (get, set) => {
      get("samples").index("profile").getAll(id).onsuccess = ({ target }) =>
        set(target.result);
    });
  }
  savePeriods(periods) {
    return this.transact(["periods"], "readwrite", (get) => {
      const table = get("periods");
      table.getAll().onsuccess = ({ target }) => {
        const saved = new Map(target.result.map((row) => [row.key, row]));
        for (const period of periods) {
          const conflicts = [...saved.values()].filter(
            (row) =>
              row.sourceUrl === period.sourceUrl || row.start === period.start,
          );
          if (
            conflicts.some(
              (row) => row.fetchedAt && row.fetchedAt > period.fetchedAt,
            )
          )
            continue;
          for (const row of conflicts) {
            if (row.key === period.key) continue;
            table.delete(row.key);
            saved.delete(row.key);
          }
          table.put(period);
          saved.set(period.key, period);
        }
      };
    });
  }
  periods() {
    return this.transact(["periods"], "readonly", (get, set) => {
      get("periods").getAll().onsuccess = ({ target }) => set(target.result);
    });
  }
  // Explicitly assign an unidentified session's pending samples to a chosen local profile.
  assign(from, to) {
    if (from === to) return Promise.resolve(true);
    return this.transact(["profiles", "samples"], "readwrite", (get, set) => {
      const profiles = get("profiles"),
        samples = get("samples");
      profiles.get(from).onsuccess = ({ target }) => {
        if (!target.result?.pending) return set(false);
        profiles.get(to).onsuccess = ({ target }) => {
          if (!target.result || target.result.pending) return set(false);
          samples.index("profile").openCursor(from).onsuccess = ({
            target,
          }) => {
            const cursor = target.result;
            if (!cursor) {
              profiles.delete(from);
              return set(true);
            }
            cursor.update({ ...cursor.value, profileId: to });
            cursor.continue();
          };
        };
      };
    });
  }
  clear(id) {
    return this.transact(["samples"], "readwrite", (get) => {
      get("samples").index("profile").openCursor(id).onsuccess = ({
        target,
      }) => {
        const cursor = target.result;
        if (cursor) {
          cursor.delete();
          cursor.continue();
        }
      };
    });
  }
}
