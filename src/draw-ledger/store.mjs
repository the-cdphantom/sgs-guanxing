import { drawKeyMinimum, isDefaultDrawKey } from "./key-rules.mjs";
import {
  convertedTokens,
  hasRewardConversion,
  isGeneralRecruitPool,
  resourceBoxStats,
} from "./special-stats.mjs";

export const DRAW_DATABASE = "yjcm-stargazer-draw-ledger-v1";

export class DrawStore {
  constructor(indexedDB) {
    this.indexedDB = indexedDB;
  }

  open() {
    return (this.opening ??= new Promise((resolve, reject) => {
      const req = this.indexedDB.open(DRAW_DATABASE, 1);
      req.onupgradeneeded = () => {
        req.result.createObjectStore("pools", { keyPath: "key" });
        const batches = req.result.createObjectStore("batches", {
          keyPath: "id",
        });
        batches.createIndex("pool", "poolKey");
        req.result.createObjectStore("choices");
        req.result.createObjectStore("pending", { keyPath: "id" });
      };
      req.onsuccess = () => {
        req.result.onversionchange = () => this.close();
        resolve(req.result);
      };
      req.onerror = () => reject(req.error);
    }).catch((err) => {
      this.opening = null;
      throw err;
    }));
  }

  close() {
    const connection = this.opening;
    this.opening = null;
    connection?.then(
      (db) => db.close(),
      () => {},
    );
  }

  async transact(tables, mode, run) {
    const db = await this.open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(tables, mode);
      let result;
      const set = (value) => {
        result = value;
      };
      tx.oncomplete = () => resolve(result);
      tx.onabort = () => reject(tx.error || new Error("抽卡记录操作已取消"));
      run((name) => tx.objectStore(name), set);
    });
  }

  stage(event) {
    return this.transact(["pending"], "readwrite", (get) =>
      get("pending").add(event),
    );
  }

  pending() {
    return this.transact(["pending"], "readonly", (get, set) => {
      get("pending").getAll().onsuccess = ({ target }) =>
        set(target.result.sort((a, b) => a.at - b.at || a.order - b.order));
    });
  }

  discardPending(id) {
    return this.transact(["pending"], "readwrite", (get) =>
      get("pending").delete(id),
    );
  }

  append({ id, at, count, pool, items }) {
    return this.transact(
      ["pools", "batches", "pending"],
      "readwrite",
      (get, set) => {
        const batches = get("batches"),
          pools = get("pools");
        get("pending").getKey(id).onsuccess = ({ target }) => {
          if (target.result === undefined) {
            set(false);
            return;
          }
          pools.get(pool.key).onsuccess = ({ target: request }) => {
            const old = request.result;
            const prev = old?.totalDraws ?? 0;
            batches.add({
              id,
              poolKey: pool.key,
              at,
              count,
              firstDraw: prev + 1,
              lastDraw: prev + count,
              items,
            });
            get("pending").delete(id);
            pools.put({
              ...pool,
              ...(!pool.pityThreshold && old?.pityThreshold ? { pityThreshold: old.pityThreshold } : {}),
              ...(!pool.recruitConfigId && old?.recruitConfigId ? { recruitConfigId: old.recruitConfigId } : {}),
              ...(pool.keyRules == null && old?.keyRules
                ? { keyRules: old.keyRules }
                : {}),
              ...(!pool.category && old?.category
                ? { category: old.category }
                : {}),
              ...(!pool.resourceDrops && old?.resourceDrops
                ? { resourceDrops: old.resourceDrops }
                : {}),
              totalDraws: prev + count,
              batchCount: (old?.batchCount ?? 0) + 1,
              firstAt: Math.min(at, old?.firstAt ?? at),
              lastAt: Math.max(at, old?.lastAt ?? at),
            });
            set(true);
          };
        };
      },
    );
  }

  listPools() {
    return this.transact(["pools"], "readonly", (get, set) => {
      get("pools").getAll().onsuccess = ({ target }) =>
        set(
          target.result.sort(
            (a, b) => b.lastAt - a.lastAt || a.key.localeCompare(b.key),
          ),
        );
    });
  }

  saveRecruitMetadata(values) {
    if (!values.length) return Promise.resolve();
    return this.transact(["pools"], "readwrite", get => {
      const pools = get("pools");
      for (const value of values) pools.get(value.key).onsuccess = ({ target }) => {
        const old = target.result;
        if (!old || old.periodStart !== value.periodStart || old.periodEnd !== value.periodEnd) return;
        pools.put({ ...old, pityThreshold: value.pityThreshold,
          ...(value.recruitConfigId ? { recruitConfigId: value.recruitConfigId } : {}),
          name: value.name, category: "recruit", keyRules: value.keyRules ?? old.keyRules });
      };
    });
  }

  readPool(key) {
    const result = {};
    return this.transact(
      ["pools", "batches", "choices"],
      "readonly",
      (get, set) => {
        get("pools").get(key).onsuccess = ({ target }) => {
          result.pool = target.result;
        };
        get("batches").index("pool").getAll(key).onsuccess = ({ target }) => {
          result.batches = target.result.sort(
            (a, b) => a.firstDraw - b.firstDraw,
          );
        };
        get("choices").get(key).onsuccess = ({ target }) => {
          result.choices = target.result || {};
        };
        set(result);
      },
    );
  }

  setKeyItem(key, itemId, state) {
    return this.transact(["pools", "choices"], "readwrite", (get, set) => {
      const choices = get("choices");
      get("pools").getKey(key).onsuccess = ({ target }) => {
        if (target.result === undefined) {
          set(false);
          return;
        }
        choices.get(key).onsuccess = ({ target: request }) => {
          const value = request.result || {};
          if (state === null) delete value[itemId];
          else value[itemId] = state;
          if (Object.keys(value).length) choices.put(value, key);
          else choices.delete(key);
          set(true);
        };
      };
    });
  }

  exportAll() {
    const result = {
      schema: 1,
      pools: [],
      batches: [],
      keyItems: [],
      pending: [],
    };
    return this.transact(
      ["pools", "batches", "choices", "pending"],
      "readonly",
      (get, set) => {
        get("pools").getAll().onsuccess = ({ target }) => {
          result.pools = target.result;
        };
        get("pending").getAll().onsuccess = ({ target }) => {
          result.pending = target.result;
        };
        get("batches").getAll().onsuccess = ({ target }) => {
          result.batches = target.result.sort(
            (a, b) =>
              a.poolKey.localeCompare(b.poolKey) || a.firstDraw - b.firstDraw,
          );
        };
        get("choices").openCursor().onsuccess = ({ target }) => {
          const cursor = target.result;
          if (cursor) {
            result.keyItems.push({
              poolKey: cursor.key,
              choices: cursor.value,
            });
            cursor.continue();
          }
        };
        set(result);
      },
    );
  }

  clear() {
    const tables = ["pools", "batches", "choices", "pending"];
    return this.transact(tables, "readwrite", (get) => {
      for (const name of tables) get(name).clear();
    });
  }
}

export function summarizePool({ pool, batches, choices }) {
  if (!pool) return null;
  if (isGeneralRecruitPool(pool)) {
    const draws =
      pool.totalDraws ?? batches.reduce((sum, batch) => sum + batch.count, 0);
    let totalTokens = 0;
    const recruitBatches = batches.map((batch) => {
      const tokens = batch.items.reduce(
        (sum, item) => sum + convertedTokens(item),
        0,
      );
      totalTokens += tokens;
      return { ...batch, items: [], convertedTokens: tokens };
    });
    return {
      pool,
      batches: recruitBatches,
      keyHits: [],
      itemOptions: [],
      recruitStats: {
        draws,
        convertedTokens: totalTokens,
        tokensPerDraw: draws > 0 ? totalTokens / draws : null,
      },
    };
  }
  if (pool.family === "resource-box")
    return {
      pool,
      batches,
      keyHits: [],
      itemOptions: [],
      resourceBoxStats: resourceBoxStats(batches, pool.resourceDrops),
    };
  const keyHits = [],
    loot = new Map();
  const remember = (id, name, defaultKey) =>
    loot.set(id, {
      id,
      name,
      defaultKey: defaultKey || Boolean(loot.get(id)?.defaultKey),
    });
  const detailed = batches.map((batch) => ({
    ...batch,
    items: batch.items.map((item) => {
      // Check each reported reward row before grouping. Do not add two small
      // same-item drops together to make a large lot.
      const converted = hasRewardConversion(item);
      const replacedDefaultKey =
        converted &&
        isDefaultDrawKey(
          pool,
          item.replacedId,
          item.replacedQuantity,
          item.replacedDefaultKey,
        );
      const defaultKey = isDefaultDrawKey(
        pool,
        item.id,
        item.quantity,
        item.defaultKey,
      );
      remember(item.id, item.name, defaultKey);
      if (converted)
        remember(item.replacedId, item.replacedName, replacedDefaultKey);
      return {
        ...item,
        defaultKey,
        ...(converted ? { replacedDefaultKey } : {}),
      };
    }),
  }));
  const itemOptions = [...loot.values()].map((item) => ({
    ...item,
    defaultMinQuantity: drawKeyMinimum(pool, item.id),
    override: choices[item.id] ?? null,
    key: choices[item.id] ?? item.defaultKey,
  }));
  const previous = new Map();
  for (const batch of detailed) {
    const hits = new Map();
    function hit(id, name, quantity, replaced, compensation = false) {
      const prior = hits.get(id);
      hits.set(id, {
        id,
        name,
        quantity: quantity + (prior?.quantity ?? 0),
        replacedQuantity:
          (replaced ? quantity : 0) + (prior?.replacedQuantity ?? 0),
        ...(compensation || prior?.compensationQuantity
          ? {
              compensationQuantity:
                (compensation ? quantity : 0) +
                (prior?.compensationQuantity ?? 0),
            }
          : {}),
      });
    }
    for (const item of batch.items) {
      item.key = choices[item.id] ?? item.defaultKey;
      if (item.key)
        hit(
          item.id,
          item.name,
          item.quantity,
          false,
          hasRewardConversion(item),
        );
      if (hasRewardConversion(item)) {
        item.replacedKey = choices[item.replacedId] ?? item.replacedDefaultKey;
        if (item.replacedKey)
          hit(item.replacedId, item.replacedName, item.replacedQuantity, true);
      }
    }
    for (const hit of hits.values()) {
      const last = previous.get(hit.id);
      const exact = batch.firstDraw === batch.lastDraw;
      const drawsSincePrevious =
        exact && last?.exact ? batch.firstDraw - last.firstDraw : null;
      const row = {
        ...hit,
        batchId: batch.id,
        at: batch.at,
        exact,
        firstDraw: batch.firstDraw,
        lastDraw: batch.lastDraw,
        drawsSincePrevious,
      };
      keyHits.push(row);
      previous.set(hit.id, row);
    }
  }
  return { pool, batches: detailed, keyHits, itemOptions };
}
