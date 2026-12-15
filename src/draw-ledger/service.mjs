import {
  buildDrawCatalog,
  catalogDrawCategory,
  catalogKeyRules,
  describeDraw,
} from "./catalog.mjs";
import { usesPoolKeyRules } from "./key-rules.mjs";
import { numberId, observeGameDraws } from "./protocol.mjs";
import { isGeneralRecruitPool } from "./special-stats.mjs";
import { DrawStore, summarizePool } from "./store.mjs";
import { database } from "../browser-access.mjs";

const JADE_PENDING_TTL = 2 * 86400000;
const JADE_PENDING_LIMIT = 100;

const batchId = (crypto) =>
  crypto.randomUUID?.() ||
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (n) =>
    n.toString(16).padStart(2, "0"),
  ).join("");

export function createDrawLedger({
  win,
  page = win,
  loadCatalog,
  store = new DrawStore(database(win)),
  now = Date.now,
  uuid = () => batchId(win.crypto),
}) {
  let closing = false,
    order = 0,
    catalog,
    catalogAt = -Infinity,
    freshAt = -Infinity;
  let state = { capture: "waiting", revision: 0, unrecognized: 0, error: null };
  const subscribers = new Set();
  const recruitPeriods = new Map();
  let queue = Promise.resolve();
  let channel;
  try {
    if (win.BroadcastChannel)
      channel = new win.BroadcastChannel("yjcm-stargazer:draw-ledger");
  } catch {}
  const update = (fields) => {
    if (closing) return;
    state = { ...state, ...fields };
    for (const fn of subscribers) {
      try {
        fn(state);
      } catch {}
    }
  };
  const changed = (broadcast = true) => {
    update({ revision: state.revision + 1 });
    if (broadcast && !closing) {
      try {
        channel?.postMessage("changed");
      } catch {}
    }
  };
  if (channel)
    channel.onmessage = (event) => {
      if (event.data === "changed") changed(false);
    };
  function schedule(fn, writing = true) {
    const job = queue.then(fn);
    queue = job.catch(() => {
      if (writing) update({ error: "抽卡记录没存上，请检查网站存储权限和剩余空间。" });
    });
    return job;
  }

  async function getCatalog(fresh = false) {
    const elapsed = now() - (fresh ? freshAt : catalogAt);
    if (elapsed >= 0 && elapsed < (fresh ? 20 * 60000 : 6 * 3600000) && catalog)
      return catalog;
    if (fresh) freshAt = now();
    else catalogAt = now();
    try {
      if (!closing && loadCatalog) catalog = await loadCatalog({ fresh });
    } catch {
      /* Keep the draw even when only IDs are known. */
    }
    return (catalog ??= buildDrawCatalog({}));
  }

  async function classifyLegacyPools(pools) {
    const needsCategory = (pool) =>
      pool?.family === "chest" && pool.periodStart != null && !pool.category;
    const current = pools.some(needsCategory) ? await getCatalog() : null;
    return pools.map((pool) => {
      if (isGeneralRecruitPool(pool))
        return { ...pool, category: "general-recruit" };
      const category =
        needsCategory(pool) && catalogDrawCategory(pool, current);
      return category ? { ...pool, category } : pool;
    });
  }

  async function flush() {
    const pending = await store.pending();
    if (!pending.length || closing) return;
    let current = await getCatalog(),
      touched = false,
      waitingForJadeCatalog = pending.filter(
        (event) => event.draw.family === "jade-box",
      ).length;
    for (const event of pending) {
      if (closing) break; // Staged draws are still available on the next page load.
      const { draw, livePeriod, at, id } = event;
      if (draw.family === "jade-box") waitingForJadeCatalog--;
      let info = describeDraw(draw, at, current, livePeriod);
      if (
        !info ||
        (draw.family !== "jade-box" && info.pool.periodStart === null) ||
        (draw.family === "resource-box" && !info.pool.resourceDrops) ||
        (usesPoolKeyRules(draw.family) &&
          draw.family !== "recruit" &&
          !info.pool.keyRules) ||
        draw.items.some(
          (item) =>
            !current.items[item.id] ||
            (item.replacedId && !current.items[item.replacedId]),
        )
      ) {
        current = await getCatalog(true);
        if (closing) break;
        info = describeDraw(draw, at, current, livePeriod);
      }
      if (!info) {
        // No usable configuration yet: leave evidence for the next flush.
        if (
          current.jadeReady ||
          now() - at >= JADE_PENDING_TTL ||
          waitingForJadeCatalog >= JADE_PENDING_LIMIT
        )
          await store.discardPending(id);
        continue;
      }
      touched =
        (await store.append({ id, at, count: draw.count, ...info })) || touched;
    }
    if (touched) {
      update({ error: null });
      changed();
    }
  }

  const ready = schedule(flush);
  let inFlight = false,
    dirty = false;
  // Stage synchronously queued writes independently of public configuration
  // downloads; a slow download cannot hold a new draw in memory only.
  const staged = new Set();
  function capture(draw, livePeriod) {
    if (closing) return;
    const job = store.stage({
      id: uuid(),
      at: now(),
      order: order++,
      draw,
      livePeriod,
    });
    staged.add(job);
    job.then(
      () => {
        staged.delete(job);
        dirty = true;
        if (inFlight || closing) return;
        inFlight = true;
        schedule(async () => {
          try {
            do {
              dirty = false;
              await flush();
            } while (dirty && !closing);
          } finally {
            inFlight = false;
          }
        });
      },
      () => {
        staged.delete(job);
        update({ error: "抽卡记录没存上，可能是浏览器空间不够或开启了无痕模式。" });
      },
    );
  }
  const stop = observeGameDraws(win, page, {
    draw: capture,
    status: (capture) => update({ capture }),
    unrecognized: () => update({ unrecognized: state.unrecognized + 1 }),
    recruitCatalog(periods) {
      let updated = false;
      for (const period of periods) {
        const prior = recruitPeriods.get(period.activityId);
        if (JSON.stringify(prior) === JSON.stringify(period)) continue;
        recruitPeriods.set(period.activityId, period);
        updated = true;
      }
      if (updated) changed(false);
    },
  });
  const settleStaged = () => Promise.allSettled([...staged]);
  const read = async (fn) => {
    await settleStaged();
    return schedule(fn, false);
  };

  return {
    ready,
    getState: () => state,
    subscribe(fn) {
      if (closing) return () => {};
      subscribers.add(fn);
      fn(state);
      return () => subscribers.delete(fn);
    },
    listPools: () =>
      read(async () => classifyLegacyPools(await store.listPools())),
    readPool: (key) =>
      read(async () => {
        const result = await store.readPool(key);
        [result.pool] = await classifyLegacyPools([result.pool]);
        const pool = result.pool;
        if (
          pool?.periodStart != null &&
          usesPoolKeyRules(pool.family) &&
          !pool.keyRules
        ) {
          const live = recruitPeriods.get(pool.activityId);
          let current = pool.family === "recruit" ? null : await getCatalog();
          const rules = () => catalogKeyRules(pool, current, live ? [live] : []);
          if (pool.family !== "recruit" && !rules())
            current = await getCatalog(true);
          const keyRules = rules();
          if (keyRules) result.pool = { ...pool, keyRules };
        }
        return summarizePool(result);
      }),
    setKeyItem: (key, itemId, value) => {
      if (
        typeof key !== "string" ||
        !numberId(itemId) ||
        (value !== null && typeof value !== "boolean")
      )
        return Promise.reject(new TypeError("无效的关键道具设置"));
      return read(async () => {
        const ok = await store.setKeyItem(key, itemId, value);
        if (ok) changed();
        return ok;
      });
    },
    exportLedger: () => read(() => store.exportAll()),
    clear: () =>
      read(async () => {
        await store.clear();
        changed();
      }),
    destroy() {
      closing = true;
      stop();
      subscribers.clear();
      channel?.close();
      Promise.allSettled([queue, ...staged]).then(() => store.close());
    },
  };
}
