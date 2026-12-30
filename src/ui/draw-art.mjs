import { DRAW_ASSET_ROOT } from "../item-art.mjs";

export const badgeLetter = name => [...String(name || "奖").trim()][0] || "奖";
export const artType = art => [4, 235].includes(art?.type) ? "武将" :
  art?.type === 5 ? "皮肤" : "道具";
export function poolArtId(pool, artwork, prizes = pool?.keyRules?.prizes || []) {
  if (pool?.family === "general-ticket" || pool?.family === "general-star")
    return 790004;
  if (pool?.family === "resource-box") return 310088;
  if (pool?.family === "jade-box" && artwork[pool.configId]?.icon) return pool.configId;
  return prizes.find(id => artwork[id]?.preview) ||
    prizes.find(id => artwork[id]?.icon) ||
    (pool?.family === "pray" ? pool.keyRules?.loveKnotId : pool?.family === "jade-box" ? pool.configId : null);
}
export const drawDepth = (lastDraw, totalDraws) =>
  Math.max(0, Math.min(1, Number(lastDraw) / Math.max(1, Number(totalDraws)) || 0));
export const depthTone = value => value < .35 ? "early" : value < .75 ? "mid" : "late";
export function depthReference(pool) {
  if (pool?.family !== "recruit" && pool?.category !== "recruit") return null;
  const configured = Number(pool.pityThreshold);
  return configured === 100 || configured === 120 ? configured : null;
}

// Fetch only public PNGs. Credentials and referrer are omitted. Blob URLs
// give both DOM and Canvas an origin-clean image even when the game is framed.
export function createDrawArt(document) {
  const win = document.defaultView, cache = new Map();
  const waiting = [];
  let closed = false, running = 0, generation = 0;
  function pump() {
    while (!closed && running < 4 && waiting.length) {
      const entry = waiting.shift();
      running++;
      entry.run().then(entry.resolve, () => entry.resolve(null)).finally(() => {
        running--;
        pump();
      });
    }
  }
  function load(path) {
    if (closed || !/^res\/assets\/runtime\/(?:general\/(?:head|big\/static)|dress\/static\/head|item\/80x80)\/[a-z0-9_-]{1,80}\.png$/i.test(path || "") ||
        typeof win?.fetch !== "function" || !win.URL?.createObjectURL) return Promise.resolve(null);
    if (cache.has(path)) return cache.get(path).promise;
    if (cache.size >= 256) {
      const entry = [...cache].find(([, item]) => item.settled);
      if (!entry) return Promise.resolve(null);
      cache.delete(entry[0]);
      if (entry[1].url) win.URL.revokeObjectURL(entry[1].url);
    }
    const controller = new AbortController(), entry = { controller, url: "" };
    entry.run = async () => {
      const timer = win.setTimeout(() => controller.abort(), 4500);
      try {
        const response = await win.fetch(DRAW_ASSET_ROOT + path, {
          credentials: "omit", referrerPolicy: "no-referrer", redirect: "error", signal: controller.signal,
        });
        if (!response.ok || Number(response.headers.get("content-length")) > 8e6) return null;
        if (!/^image\/png(?:;|$)/i.test(response.headers.get("content-type") || "")) return null;
        const blob = await response.blob();
        if (closed || controller.signal.aborted || blob.size > 8e6 || !blob.size) return null;
        entry.url = win.URL.createObjectURL(blob);
        const img = new win.Image();
        img.src = entry.url;
        await Promise.race([img.decode(), new Promise((_, reject) => {
          controller.signal.addEventListener("abort", () => reject(new Error("图片读取超时")), { once: true });
        })]);
        if (closed || controller.signal.aborted || !img.naturalWidth) return null;
        entry.loaded = true;
        return img;
      } catch { return null; }
      finally {
        win.clearTimeout(timer);
        entry.settled = true;
        if (entry.url && !entry.loaded) {
          // Failed images can retain a large decoded buffer until destruction.
          win.URL.revokeObjectURL(entry.url);
          entry.url = "";
        }
      }
    };
    entry.promise = new Promise(resolve => { entry.resolve = resolve; });
    cache.set(path, entry);
    waiting.push(entry);
    pump();
    return entry.promise;
  }
  function mount(node, path) {
    const epoch = generation;
    void load(path).then(img => {
      if (!img || !node.isConnected || closed || epoch !== generation) return;
      const copy = document.createElement("img");
      copy.alt = "";
      copy.addEventListener("error", () => copy.remove(), { once: true });
      copy.src = img.src;
      node.prepend(copy);
    });
  }
  function suspend() {
    generation++;
    for (const entry of waiting.splice(0)) entry.resolve(null);
    for (const [path, entry] of cache) {
      if (entry.settled) continue;
      cache.delete(path);
      entry.controller.abort();
    }
  }
  return {
    load, mount, suspend,
    destroy() {
      closed = true;
      suspend();
      for (const entry of cache.values()) {
        entry.controller.abort();
        if (entry.url) win.URL.revokeObjectURL(entry.url);
      }
      cache.clear();
    },
  };
}
