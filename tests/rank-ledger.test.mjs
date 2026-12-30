import test from "node:test";
import assert from "node:assert/strict";
import { IDBFactory } from "fake-indexeddb";
import { createGameEvents } from "../src/game-events.mjs";
import { observeGameDraws } from "../src/draw-ledger/protocol.mjs";
import { buildPeriodDrawSummary } from "../src/draw-ledger/luck-rating.mjs";
import { createRankLedger } from "../src/rank-ledger/service.mjs";
import {
  LOGIN_TOPIC,
  RANK_TOPIC,
  projectRankScore,
  projectLoginRole,
} from "../src/rank-ledger/protocol.mjs";
import { RankStore } from "../src/rank-ledger/store.mjs";
import {
  officialRankPeriods,
  shareRankSummary,
  summarizeRankHistory,
} from "../src/rank-ledger/periods.mjs";

const at = Date.parse("2026-12-19T00:00:00+08:00");
const end = Date.parse("2026-12-26T23:59:59+08:00");
const articles = [
  {
    start: at - 4 * 86400000,
    end: at - 1000,
    url: "https://x.sanguosha.com/news/20261211_6343_3410.html",
    title: "暖冬",
  },
  {
    start: at,
    end,
    url: "https://x.sanguosha.com/news/20261218_8832_5814.html",
    title: "冬至",
  },
];
const periods = officialRankPeriods(articles);
const key = periods[1].key;
const protocol = (data) => ({ Protocol: { errCode: 0, ProtoData: data } });
const rank = (score, breakdown = {}) =>
  protocol({
    officialRankData: {
      score,
      officialRankScore: breakdown,
      nickname: "private",
    },
  });
const login = (id) => ({
  Protocol: {
    errCode: 0,
    UserInfo: {
      ClientId: id,
      get SessionId() {
        throw new Error("private read");
      },
      get Nickname() {
        throw new Error("private read");
      },
    },
    ProtoData: {
      userID: id,
      get token() {
        throw new Error("private read");
      },
    },
  },
});

function runtime(indexedDB = new IDBFactory(), clock = () => at) {
  class EventDispatcher {
    listeners = new Map();
    on(topic, caller, fn) {
      this.listeners.set(topic, [
        ...(this.listeners.get(topic) || []),
        [caller, fn],
      ]);
    }
    off(topic, caller, fn) {
      this.listeners.set(
        topic,
        (this.listeners.get(topic) || []).filter(
          (e) => e[0] !== caller || e[1] !== fn,
        ),
      );
    }
    event(topic, args) {
      const list = this.listeners.get(topic) || [];
      for (const [caller, fn] of list)
        fn.apply(caller, Array.isArray(args) ? args : [args]);
      return !!list.length;
    }
  }
  class WBMgr extends EventDispatcher {
    AddEventListener() {}
    RemoveEventListener() {}
  }
  const wb = new WBMgr();
  const win = {
    indexedDB,
    crypto: globalThis.crypto,
    setInterval,
    clearInterval,
  };
  const page = { Laya: { EventDispatcher } };
  const events = createGameEvents(win, page);
  const store = new RankStore(indexedDB);
  const ledger = createRankLedger({
    win,
    events,
    store,
    now: clock,
    app: { getRankPeriods: async () => articles },
  });
  const emit = (topic, event, replay = false) =>
    wb.event(topic, [event, replay]);
  return {
    events,
    ledger,
    store,
    emit,
    wb,
    EventDispatcher,
    win,
    page,
    stop() {
      ledger.destroy();
      events.destroy();
    },
  };
}
const sample = (id, time, score, breakdown = {}, sessionId = "a") => ({
  id,
  at: time,
  lastAt: time,
  score,
  breakdown,
  sessionId,
});

test("官阶投影只读取本人分值白名单及已验证登录角色编号", () => {
  assert.deepEqual(
    projectRankScore(
      RANK_TOPIC,
      rank(0, { 1: 0, 2: 12, 3: -1, 4: 1.5, 10: 60, 11: 777 }),
    ),
    { score: 0, breakdown: { 1: 0, 2: 12, 10: 60 } },
  );
  for (const score of [
    undefined,
    null,
    "0",
    -1,
    Infinity,
    2.5,
    Number.MAX_SAFE_INTEGER + 1,
  ])
    assert.equal(projectRankScore(RANK_TOPIC, rank(score)), null);
  assert.equal(
    projectRankScore(
      RANK_TOPIC,
      protocol({ officialRankData: Object.create({ score: 0 }) }),
    ),
    null,
  );
  const e = rank(1);
  e.Protocol.errCode = 1;
  assert.equal(projectRankScore(RANK_TOPIC, e), null);
  assert.equal(projectRankScore("other", rank(1)), null);
  assert.equal(projectLoginRole(login(123456789)), 123456789);
  const mismatch = login(1);
  mismatch.Protocol.ProtoData.userID = 2;
  assert.equal(projectLoginRole(mismatch), null);
});

test("同一个临时 WBMgr 钩子服务抽卡与帅点，首个登录保留原生事件行为", async (t) => {
  const r = runtime();
  t.after(() => r.stop());
  const original = Object.getOwnPropertyDescriptor(
    r.EventDispatcher.prototype,
    "event",
  );
  const draws = [];
  const stopDraw = observeGameDraws(r.win, r.page, {
    events: r.events,
    draw: (d) => draws.push(d),
    status() {},
  });
  t.after(stopDraw);
  r.events.start();
  let originalCalled = false;
  r.wb.on(LOGIN_TOPIC, null, () => {
    originalCalled = true;
  });
  assert.equal(r.emit(LOGIN_TOPIC, login(123456789)), true);
  assert.equal(originalCalled, true);
  assert.deepEqual(
    Object.getOwnPropertyDescriptor(r.EventDispatcher.prototype, "event"),
    original,
  );
  r.emit(RANK_TOPIC, rank(500), true);
  r.emit(RANK_TOPIC, rank(600));
  r.emit(
    "cmsg.CRespGeneralTicketOpen",
    protocol({ items: [{ itemID: 1, num: 1 }] }),
  );
  assert.equal(draws.length, 1);
  await r.ledger.refresh();
  assert.equal(r.ledger.getState().latest.score, 600);
  stopDraw();
  r.emit(RANK_TOPIC, rank(610));
  await r.ledger.refresh();
  assert.equal(r.ledger.getState().latest.score, 610);
  const error = new Error("game dispatch");
  r.wb.on(RANK_TOPIC, null, () => {
    throw error;
  });
  assert.throws(
    () => r.emit(RANK_TOPIC, rank(620)),
    (e) => e === error,
  );
  await r.ledger.refresh();
  assert.equal(r.ledger.getState().latest.score, 620);
});

test("多角色独立档案、匿名历史确认、导出与分享不会泄露角色标识", async (t) => {
  let time = at - 1000;
  const r = runtime(undefined, () => time);
  t.after(() => r.stop());
  r.events.start();
  // Late injection: no login identity yet. Never assign to an existing account by guessing.
  r.emit(RANK_TOPIC, rank(99));
  await r.ledger.refresh();
  const pending = r.ledger.getState().activeProfileId;
  assert.equal(r.ledger.getState().identityStatus, "pending");
  assert.equal(await r.ledger.readPeriodSummary(key), null);
  r.emit(LOGIN_TOPIC, login(123456789));
  r.emit(RANK_TOPIC, rank(100, { 1: 40 }));
  await r.ledger.refresh();
  const a = r.ledger.getState().activeProfileId;
  assert.notEqual(a, pending);
  time = at + 1000;
  r.emit(RANK_TOPIC, rank(105, { 1: 45 }));
  time += 2000;
  r.emit(RANK_TOPIC, rank(120, { 1: 60 }));
  await r.ledger.refresh();
  let report = await r.ledger.readPeriodSummary(key);
  assert.equal(report.net, 15);
  assert.equal((await r.ledger.listSharePeriods()).length, 2);
  assert.equal(report.crossPeriod.change, 5);
  const stale = r.ledger.readPeriodSummary(key);
  r.emit(LOGIN_TOPIC, login(987654321));
  r.emit(RANK_TOPIC, rank(900));
  assert.equal(await stale, null);
  await r.ledger.refresh();
  const b = r.ledger.getState().activeProfileId;
  assert.notEqual(a, b);
  const chips = r.ledger.getState().profiles;
  assert.equal(chips.find(p=>p.id===b).latestScore,900);
  assert.equal(chips.find(p=>p.id===a).latestScore,(await r.store.samples(a)).at(-1).score);
  assert.ok(chips.every(p=>!('identity' in p)));
  assert.equal(r.ledger.getState().latest.score, 900);
  assert.equal(await r.ledger.selectProfile(a), true);
  assert.equal(r.ledger.getState().latest.score, 120);
  assert.equal((await r.ledger.readPeriodSummary(key)).latestScore, 900);
  assert.equal(await r.ledger.assignPending(pending, a), true);
  assert.equal(await r.ledger.renameProfile(a, "我的档案"), true);
  const exported = await r.ledger.exportRecords("json", a);
  const csv = await r.ledger.exportRecords("csv", a);
  assert.equal(JSON.parse(exported).records.length, 4);
  for (const str of [
    exported,
    csv,
    JSON.stringify(r.ledger.getState()),
    JSON.stringify(report),
  ]) {
    for (const secret of [
      "123456789",
      "987654321",
      "identitySalt",
      "private",
      "sessionId",
    ])
      assert.ok(!str.includes(secret), secret);
  }
  assert.ok(!exported.includes("我的档案") && !csv.includes(a));
  const stored = await r.store.listProfiles();
  assert.equal(stored.find((p) => p.id === a).identity.length, 64);
  r.emit("cmsg.CRespLogout", protocol({}));
  await r.ledger.refresh();
  assert.equal(await r.ledger.readPeriodSummary(key), null);
  r.emit(LOGIN_TOPIC, login(123456789));
  time += 1000;
  r.emit(RANK_TOPIC, rank(110, { 1: 50 }));
  await r.ledger.refresh();
  assert.equal(r.ledger.getState().activeProfileId, a);
  assert.equal((await r.ledger.readPeriodSummary(key)).net, 5);
  assert.equal(await r.ledger.clear(a), true);
  assert.deepEqual(await r.ledger.listSamples("all", a), []);
  assert.equal((await r.ledger.listSamples("all", b)).length, 1);
});

test("跨标签原子建档与写入，跨日同分留作真实观测，重登角色复用", async (t) => {
  const db = new IDBFactory();
  let time = at;
  const a = runtime(db, () => time),
    b = runtime(db, () => time);
  t.after(() => {
    a.stop();
    b.stop();
  });
  a.events.start();
  b.events.start();
  a.emit(LOGIN_TOPIC, login(77));
  b.emit(LOGIN_TOPIC, login(77));
  a.emit(RANK_TOPIC, rank(100));
  b.emit(RANK_TOPIC, rank(100));
  await Promise.all([a.ledger.refresh(), b.ledger.refresh()]);
  const id = a.ledger.getState().activeProfileId;
  assert.equal(id, b.ledger.getState().activeProfileId);
  assert.equal((await a.store.listProfiles()).length, 1);
  assert.equal((await a.store.samples(id)).length, 1);
  time += 1000;
  a.emit(RANK_TOPIC, rank(100));
  await a.ledger.refresh();
  let summary = await a.ledger.readPeriodSummary(key);
  assert.equal(summary.net, 0);
  time += 86400000;
  a.emit(RANK_TOPIC, rank(100));
  await a.ledger.refresh();
  assert.equal((await a.store.samples(id)).length, 2);
  summary = await a.ledger.readPeriodSummary(key);
  assert.equal(summary.net, 0);
});

test("公告补齐、跨期离线差、负增长、单观测、结束秒、跨年及分享白名单", () => {
  const samples = [
    sample(1, at - 2000, 100, { 1: 50 }),
    sample(2, at + 200, 120, { 1: 65, 2: 5 }),
    sample(3, end + 999, 115, { 1: 60 }),
    sample(4, end + 1000, 117, { 1: 62 }),
  ];
  const unassigned = summarizeRankHistory(samples, []);
  assert.equal(unassigned.unassigned.net, 17);
  const history = summarizeRankHistory(samples, periods);
  const summary = history.periods.find((p) => p.key === key);
  assert.equal(summary.net, -5);
  assert.equal(summary.crossPeriod.change, 20);
  assert.deepEqual(summary.categories, [{ type: 1, change: -5 }]);
  assert.equal(summary.coverage, "覆盖期初期末");
  assert.equal(history.unassigned.net, null);
  const share = shareRankSummary({
    ...summary,
    profileId: "SECRET",
    identity: "SECRET",
    name: "SECRET",
  });
  assert.deepEqual(shareRankSummary(share), share);
  const draw = buildPeriodDrawSummary([], {
    rankSummary: share,
    periodLabel: "冬至",
  });
  assert.equal(draw.empty, false);
  assert.match(draw.textSummary, /净变化 -5/);
  assert.match(draw.textSummary, /跨期未定位：\+20/);
  assert.ok(!JSON.stringify(draw).includes("SECRET"));
  const yearStart = Date.parse("2026-12-31T00:00:00+08:00");
  const yearEnd = Date.parse("2027-01-02T23:59:59+08:00");
  const year = officialRankPeriods([
    {
      start: yearStart,
      end: yearEnd,
      url: "https://x.sanguosha.com/news/20261230_1_1.html",
    },
  ]);
  const single = summarizeRankHistory([sample(1, yearEnd, 0)], year).periods[0];
  assert.equal(single.firstScore, 0);
  assert.equal(single.net, null);
  assert.equal(single.coverage, "变化待观测");
});

test("公告晚到时重新归期，历史期缓存保留并接受公告更正", async (t) => {
  const db = new IDBFactory(),
    store = new RankStore(db);
  t.after(() => store.close());
  const fresh = officialRankPeriods(
    articles.map((row) => ({ ...row, fetchedAt: "2026-12-24T00:00:00Z" })),
  );
  await store.savePeriods(fresh);
  const correction = officialRankPeriods([
    { ...articles[1], end: end + 86400000, fetchedAt: "2026-12-25T00:00:00Z" },
  ]);
  await store.savePeriods(correction);
  await store.savePeriods(fresh);
  const rows = await store.periods();
  assert.equal(rows.length, 2);
  assert.equal(rows.find((p) => p.start === at).end, end + 86400000);
  const sampleRows = [sample(1, at + 500, 7), sample(2, end + 1000, 13)];
  assert.equal(summarizeRankHistory(sampleRows, []).unassigned.net, 6);
  assert.equal(
    summarizeRankHistory(sampleRows, rows).periods.find((p) => p.start === at)
      .net,
    6,
  );
});

test("网站存储不可用时不阻断原生事件和其他观察者", async (t) => {
  const db = {
    open() {
      throw new DOMException("denied", "SecurityError");
    },
  };
  const r = runtime(db);
  t.after(() => r.stop());
  r.events.start();
  let delivered = false;
  r.wb.on(RANK_TOPIC, null, () => {
    delivered = true;
  });
  r.emit(LOGIN_TOPIC, login(1));
  r.emit(RANK_TOPIC, rank(10));
  await assert.rejects(r.ledger.refresh());
  assert.equal(delivered, true);
  assert.match(r.ledger.getState().storageError, /未能保存/);
});

test("连续登录时旧账号的延迟重载不得作为新会话发布",async t=>{
  const r=runtime();
  t.after(()=>r.stop());
  r.events.start();
  await r.ledger.refresh();
  const changes=[];
  r.ledger.subscribe(state=>changes.push([state.accountEpoch,state.latest?.score]));
  for(const n of [11,22,33]){
    r.emit(LOGIN_TOPIC,login(12345000+n));
    r.emit(RANK_TOPIC,rank(n));
  }
  const last=await r.ledger.refresh();
  assert.equal(last.latest.score,33);
  assert.equal(last.switching,false);
  assert.deepEqual(last.profiles.map(p=>p.latestScore).sort(),[11,22,33]);
  assert.ok(changes.filter(([e])=>e===3).every(([,score])=>score==null||score===33));
});
