import { database } from "../browser-access.mjs";
import { RankStore } from "./store.mjs";
import {
  LOGIN_TOPIC,
  RANK_TOPIC,
  RANK_TOPICS,
  projectLoginRole,
  projectRankScore,
} from "./protocol.mjs";
import {
  officialRankPeriods,
  periodFor,
  summarizeRankHistory,
  shareRankSummary,
} from "./periods.mjs";

function hex(bytes) {
  return Array.from(bytes, (n) => n.toString(16).padStart(2, "0")).join("");
}
function uuid(crypto) {
  return hex(crypto.getRandomValues(new Uint8Array(16)));
}

export function createRankLedger({
  win,
  events,
  app,
  store = new RankStore(database(win)),
  now = Date.now,
  crypto = win.crypto,
  newId = () => uuid(crypto),
}) {
  let closing = false,
    queue = Promise.resolve(),
    captureProfile = null,
    selected = null,
    manualSelection = false;
  let session = newId(),
    identityReady = false,
    disconnected = false,
    accountEpoch = 0,
    processingEpoch = 0;
  let periods = [],
    refreshJob,
    lastRefresh = -Infinity,
    channel,
    unsubscribeApp;
  let state = {
    captureStatus: "waiting",
    revision: 0,
    activeProfileId: null,
    selectedProfileId: null,
    identityStatus: "waiting",
    accountEpoch: 0,
    switching: false,
    storageError: null,
    profiles: [],
    latest: null,
    current: null,
    periods: [],
    unassigned: null,
  };
  const subscribers = new Set();
  const update = (fields) => {
    if (closing) return;
    state = { ...state, ...fields };
    for (const fn of subscribers) {
      try {
        fn(state);
      } catch {}
    }
  };
  const schedule = (fn, writing = false) => {
    if (closing) return Promise.reject(new Error("帅点账本已关闭"));
    // Jobs for previous logins still persist their own samples, but cannot publish stale views.
    const epoch = accountEpoch;
    const job = queue.then(() => {
      processingEpoch = epoch;
      return fn();
    });
    queue = job.catch(() => {
      if (epoch === accountEpoch && (writing || state.switching))
        update({ storageError: "帅点记录未能保存，请检查网站存储权限。" });
    });
    return job;
  };
  const publicProfile = ({ id, name, pending }) => ({ id, name, pending });
  async function reload() {
    const profiles = await store.listProfiles();
    if (captureProfile && !profiles.some((p) => p.id === captureProfile.id)) {
      captureProfile = null;
      identityReady = false;
      update({ identityStatus: "waiting" });
    }
    if (selected && !profiles.some((p) => p.id === selected))
      selected = captureProfile?.id ?? null;
    const rows = selected ? await store.samples(selected) : [];
    const history = summarizeRankHistory(rows, periods);
    const others = profiles.filter(p => p.id !== selected && !p.pending);
    const scores = others.length ? await store.latestScores(others.map(p => p.id)) : new Map();
    if (processingEpoch !== accountEpoch) return;
    const current = periodFor(now(), periods);
    update({
      profiles: profiles.map(p => ({
        ...publicProfile(p),
        latestScore: (p.id === selected ? history.latest : scores.get(p.id))?.score ?? null,
      })),
      activeProfileId: captureProfile?.id ?? null,
      selectedProfileId: selected,
      ...history,
      current: history.periods.find((p) => p.key === current?.key) ?? null,
      switching: false,
      revision: state.revision + 1,
    });
  }
  function changed() {
    try {
      channel?.postMessage("changed");
    } catch {}
  }
  async function adopt(profile) {
    captureProfile = profile;
    if (profile && (!manualSelection || !selected)) selected = profile.id;
    if (processingEpoch !== accountEpoch) return;
    update({
      identityStatus: profile
        ? profile.pending
          ? "pending"
          : identityReady
            ? "identified"
            : "manual"
        : disconnected
          ? "disconnected"
          : "waiting",
    });
  }
  async function profileFromRole(role) {
    if (role === null) return null;
    try {
      const salt = await store.salt(() => uuid(crypto));
      const input = new TextEncoder().encode(
        "yjcm-rank-role:" + salt + ":" + role,
      );
      const identity = hex(
        new Uint8Array(await crypto.subtle.digest("SHA-256", input)),
      );
      return await store.findOrCreateProfile({ id: newId(), identity });
    } catch {
      return null;
    }
  }
  async function ingestPeriods(articles) {
    const next = officialRankPeriods(articles);
    if (!next.length) return;
    // Old confirmed windows survive when the regular announcement cache expires.
    await store.savePeriods(next);
    periods = await store.periods();
  }
  function refreshPeriods() {
    if (closing || refreshJob || !app?.getRankPeriods) return;
    if (periodFor(now(), periods) || now() - lastRefresh < 30 * 60000) return;
    lastRefresh = now();
    refreshJob = Promise.resolve()
      .then(() => app.getRankPeriods({ refresh: true }))
      .then((articles) => {
        if (!closing)
          return schedule(async () => {
            await ingestPeriods(articles);
            await reload();
          }, true);
      })
      .catch(() => {})
      .finally(() => {
        refreshJob = null;
      });
  }
  const ready = schedule(async () => {
    periods = await store.periods();
    await reload();
  }, true);
  ready.catch(() => {});
  if (app?.getRankPeriods)
    Promise.resolve()
      .then(() => app.getRankPeriods())
      .then((articles) => {
        if (!closing)
          return schedule(async () => {
            await ingestPeriods(articles);
            await reload();
          }, true);
      })
      .catch(() => {});
  try {
    if (win.BroadcastChannel) {
      channel = new win.BroadcastChannel("yjcm-stargazer:rank-ledger");
      channel.onmessage = (event) => {
        if (event.data === "changed" && !closing)
          schedule(async () => {
            periods = await store.periods();
            await reload();
          }).catch(() => {});
      };
    }
    unsubscribeApp = app?.subscribeOfficial?.((articles) => {
      if (!closing)
        schedule(async () => {
          await ingestPeriods(articles);
          await reload();
        }, true).catch(() => {});
    });
  } catch {}

  const seen = new WeakSet();
  function receive(topic, event) {
    if (closing || (event && typeof event === "object" && seen.has(event)))
      return;
    if (event && typeof event === "object") seen.add(event);
    if (topic === LOGIN_TOPIC) {
      if (event?.Protocol?.errCode !== 0) return;
      let role = null;
      try {
        role = projectLoginRole(event);
      } catch {}
      accountEpoch++;
      update({
        accountEpoch,
        switching: true,
        selectedProfileId: null,
        profiles: [], latest: null, current: null, periods: [], unassigned: null,
        identityStatus: "waiting",
        activeProfileId: null,
      });
      schedule(async () => {
        session = newId();
        identityReady = false;
        disconnected = false;
        manualSelection = false;
        selected = null;
        captureProfile = null;
        const profile = await profileFromRole(role);
        identityReady = !!profile;
        await adopt(profile);
        await reload();
      }, true).catch(() => {});
      return;
    }
    if (topic !== RANK_TOPIC) {
      if (topic === "cmsg.CRespLogout" && event?.Protocol?.errCode !== 0)
        return;
      accountEpoch++;
      update({
        accountEpoch,
        switching: true,
        selectedProfileId: null,
        profiles: [], latest: null, current: null, periods: [], unassigned: null,
        identityStatus: "disconnected",
        activeProfileId: null,
      });
      schedule(async () => {
        disconnected = true;
        session = newId();
        identityReady = false;
        captureProfile = null;
        await adopt(null);
        await reload();
      }).catch(() => {});
      return;
    }
    const rank = projectRankScore(topic, event);
    if (!rank) return;
    const at = now();
    schedule(async () => {
      if (!captureProfile) {
        disconnected = false;
        captureProfile = await store.findOrCreateProfile({
          id: newId(),
          pending: true,
        });
        await adopt(captureProfile);
      }
      if (
        !(await store.append({
          ...rank,
          at,
          profileId: captureProfile.id,
          sessionId: session,
        }))
      )
        throw new Error("帅点档案不存在");
      await reload();
      update({ storageError: null });
      changed();
      refreshPeriods();
    }, true).catch(() => {});
  }
  const stop = events.subscribe(RANK_TOPICS, receive, (captureStatus) =>
    update({ captureStatus }),
  );

  const read = (fn) => schedule(fn);
  return {
    ready,
    getState: () => state,
    subscribe(fn) {
      if (closing) return () => {};
      subscribers.add(fn);
      fn(state);
      return () => subscribers.delete(fn);
    },
    refresh() {
      const job = Promise.resolve().then(async () => {
        const articles = app?.getRankPeriods
          ? await app.getRankPeriods().catch(() => [])
          : [];
        return read(async () => {
          periods = await store.periods();
          await ingestPeriods(articles);
          await reload();
          return state;
        });
      });
      job.then(refreshPeriods, () => {});
      return job;
    },
    // Changing the history view does not silently redirect automatic recording.
    selectProfile(id) {
      return read(async () => {
        if (!(await store.listProfiles()).some((p) => p.id === id))
          return false;
        selected = id;
        manualSelection = true;
        await reload();
        return true;
      });
    },
    createProfile(name = "") {
      return schedule(async () => {
        const profile = await store.findOrCreateProfile({
          id: newId(),
          name: String(name).trim().slice(0, 32),
        });
        await reload();
        changed();
        return publicProfile(profile);
      }, true);
    },
    renameProfile(id, name) {
      return schedule(async () => {
        const label = String(name).trim().slice(0, 32);
        if (!label || !(await store.rename(id, label))) return false;
        await reload();
        changed();
        return true;
      }, true);
    },
    // Explicitly confirm the account of the current unidentified session.
    confirmProfile(id) {
      return schedule(async () => {
        if (identityReady || (disconnected && !captureProfile?.pending))
          return false;
        const profile = (await store.listProfiles()).find(
          (p) => p.id === id && !p.pending,
        );
        if (!profile) return false;
        if (
          captureProfile?.pending &&
          !(await store.assign(captureProfile.id, id))
        )
          return false;
        manualSelection = false;
        disconnected = false;
        await adopt(profile);
        await reload();
        changed();
        return true;
      }, true);
    },
    assignPending(from, to) {
      return schedule(async () => {
        if (!(await store.assign(from, to))) return false;
        if (captureProfile?.id === from) {
          const profile = (await store.listProfiles()).find((p) => p.id === to);
          manualSelection = false;
          disconnected = false;
          await adopt(profile);
        }
        await reload();
        changed();
        return true;
      }, true);
    },
    listSamples(key = null, id = selected) {
      return read(async () => {
        if (!id) return [];
        const samples = await store.samples(id);
        const rows = samples
          .sort((a, b) => a.at - b.at || a.id - b.id)
          .flatMap((row) => {
            const first = {
              at: row.at,
              score: row.score,
              breakdown: row.breakdown,
            };
            return row.lastAt > row.at
              ? [first, { ...first, at: row.lastAt }]
              : [first];
          });
        return rows.filter(
          (row) =>
            key === "all" || (periodFor(row.at, periods)?.key ?? null) === key,
        );
      });
    },
    // Sharing uses the actual current recording profile by default. Never use
    // a selected historical account (or an unconfirmed session) implicitly.
    listSharePeriods() {
      const epoch = accountEpoch;
      return read(async () => {
        if (!captureProfile || captureProfile.pending || disconnected)
          return [];
        periods = await store.periods();
        const history = summarizeRankHistory(
          await store.samples(captureProfile.id),
          periods,
        );
        if (epoch !== accountEpoch) return [];
        return history.periods
          .filter((row) => row.observed)
          .map(({ key, start, end, title }) => ({
            key,
            start,
            end,
            title,
            kind: "period",
          }));
      });
    },
    readPeriodSummary(key) {
      const epoch = accountEpoch;
      return read(async () => {
        if (!captureProfile || captureProfile.pending || disconnected)
          return null;
        periods = await store.periods();
        if (!periods.some((p) => p.key === key)) return null;
        const history = summarizeRankHistory(
          await store.samples(captureProfile.id),
          periods,
        );
        return epoch === accountEpoch
          ? shareRankSummary(history.periods.find((p) => p.key === key))
          : null;
      });
    },
    exportRecords(format = "json", id = selected) {
      return read(async () => {
        const data = id ? await store.samples(id) : [];
        periods = await store.periods();
        const rows = data
          .sort((a, b) => a.at - b.at || a.id - b.id)
          .flatMap((row) => {
            const observation = (at) => ({
              at: new Date(at).toISOString(),
              period: periodFor(at, periods)?.key ?? null,
              score: row.score,
              breakdown: row.breakdown,
            });
            return row.lastAt > row.at
              ? [observation(row.at), observation(row.lastAt)]
              : [observation(row.at)];
          });
        if (format === "json")
          return JSON.stringify({ schema: 1, records: rows }, null, 2);
        if (format !== "csv") throw new TypeError("无效的导出格式");
        return [
          "观测时间(UTC),活动期,帅点," +
            Array.from({ length: 10 }, (_, i) => "分类" + (i + 1)).join(","),
          ...rows.map((row) =>
            [
              row.at,
              row.period ?? "",
              row.score,
              ...Array.from(
                { length: 10 },
                (_, i) => row.breakdown[i + 1] ?? "",
              ),
            ].join(","),
          ),
        ].join("\r\n");
      });
    },
    clear(id = selected) {
      return schedule(async () => {
        if (!id) return false;
        await store.clear(id);
        await reload();
        changed();
        return true;
      }, true);
    },
    destroy() {
      closing = true;
      stop();
      unsubscribeApp?.();
      channel?.close();
      subscribers.clear();
      queue.finally(() => store.close());
    },
  };
}
