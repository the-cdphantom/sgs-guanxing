import { fetchArchive } from "../archive.mjs";
import { fetchOfficial, selectOfficialCache } from "../official.mjs";
import officialCache from "../official-cache.json" with { type: "json" };
import { configCandidates, diagnostics, trustedConfig } from "../platform.mjs";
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
  const officialSubscribers = new Set();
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
  let officialJob, rankPeriods = [];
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
    rankPeriods = official.rankPeriods || [];
    update({
      settings: { ...DEFAULT_SETTINGS, ...settings },
      status: temporary ? "点「立即检测」查看最新活动。" : "点「立即检测」拉取最新活动，也可以直接打开面板看上次的记录。",
    });
    scheduler.start(view.settings);
  })();
  ready.catch((error) =>
    update({ status: "初始化失败：" + error.message, error: true }),
  );

  function candidates() {
    return configCandidates(page, view.settings.url);
  }

  // Only use the stored hint for local snapshots, never for network requests.
  async function cachedSource(sources = candidates()) {
    if (view.settings.url) return sources[0];
    const last = temporary ? null : await store.get("lastConfig");
    const key = temporary ? view.source :
      last?.primary === sources[0].key ? last.key : null;
    return sources.find(source => source.key === key) ?? sources[0];
  }

  async function downloadConfig(url, automatic) {
    let bytes;
    try {
      bytes = await fetchArchive(url, {
        fetcher: configFetcher(transport),
        signal,
        timeout: automatic ? 25000 : 60000,
      });
    } catch (error) {
      if (signal.aborted) throw new Error("配置读取已取消");
      const code = String(error?.message).match(/HTTP \d{3}\b/)?.[0];
      return { invalidConfig: code || "下载失败或连接超时" };
    }
    if (bytes[0] !== 0x50 || bytes[1] !== 0x4b)
      return { invalidConfig: "未收到有效的游戏配置包" };
    return { bytes };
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

  function publishOfficial() {
    for (const listener of officialSubscribers) {
      try { listener([...rankPeriods, ...official.articles]); } catch {}
    }
  }
  function refreshOfficial() {
    return (officialJob ??= fetchOfficialOnce().finally(() => { officialJob = null; }));
  }
  async function fetchOfficialOnce() {
    try {
      const result = await fetchOfficial(
        (html) => new win.DOMParser().parseFromString(html, "text/html"),
        (url) => fetchAnnouncementText(url, { ...transport, signal }),
        Date.now(), official, rows => {
          if (signal.aborted) return;
          rankPeriods = rows;
          publishOfficial();
        },
      );
      if (signal.aborted) return;
      official = result;
      publishOfficial();
      officialWarning = result.partial ? "部分公告未能更新。" : "";
      if (!temporary) await store.set("official", result).catch(() => {
        officialWarning += "公告未能保存。";
      });
    } catch {
      officialWarning = "官网更新失败，仅使用仍有效的公告和游戏配置。";
    }
  }

  async function applyResult(key, old, result, primary) {
    const record = temporary ? null : await store.commitPrepared(key, result.prepared, old, {
      signal, primary,
    });
    update({ source: key, record, report: result.report });
    return result.report;
  }

  function scan({ trigger = "manual" } = {}) {
    if (trigger === "manual") scheduler.cancelStartup();
    return run(async () => {
      const sources = candidates();
      const primary = view.settings.url ? undefined : sources[0].key;
      let news, reason, quiet;
      for (const source of sources) {
        if (signal.aborted) return;
        const outcome = await underSourceLock(source.key, () => attempt(source));
        if (outcome?.quiet) {
          quiet ??= outcome.quiet;
          continue;
        }
        if (!outcome?.invalidConfig) return outcome;
        reason = outcome.invalidConfig;
      }
      // A valid schedule may genuinely have a gap. Only save it if no
      // candidate has live data, rechecking its revision inside the lock.
      if (quiet) return underSourceLock(quiet.key, () => finish(quiet));
      const hint = primary ? "请检查网络或脚本的网站访问权限后重试。" :
        "请检查指定地址，或清空地址后保存以启用自动保底。";
      throw new Error((primary ? "自动检测和官网保底均未成功" : "指定配置未能读取") +
        "（" + reason + "）。" + hint + (view.report ? "当前仍显示上次结果。" : ""));

      async function attempt({ url, key, fallback }) {
        update({ status: fallback ? "正在尝试官网保底配置…" : "正在获取最新游戏活动…" });
        const { bytes, invalidConfig } = await downloadConfig(url, !!primary);
        if (invalidConfig) return { invalidConfig };
        if (!news) {
          update({ status: "正在更新官网公告并核对活动…" });
          news = refreshOfficial();
        }
        const old = temporary ? null : await store.read(key);
        await news;
        if (signal.aborted) return;
        update({ status: "正在整理活动与武将数据…" });
        const result = await compute(
          "scan",
          {
            bytes,
            key,
            checkConfig: true,
            configFallback: fallback,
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
        if (result.invalidConfig) return result;
        const empty = ![result.report.ongoing, result.report.upcoming].some(rows =>
          rows.some(row => row.evidenceType !== "announcement"));
        const parsed = { key, old, result, fallback, empty };
        if (primary && empty) return { quiet: parsed };
        return finish(parsed);
      }

      async function finish({ key, old, result, fallback, empty }) {
        const report = await applyResult(key, old, result, primary);
        const { added, modified, removed } = report.counts;
        const message = empty ? "配置中暂未查到本期或下期活动，仍可查看武将资料"
          : temporary ? "本次结果仅供查看" : report.baseline ? "已记录当前活动"
          : `新增 ${added} / 修改 ${modified} / 删除 ${removed}`;
        update({ status: "检测完成 · " + (fallback ? "已使用官网保底配置 · " : "") +
          message + (fallback ? " · " + key : "") });
        return report;
      }
    });
  }

  function loadCached() {
    return run(async () => {
      const { key, fallback } = await cachedSource();
      const day = t => Math.floor((t + 28800000) / 86400000);
      if (view.source === key && view.report && !!view.report.configFallback === fallback &&
          (temporary || day(Date.parse(view.report.generatedAt)) === day(Date.now())))
        return view.report;
      const record = temporary ? null : await store.read(key);
      const report = record?.report
        ? await compute("restore", { old: workerState(record), official })
        : null;
      if (report) report.configFallback = fallback;
      update({
        source: key,
        record,
        report,
        status: report && fallback ? "上次检测使用官网保底配置 " + key
          : temporary ? "点「立即检测」查看当前活动。" : report
          ? "已载入缓存"
          : "本地还没有记录，点右上角「立即检测」就能读取当前活动。",
      });
      return report;
    });
  }

  function importSnapshot(bytes, confirm) {
    return run(async () => {
      if (temporary) throw new Error("请允许游戏网站保存数据后再导入记录");
      const { key, fallback } = await cachedSource();
      const info = await compute("inspect", { bytes, key });
      if (!(await confirm(info)) || signal.aborted) return;
      return underSourceLock(
        key,
        async () => {
          const old = await store.read(key);
          const result = await compute("import", {
            bytes,
            key,
            configFallback: fallback,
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
    async getRankPeriods({ refresh = false } = {}) {
      await ready.catch(() => {});
      if (refresh && !signal.aborted) await refreshOfficial();
      return [...rankPeriods, ...official.articles];
    },
    subscribeOfficial(listener) {
      officialSubscribers.add(listener);
      return () => officialSubscribers.delete(listener);
    },
    async loadDrawCatalog({ fresh = false } = {}) {
      await ready;
      const sources = candidates();
      const automatic = !view.settings.url;
      if (!fresh && !temporary) {
        const { key } = await cachedSource(sources);
        const record =
          view.source === key && view.record
            ? view.record
            : await store.read(key);
        if (record?.snapshot) {
          const catalog = await compute("draw-catalog", {
            bytes: record.snapshot,
            packed: true,
            checkConfig: true,
          });
          if (!catalog.invalidConfig) return catalog;
        }
      }
      // Drawing never commits an activity snapshot or changes its source hint.
      let reason;
      for (const { url, key } of sources) {
        if (signal.aborted) throw new Error("配置读取已取消");
        const { bytes, invalidConfig } = await downloadConfig(url, automatic);
        if (invalidConfig) {
          reason = invalidConfig;
          continue;
        }
        const catalog = await compute("draw-catalog", { bytes, key, checkConfig: true });
        if (!catalog.invalidConfig) return catalog;
        reason = catalog.invalidConfig;
      }
      throw new Error("抽卡目录未能读取（" + reason + "）");
    },
    loadChanges: () =>
      view.record?.lastChanges &&
      compute("unpack", { bytes: view.record.lastChanges }),
    diagnostics: () => ({
      ...diagnostics(page),
      lastReportSource: view.source || null,
      configFallback: !!view.report?.configFallback,
    }),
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
      officialSubscribers.clear();
      store.close();
    },
  };
}
