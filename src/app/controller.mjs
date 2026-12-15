import { fetchArchive } from "../archive.mjs";
import { sourceKey } from "../core.mjs";
import { fetchOfficial, selectOfficialCache } from "../official.mjs";
import officialCache from "../official-cache.json" with { type: "json" };
import { diagnostics, discoverURL, trustedConfig } from "../platform.mjs";
import { createScanSchedule, DEFAULT_SETTINGS } from "../scan-schedule.mjs";
import { Store } from "../storage.mjs";
import { optional, database } from "../browser-access.mjs";
import { configFetcher, fetchAnnouncementText } from "../transport.mjs";
import { runCompute, workerState } from "../worker-client.mjs";

export function createApp({
  win,
  page = win,
  gm,
  store = new Store(database(win)),
}) {
  const lifecycle = new AbortController();
  const signal = lifecycle.signal;
  const subscribers = new Set();
  const transport = {
    fetcher: optional(() => win.fetch?.bind(win)),
    gm,
    origin: optional(() => win.location.origin) ?? new URL(win.document.URL).origin,
  };
  let view = {
    settings: { ...DEFAULT_SETTINGS },
    busy: false,
    record: null,
    report: null,
    source: "",
    status: "正在准备…",
    error: false,
  };
  let official = officialCache;
  let temporary = false;
  let officialWarning = "";
  const scheduler = createScanSchedule(win, (trigger) =>
    scan({ trigger }).catch(() => {}),
  );

  function update(fields) {
    if (signal.aborted) return;
    if (temporary && fields.status && !fields.error)
      fields.status = "网站存储受限，刷新后检测结果会丢失。 " + fields.status;
    view = { ...view, ...fields };
    for (const listener of subscribers) listener(view);
  }

  const ready = (async () => {
    const [settings, cachedOfficial] = await Promise.all([
      store.get("settings"),
      store.get("official"),
    ]).catch(error => {
      if (!["SecurityError", "NotAllowedError", "InvalidStateError"].includes(error.name))
        throw error;
      temporary = true;
      return [];
    });
    if (signal.aborted) return;
    official = selectOfficialCache(officialCache, cachedOfficial);
    update({
      settings: { ...DEFAULT_SETTINGS, ...settings },
      status: temporary ? "点「立即检测」查看最新活动。" : "点「立即检测」拉取最新活动，也可以直接打开面板看上次的记录。",
    });
    scheduler.start(view.settings);
  })();
  ready.catch((error) =>
    update({ status: "初始化失败：" + error.message, error: true }),
  );

  function source() {
    const url = view.settings.url
      ? trustedConfig(view.settings.url)
      : discoverURL(page);
    if (!url) throw new Error("请填写官方公开的数据地址（Config.sgs）");
    return { url, key: sourceKey(url) };
  }

  async function run(work) {
    if (view.busy || signal.aborted) return;
    update({ busy: true, error: false });
    try {
      await ready;
      if (!signal.aborted) return await work();
    } catch (error) {
      update({ status: error.message, error: true });
      throw error;
    } finally {
      update({ busy: false });
    }
  }

  function compute(type, data, progress) {
    return runCompute(type, data, progress, { signal });
  }

  async function underSourceLock(key, task, { wait = false } = {}) {
    const locks = optional(() => win.navigator.locks);
    if (!locks?.request) return task();
    const options = wait ? { signal } : { ifAvailable: true };
    let entered = false;
    try {
      return await locks.request("yjcm-stargazer:" + key, options, (lock) => {
        entered = true;
        if (signal.aborted) return;
        if (lock) return task();
        update({ status: "另一个游戏窗口正在检测，这里先跳过。" });
      });
    } catch (error) {
      if (!entered && !signal.aborted && ["SecurityError", "NotAllowedError"].includes(error.name))
        return task();
      throw error;
    }
  }

  async function refreshOfficial() {
    try {
      const result = await fetchOfficial(
        (html) => new win.DOMParser().parseFromString(html, "text/html"),
        (url) => fetchAnnouncementText(url, { ...transport, signal }),
        Date.now(), official,
      );
      if (signal.aborted) return;
      official = result;
      officialWarning = result.partial ? "部分公告未能更新。" : "";
      if (!temporary) await store.set("official", result).catch(() => {
        officialWarning += "公告未能保存。";
      });
    } catch (error) {
      officialWarning = "官网更新失败，仅使用仍有效的公告和游戏配置。" + error.message;
    }
  }

  async function applyResult(key, old, result) {
    const record = temporary ? null : await store.commitPrepared(key, result.prepared, old, {
      signal,
    });
    update({ source: key, record, report: result.report });
    return result.report;
  }

  function scan({ trigger = "manual" } = {}) {
    if (trigger === "manual") scheduler.cancelStartup();
    return run(async () => {
      const { url, key } = source();
      return underSourceLock(key, async () => {
        update({ status: "正在获取最新游戏活动…" });
        const old = temporary ? null : await store.read(key);
        const bytes = await fetchArchive(url, {
          fetcher: configFetcher(transport),
          signal,
        });
        update({ status: "正在更新官网公告并核对活动…" });
        await refreshOfficial();
        update({ status: "正在整理活动与武将数据…" });
        const result = await compute(
          "scan",
          {
            bytes,
            key,
            old: workerState(old),
            official,
            officialWarning,
          },
          (progress) =>
            update({
              status:
                progress.message ||
                "后台解析 " +
                  progress.done +
                  "/" +
                  progress.total +
                  " · " +
                  progress.file,
            }),
        );
        const report = await applyResult(key, old, result);
        const { added, modified, removed } = report.counts;
        update({
          status: temporary ? "检测完成，本次结果仅供查看" : report.baseline
            ? "检测完成，已记录当前活动"
            : "检测完成 · 新增 " +
              added +
              " / 修改 " +
              modified +
              " / 删除 " +
              removed,
        });
        return report;
      });
    });
  }

  function loadCached() {
    return run(async () => {
      const { key } = source();
      const day = t => Math.floor((t + 28800000) / 86400000);
      if (view.source === key && view.report &&
          (temporary || day(Date.parse(view.report.generatedAt)) === day(Date.now())))
        return view.report;
      const record = temporary ? null : await store.read(key);
      const report = record?.report
        ? await compute("restore", { old: workerState(record), official })
        : null;
      update({
        source: key,
        record,
        report,
        status: temporary ? "点「立即检测」查看当前活动。" : report
          ? "已载入缓存"
          : "本地还没有记录，点右上角「立即检测」就能读取当前活动。",
      });
      return report;
    });
  }

  function importSnapshot(bytes, confirm) {
    return run(async () => {
      if (temporary) throw new Error("请允许游戏网站保存数据后再导入记录");
      const { key } = source();
      const info = await compute("inspect", { bytes, key });
      if (!(await confirm(info)) || signal.aborted) return;
      return underSourceLock(
        key,
        async () => {
          const old = await store.read(key);
          const result = await compute("import", {
            bytes,
            key,
            old: workerState(old),
            official,
            officialWarning,
          });
          const report = await applyResult(key, old, result);
          update({ status: "旧记录已导入，再点一次「立即检测」就能看出有哪些变化。" });
          return report;
        },
        { wait: true },
      );
    });
  }

  return {
    ready,
    getState: () => view,
    subscribe(listener) {
      subscribers.add(listener);
      listener(view);
      return () => subscribers.delete(listener);
    },
    scan,
    loadCached,
    importSnapshot,
    async loadDrawCatalog({ fresh = false } = {}) {
      await ready;
      const { url, key } = source();
      if (!fresh && !temporary) {
        const record =
          view.source === key && view.record
            ? view.record
            : await store.read(key);
        if (record?.snapshot)
          return compute("draw-catalog", {
            bytes: record.snapshot,
            packed: true,
          });
      }
      const bytes = await fetchArchive(url, {
        fetcher: configFetcher(transport),
        signal,
      });
      return compute("draw-catalog", { bytes, key });
    },
    loadChanges: () =>
      view.record?.lastChanges &&
      compute("unpack", { bytes: view.record.lastChanges }),
    diagnostics: () => diagnostics(page),
    preferences: {
      get: (key) => store.get(key),
      set: (key, value) => store.set(key, value),
    },
    async saveSettings({ url, minutes, auto, scanOnOpen }) {
      return run(async () => {
        if (url && !trustedConfig(url))
          throw new Error("请填写官方公开的数据地址（Config.sgs）");
        if (!Number.isFinite(minutes) || minutes < 5 || minutes > 1440)
          throw new Error("检测间隔须为 5–1440 分钟");
        const settings = { url, minutes, auto, scanOnOpen };
        const changed = view.settings.url !== url;
        await store.set("settings", settings);
        update({
          settings,
          ...(changed ? { source: "", record: null, report: null } : {}),
          status: "设置已保存；下次检测使用新设置。",
        });
        if (!signal.aborted) scheduler.update(settings);
        return settings;
      });
    },
    destroy() {
      scheduler.dispose();
      lifecycle.abort();
      subscribers.clear();
      store.close();
    },
  };
}
