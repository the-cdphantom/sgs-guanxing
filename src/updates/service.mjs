import { Store } from "../storage.mjs";
import { database, optional } from "../browser-access.mjs";
import { compareVersions, verifyRelease } from "./release.mjs";
import { fetchRelease } from "./transport.mjs";
import { updateChoice } from "./channels.mjs";

const HOUR = 3600000;
const DAY = 24 * HOUR;
const RETRY = [1, 2, 4, 8, 24];
const RESULT_KEY = "updates:result";
const AUTO_KEY = "updates:auto";
const CHANNEL_KEY = "updates:channel";
const LOCK = "yjcm-stargazer:updates";

export function createUpdates({
  win,
  version,
  config,
  store = new Store(database(win)),
  request = (url, options) => fetchRelease(win, url, options),
  now = Date.now,
  random = Math.random,
}) {
  const { channels, publicKeys } = config;
  const document = win.document;
  const sources = new Map(channels.map((channel) => [channel.id, channel]));
  const subtle = optional(() => win.isSecureContext && win.crypto?.subtle);
  const supported = Boolean(subtle);
  let locks = optional(() => win.navigator.locks);
  const lifecycle = new AbortController();
  const listeners = new Set();
  let result = {}, timer, inFlight, auto = true, storageOK = true;
  let lastManual = -Infinity, cancelRead, generation = 0;
  let view = {
    currentVersion: version, auto, channel: "github", checkedAt: null, candidate: null, links: [],
    manualLinks: channels.map(({ id, label, releasePageUrl }) => ({ id, label, url: releasePageUrl })),
    status: channels.length ? (supported ? "idle" : "insecure") : "unconfigured",
  };
  function emit(fields) {
    if (lifecycle.signal.aborted) return;
    view = { ...view, ...fields };
    for (const listener of listeners) listener(view);
  }

  async function verified(entry) {
    if (!sources.has(entry?.id)) return null;
    try {
      const release = await verifyRelease(entry.text, publicKeys, subtle);
      if (release.channels.includes(entry.id)) return { id: entry.id, text: entry.text, release };
    } catch {}
    return null;
  }

  function select(entries, known) {
    const highest = [...entries, ...known].sort(
      (a, b) => compareVersions(b.release.version, a.release.version),
    )[0];
    if (!highest) return { best: [], status: "unavailable" };
    const newest = highest.release.version;
    const best = [...new Map([ ...entries, ...known ]
      .filter((entry) => entry.release.version === newest)
      .map((entry) => [entry.release.sha256, entry])).values()].slice(0, 2);
    if (best.length > 1) return { best, status: "conflict" };
    const matching = entries.filter((entry) => entry.release.version === newest);
    if (!matching.length) return { best, status: entries.length ? "lagging" : "unavailable" };
    if (compareVersions(newest, version) <= 0)
      return { best, status: entries.length === channels.length ? "current" : "partially-current" };
    return { best, status: "available", matching };
  }

  function show(record) {
    const { entries = [], best = [], checkedAt, failures } = record;
    let { status, matching } = select(entries, best);
    if (!checkedAt) status = "idle";
    else if (failures && status !== "conflict") status = "unavailable";
    const usable = status === "available" && checkedAt <= now() && now() - checkedAt < DAY;
    emit({
      status, checkedAt: checkedAt ?? null,
      candidate: status === "available" ? matching[0].release.version : null,
      links: usable ? matching.map(({ id, release }) => {
        const channel = sources.get(id);
        return { id, label: channel.label, url: channel.installUrlTemplate.replace("{version}", release.version) };
      }) : [],
    });
  }

  async function load() {
    if (!supported || !channels.length || !storageOK) return;
    try {
      const saved = await store.get(RESULT_KEY);
      if (!saved || !Number.isFinite(saved.checkedAt) || saved.checkedAt > now()) return;
      const readEntries = async (values) => (await Promise.all(
        (Array.isArray(values) ? values.slice(0, 2) : []).map(verified),
      )).filter(Boolean);
      result = {
        checkedAt: saved.checkedAt,
        nextAt: Number.isFinite(saved.nextAt) ? Math.min(saved.nextAt, saved.checkedAt + DAY + 300000) : 0,
        failures: Number.isInteger(saved.failures) && saved.failures >= 0 ? Math.min(saved.failures, RETRY.length) : 0,
        entries: await readEntries(saved.entries),
        best: await readEntries(saved.best),
      };
      show(result);
    } catch {
      storageOK = false;
    }
  }

  function schedule(delay) {
    win.clearTimeout(timer);
    if (view.channel !== "github" || !auto || !storageOK || !supported || !channels.length || lifecycle.signal.aborted ||
        !locks?.request || document.hidden || win.navigator.onLine === false) return;
    timer = win.setTimeout(() => void check().catch(() => {}), delay);
  }
  function delayNext() {
    schedule(Math.max(1000, (result.nextAt || 0) - now()));
  }

  const ready = Promise.resolve().then(async () => {
    try {
      auto = (await store.get(AUTO_KEY)) !== false;
      emit({ auto, channel: updateChoice(await store.get(CHANNEL_KEY)).id });
    } catch {
      storageOK = false;
    }
    if (lifecycle.signal.aborted) return;
    await load();
    schedule(Math.max((result.nextAt || 0) - now(), 30000 + random() * 60000));
  });

  async function readChannel(channel) {
    const controller = new AbortController();
    const cancel = () => controller.abort();
    cancelRead = cancel;
    lifecycle.signal.addEventListener("abort", cancel, { once: true });
    let timeout;
    try {
      const expired = new Promise((resolve) => {
        timeout = win.setTimeout(() => { cancel(); resolve(null); }, 5000);
      });
      const pending = Promise.resolve()
        .then(() => request(channel.manifestUrl, { signal: controller.signal }))
        .then((text) => controller.signal.aborted ? null : verified({ id: channel.id, text }));
      return await Promise.race([pending, expired]);
    } catch {} finally {
      win.clearTimeout(timeout);
      cancelRead = undefined;
      lifecycle.signal.removeEventListener("abort", cancel);
    }
    return null;
  }

  async function poll(manual, requestedAt, previousCheck) {
    await load();
    if (lifecycle.signal.aborted) return;
    if (storageOK) {
      try {
        auto = (await store.get(AUTO_KEY)) !== false;
        const channel = updateChoice(await store.get(CHANNEL_KEY)).id;
        if (auto !== view.auto || channel !== view.channel) emit({ auto, channel });
      } catch {
        storageOK = false;
      }
    }
    if (view.channel !== "github" || lifecycle.signal.aborted) return;
    if (!manual && (!auto || !storageOK || document.hidden || (result.nextAt || 0) > now())) return;
    if (manual && result.checkedAt >= requestedAt && result.checkedAt !== previousCheck) return;
    if (win.navigator.onLine === false) {
      emit({ status: "unavailable", candidate: null, links: [] });
      return;
    }
    const started = generation;
    emit({ status: "checking", candidate: null, links: [] });
    const entries = [];
    for (const channel of channels) {
      if (lifecycle.signal.aborted || view.channel !== "github" || started !== generation) return;
      const entry = await readChannel(channel);
      if (entry) entries.push(entry);
    }
    if (lifecycle.signal.aborted || started !== generation) return;
    const checkedAt = now();
    const { best } = select(entries, result.best || []);
    const failures = entries.length ? 0 : Math.min((result.failures || 0) + 1, RETRY.length);
    const delay = failures ? RETRY[failures - 1] * HOUR + random() * 300000 : DAY;
    result = { checkedAt, nextAt: checkedAt + delay, failures, entries, best };
    show(result);
    if (!storageOK) return;
    try {
      const strip = (items) => items.map(({ id, text }) => ({ id, text }));
      await store.set(RESULT_KEY, { ...result, entries: strip(entries), best: strip(best) });
    } catch {
      storageOK = false;
    }
  }

  function check({ manual = false } = {}) {
    if (inFlight) return inFlight;
    if (view.channel !== "github" || !supported || !channels.length || lifecycle.signal.aborted) return Promise.resolve(view);
    const requestedAt = now();
    const previousCheck = result.checkedAt;
    if (manual && requestedAt - lastManual < 10000) return Promise.resolve(view);
    if (manual) lastManual = requestedAt;
    inFlight = ready.then(async () => {
      if (lifecycle.signal.aborted) return;
      if (!locks?.request) {
        if (manual) await poll(true, requestedAt, previousCheck);
        return;
      }
      let entered = false;
      try {
        await locks.request(LOCK, { signal: lifecycle.signal }, () => {
          entered = true;
          return poll(manual, requestedAt, previousCheck);
        });
      } catch (error) {
        if (entered || !["SecurityError", "NotAllowedError"].includes(error.name)) throw error;
        locks = null;
        if (manual && !lifecycle.signal.aborted) await poll(true, requestedAt, previousCheck);
      }
    }).catch(() => {
      if (!lifecycle.signal.aborted) emit({ status: "unavailable", candidate: null, links: [] });
    }).finally(() => {
      inFlight = null;
      if (!lifecycle.signal.aborted && locks?.request && win.navigator.onLine !== false)
        delayNext();
    }).then(() => view);
    return inFlight;
  }

  function wake() {
    if (auto) schedule(Math.max((result.nextAt || 0) - now(), 30000));
  }
  document.addEventListener("visibilitychange", wake);
  win.addEventListener("online", wake);
  return {
    getState: () => view,
    subscribe(listener) {
      listeners.add(listener);
      listener(view);
      return () => listeners.delete(listener);
    },
    check,
    async setChannel(id) {
      await ready;
      if (lifecycle.signal.aborted) return;
      if (updateChoice(id).id !== id) throw new Error("未知更新渠道");
      await store.set(CHANNEL_KEY, id);
      win.clearTimeout(timer);
      generation++;
      cancelRead?.();
      lastManual = -Infinity;
      if (view.status === "checking") show(result);
      emit({ channel: id });
      wake();
    },
    async setAuto(enabled) {
      await ready;
      if (lifecycle.signal.aborted) return;
      await store.set(AUTO_KEY, Boolean(enabled));
      auto = Boolean(enabled);
      emit({ auto });
      wake();
      if (!auto) win.clearTimeout(timer);
    },
    getInstallLink(id) {
      if (view.channel !== "github" || lifecycle.signal.aborted || !view.checkedAt || view.checkedAt > now() || now() - view.checkedAt >= DAY) return null;
      return view.links.find((link) => link.id === id)?.url ?? null;
    },
    destroy() {
      lifecycle.abort();
      win.clearTimeout(timer);
      document.removeEventListener("visibilitychange", wake);
      win.removeEventListener("online", wake);
      listeners.clear();
      store.close?.();
    },
  };
}
