import test from "node:test";
import assert from "node:assert/strict";
import { IDBFactory } from "fake-indexeddb";
import { build } from "esbuild";
import { strToU8, zipSync } from "fflate";
import { fileURLToPath } from "node:url";
import { Worker } from "node:worker_threads";
import { encryptedDrawItems } from "./fixtures/encrypted-draw-items.mjs";
import {
  buildDrawCatalog,
  catalogKeyRules,
  catalogRecruitMeta,
  recruitPity,
  describeDraw,
  period,
} from "../src/draw-ledger/catalog.mjs";
import { observeGameDraws, projectDraw } from "../src/draw-ledger/protocol.mjs";
import { DrawStore, summarizePool } from "../src/draw-ledger/store.mjs";
import { createDrawLedger } from "../src/draw-ledger/service.mjs";
import { Store, pack } from "../src/storage.mjs";
import { compute } from "../src/compute.mjs";

test("抽卡目录从配置解析图鉴且不改变原道具元组", () => {
  const config = {
    "GameItemConfig.sgs": { ItemConf: [
      { ItemID: 1, ItemName: "武将", ItemType: 4, GeneralID: 9 },
      { ItemID: 2, ItemName: "专属", ItemType: 235, GeneralID: 9 },
      { ItemID: 3, ItemName: "皮肤", ItemType: 5, SkinID: 11 },
      { ItemID: 4, ItemName: "装扮", ItemType: 6, Resource: "dress_1" },
      { ItemID: 5, ItemName: "道具", ItemType: 3, Resource: "box1" },
      { ItemID: 6, ItemName: "错误资源", ItemType: 3, Resource: "../secret" },
      { ItemID: 7, ItemName: "缺图", ItemType: 4, GeneralID: 99 },
      { ItemID: 8, ItemName: "排除道具", ItemType: 45, Resource: "ignored" },
      { ItemID: 9, ItemName: "排除道具", ItemType: 157, Resource: "ignored" },
    ] },
    "GeneralSkinInfoConfig.sgs": { SkinConf: [
      { SkinID: 10, SkinGradeType: 1, RelationGeneralID: [9], Resource: "classic9" },
      { SkinID: 11, SkinGradeType: 2, RelationGeneralID: [9], Resource: "skin11" },
    ] },
  };
  const { items, artwork } = buildDrawCatalog(config);
  assert.deepEqual(items[1], ["武将", true]);
  assert.deepEqual(items[5], ["道具", false]);
  const root = "res/assets/runtime/";
  assert.equal(artwork[1].icon, root + "general/head/classic9.png");
  assert.equal(artwork[2].icon, artwork[1].icon);
  assert.equal(artwork[3].preview, root + "general/big/static/skin11.png");
  assert.equal(artwork[3].icon, root + "general/head/skin11.png");
  assert.equal(artwork[4].icon, root + "dress/static/head/dress_1.png");
  assert.equal(artwork[5].icon, root + "item/80x80/box1.png");
  for (const id of [6, 7, 8, 9]) assert.equal(artwork[id].icon, "");
});

const from = "2026-12-05 00:00:00",
  until = "2026-12-14 23:59:59";
const at = Date.parse("2026-12-09T03:45:00Z");
const dates = { StartTimeStr: from, EndTimeStr: until };
const tables = {
  "TaskConfig.sgs": {
    TaskActivityTimeConf: [
      { ...dates, ConfID: 1010, ActivityTaskTimeType: 4, Param: 2 },
      { ...dates, ConfID: 1011, ActivityTaskTimeType: 4, Param: 1 },
    ],
  },
  "SkinDrawActivityConfig.sgs": {
    SkinDrawActivityConf: [
      {
        ConfID: 1665,
        SkinDrawActivityID: 1010,
        SkinName: "锦绣池甲",
        SkinItemID: 4,
        BigPrizeItemID: 4,
        SpecialItemIDs: [3],
      },
      {
        ConfID: 1666,
        SkinDrawActivityID: 1010,
        SkinName: "锦绣水晶",
        SkinItemID: 4,
        BigPrizeItemID: 3,
      },
    ],
  },
  "GamePrayConfig.sgs": {
    PrayForBlessingsConf: [
      {
        ...dates,
        ConfID: 99,
        SpecialDropItemID: 6,
        LoveKnotID: 7,
        ConsumeConf: [{ DropID: 1 }],
      },
    ],
  },
  "HolidayActivityConfig.sgs": {
    NewDrawActivityConf: [
      { ...dates, ConfID: 335, OwnItemID: 4, DropInfo: [{ DropID: 2 }] },
      {
        ...dates,
        ConfID: 337,
        OwnItemID: 4,
        DropInfo: [{ DropID: 3 }],
        AccumulateConsumeReward: [{ ItemID: 9 }],
      },
    ],
    ActivityOpenChestConf: [
      {
        ...dates,
        ConfID: 1157,
        Param: 3,
        DropGenerals: [2],
        LoopChooseRewards: [{ ItemID: 2 }, { ItemID: 6 }, { ItemID: 8 }],
      },
    ],
    HolidaySecondTabConf: [
      {
        ActivityType: 33,
        ActParam: [335],
        SecondTabName: "新品夺宝",
        StartTime: from,
        EndTime: until,
      },
      {
        ActivityType: 33,
        ActParam: [337],
        SecondTabName: "返场夺宝",
        StartTime: from,
        EndTime: until,
      },
    ],
  },
  "ItemPreviewConfig.sgs": {
    DropConf: [
      { DropID: 1, DropGroupID: [10] },
      { DropID: 2, DropGroupID: [20] },
      { DropID: 3, DropGroupID: [30] },
    ],
    DropGroupConf: [
      { DropGroupID: 11, DropGroupName: "祈福-祈福武将库" },
      { DropGroupID: 12, DropGroupName: "祈福-热门武将库" },
    ],
    DropItemConf: [
      { DropGroupID: 10, DropItemID: 11, DropItemType: 2 },
      { DropGroupID: 10, DropItemID: 12, DropItemType: 2 },
      ...[
        [11, 2],
        [12, 6],
        [20, 4],
        [20, 5],
        [30, 5],
        [30, 3],
      ].map(([DropGroupID, DropItemID]) => ({
        DropGroupID,
        DropItemID,
        DropItemType: 1,
      })),
    ],
  },
  "GameItemConfig.sgs": {
    ItemConf: [
      { ItemID: 1, ItemName: "普通货币", ItemType: 23 },
      { ItemID: 2, ItemName: "关键武将", ItemType: 4 },
      { ItemID: 3, ItemName: "盛典传说自选宝箱", ItemType: 3 },
      { ItemID: 4, ItemName: "皮肤", ItemType: 5 },
      { ItemID: 5, ItemName: "陪跑皮肤", ItemType: 5 },
      { ItemID: 6, ItemName: "陪跑武将", ItemType: 4 },
      { ItemID: 7, ItemName: "同心结", ItemType: 53 },
      { ItemID: 8, ItemName: "另一个陪跑武将", ItemType: 4 },
      { ItemID: 9, ItemName: "任务传说自选宝箱", ItemType: 3 },
    ],
  },
};
const catalog = buildDrawCatalog(tables);
const name = (topic) => "cmsg." + topic;
const loot = (id, qty = 1) => ({ itemID: id, num: qty });
const skin = (id = 2) => ({
  activityID: 1010,
  confID: 1665,
  items: [loot(id)],
});
function protocol(data, errCode = 0) {
  return { Protocol: { errCode, ProtoData: data } };
}
function runtime(indexedDB) {
  class EventDispatcher {
    constructor() {
      this.listeners = new Map();
    }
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
          ([c, f]) => c !== caller || f !== fn,
        ),
      );
    }
    event(topic, args) {
      for (const [caller, fn] of this.listeners.get(topic) || [])
        fn.apply(caller, Array.isArray(args) ? args : [args]);
      return (this.listeners.get(topic)?.length ?? 0) > 0;
    }
  }
  class WBMgr extends EventDispatcher {
    AddEventListener() {}
    RemoveEventListener() {}
  }
  const win = {
    indexedDB,
    setInterval,
    clearInterval,
    crypto: globalThis.crypto,
  };
  return {
    page: { Laya: { EventDispatcher } },
    win,
    wb: new WBMgr(),
    EventDispatcher,
  };
}

test("official response allowlist counts batches by protocol, not item length or quantity", () => {
  const cases = [
    [
      "CRespNaXianActivityOpen",
      { activityID: 31, drawType: 2, rewards: [loot(2, 6)] },
      "recruit",
      10,
    ],
    [
      "CRespGeneralStarLookFor",
      {
        confID: 1,
        generalStarLookForType: 1,
        lookForTimes: 90,
        items: [loot(2)],
      },
      "general-star",
      1,
    ],
    ["CRespSkinActivityDraw", skin(), "skin", 1],
    ["CRespSkinActivityDrawTen", skin(), "skin", 10],
    [
      "CRespPrayForBlessings",
      { confID: 99, prayForBlessingsType: 2, items: [loot(3)] },
      "pray",
      10,
    ],
    [
      "CRespDrawActivity",
      { activityID: 31, drawType: 2, items: [loot(2)] },
      "wheel",
      10,
    ],
    [
      "CRespDrawActivityNew",
      { activityID: 335, drawType: 1, items: [loot(2)] },
      "wheel-new",
      1,
    ],
    [
      "CRespPhoenixDrawActivity",
      { activityID: 12, drawType: 1, items: [loot(2)] },
      "wheel-phoenix",
      1,
    ],
    [
      "CRespActivityOpenChest",
      { activityID: 31, drawType: 1, rewards: [loot(2)] },
      "chest",
      1,
    ],
  ];
  for (const [topic, data, family, count] of cases) {
    assert.equal(projectDraw(name(topic), data).family, family);
    assert.equal(projectDraw(name(topic), data).count, count);
    assert.equal(projectDraw(name(topic), { ...data, errCode: 101 }), null);
  }
  for (const topic of [
    "CRespDrawActivityRecordNew",
    "CRespPrayForBlessingsLike",
    "CRespNaXianActivityReceiveLoopChooseReward",
    "CRespGeneralTicketActivityDraw",
  ])
    assert.equal(projectDraw(name(topic), skin()), null);
  assert.equal(
    projectDraw(name("CRespDrawActivity"), { ...skin(), drawType: 5 }),
    null,
  );
  const prize = { ...loot(2), replaceItemID: 1, replaceItemNum: 4 };
  for (const item of ["itemUIDList", "count", "nickname", "token"])
    Object.defineProperty(prize, item, {
      get() {
        throw new Error(item);
      },
    });
  const convertedCases = [
    ["CRespGeneralTicketOpen", { items: [prize] }],
    ["CRespNaXianActivityOpen", { activityID: 1, drawType: 2, rewards: [prize] }],
    ["CRespChestOpen", { itemID: 310088, num: 1, items: [prize] }],
    ["CRespSkinActivityDraw", { ...skin(), items: [prize] }],
    ["CRespPrayForBlessings", { confID: 99, prayForBlessingsType: 1, items: [prize] }],
    ["CRespActivityOpenChestB", { activityID: 1, openNum: 1, rewards: [prize] }],
  ];
  for (const [topic, data] of convertedCases) {
    assert.deepEqual(projectDraw(name(topic), data).items, [
      { id: 2, quantity: 1, replacedId: 1, replacedQuantity: 4 },
    ], topic);
  }
});

test("a converted duplicate is labeled as the original prize, not as an extra draw", () => {
  const draw = projectDraw(name("CRespSkinActivityDraw"), {
    ...skin(),
    items: [{ ...loot(1, 100), replaceItemID: 4, replaceItemNum: 1 }],
  });
  const { pool, items } = describeDraw(draw, at, catalog);
  const info = summarizePool({
    pool,
    choices: {},
    batches: [{ id: "one", at, firstDraw: 1, lastDraw: 1, count: 1, items }],
  });
  assert.equal(info.batches[0].items[0].name, "普通货币");
  assert.deepEqual(
    info.keyHits.map((r) => [r.name, r.quantity, r.replacedQuantity]),
    [["皮肤", 1, 1]],
  );
});

test("discovers standalone WBMgr and escapes replay, double dispatch and unrelated data", (t) => {
  const { win, page, wb, EventDispatcher } = runtime();
  const original = EventDispatcher.prototype.event;
  const draws = [],
    statuses = [];
  const stop = observeGameDraws(win, page, {
    draw: (...r) => draws.push(r),
    status: (s) => statuses.push(s),
  });
  t.after(stop);
  const fake = new EventDispatcher();
  const trap = {
    get Protocol() {
      throw new Error("unexpected access");
    },
  };
  fake.event(name("CRespSkinActivityDraw"), [trap, false]);
  wb.event("unrelated", trap);
  assert.equal(draws.length, 0);
  const cfg = {
    activityConfigTyp: 1,
    activityID: 31,
    activityContent: JSON.stringify({
      ...dates,
      Name: "限时纳贤",
      DropGenerals: [2],
      ChooseRewardItemConf: [{ ItemID: 6 }, { ItemID: 8 }],
      userUID: 666,
    }),
  };
  wb.event(name("CNotifyActivityList"), [
    protocol({ activityData: [cfg] }),
    false,
  ]);
  assert.equal(EventDispatcher.prototype.event, original);
  const topic = name("CRespNaXianActivityOpen");
  const response = { activityID: 31, drawType: 1, rewards: [loot(2)] };
  const e = protocol(response);
  wb.event(topic, [e, true]);
  wb.event(topic, [e, false]);
  wb.event(topic, [protocol(response), false]);
  wb.event(topic, [protocol({ ...response }), false]); // legitimate identical draw
  assert.equal(draws.length, 2);
  assert.deepEqual(draws[0][1], {
    activityId: 31,
    ...period(from, until),
    name: "限时纳贤",
    keyRules: { prizes: [2] },
  });
  assert.deepEqual(statuses, ["waiting", "listening"]);
  stop();
  wb.event(topic, [protocol({ ...response }), false]);
  assert.equal(draws.length, 2);
});

test("first accepted draw also works when dispatcher is discovered late", (t) => {
  const { win, page, wb, EventDispatcher } = runtime();
  const got = [];
  const original = EventDispatcher.prototype.event;
  const stop = observeGameDraws(win, page, {
    draw: (r) => got.push(r),
    status() {},
  });
  t.after(stop);
  let normal = 0;
  wb.on(name("CRespSkinActivityDraw"), null, () => normal++);
  assert.equal(
    wb.event(name("CRespSkinActivityDraw"), [protocol(skin()), false]),
    true,
  );
  assert.equal(EventDispatcher.prototype.event, original);
  assert.equal(normal, 1);
  assert.equal(got.length, 1);
});

test("draw discovery preserves native dispatch exception, receiver, arguments and descriptor", (t) => {
  const { win, page, wb, EventDispatcher } = runtime();
  const original = Object.getOwnPropertyDescriptor(EventDispatcher.prototype, "event");
  const topic = name("CRespSkinActivityDraw");
  const nativeError = new Error("native effect exception");
  const payload = [protocol(skin()), false];
  let reached = false;
  wb.on(topic, wb, function (event, replay) {
    assert.equal(this, wb);
    assert.equal(event, payload[0]);
    assert.equal(replay, false);
    reached = true;
    throw nativeError;
  });
  const stop = observeGameDraws(win, page, {
    draw() { throw Error("plugin storage failure"); },
    status() {},
  });
  t.after(stop);
  assert.throws(() => wb.event(topic, payload), error => error === nativeError);
  assert.equal(reached, true);
  assert.deepEqual(Object.getOwnPropertyDescriptor(EventDispatcher.prototype, "event"), original);
});

test("live and legacy recruit pools only use the advertised 1, 5 or 15 general item IDs", (t) => {
  const { win, page, wb } = runtime();
  const actual = [];
  t.after(
    observeGameDraws(win, page, {
      draw(draw, live) {
        actual.push(
          describeDraw(draw, at, catalog, live)
            .items.filter((i) => i.defaultKey)
            .map((i) => i.id),
        );
      },
      status() {},
    }),
  );
  const ids = Array.from({ length: 15 }, (_, j) => j + 100);
  wb.event(name("CNotifyActivityList"), [
    protocol({
      activityData: [[2], ids.slice(0, 5), ids, [2, 6, 8]].map(
        (DropGenerals, i) => ({
          activityConfigTyp: 1,
          activityID: i + 31,
          activityContent: JSON.stringify({
            ...dates,
            DropGenerals,
            ChooseRewardItemConf: [{ ItemID: 6 }, { ItemID: 8 }],
          }),
        }),
      ),
    }),
    false,
  ]);
  for (let activityID = 31; activityID <= 34; ++activityID)
    wb.event(name("CRespNaXianActivityOpen"), [
      protocol({
        activityID,
        drawType: 2,
        rewards: [2, 6, 8, ...ids].map((id) => loot(id)),
      }),
      false,
    ]);
  assert.deepEqual(actual, [[2], ids.slice(0, 5), ids, []]);
  const older = describeDraw(
    projectDraw(name("CRespActivityOpenChest"), {
      activityID: 1157,
      drawType: 1,
      rewards: [loot(2), loot(6), loot(8)],
    }),
    at,
    catalog,
  );
  assert.deepEqual(
    older.items.filter((i) => i.defaultKey).map((i) => i.id),
    [2],
  );
  assert.deepEqual(
    [older.pool.family, older.pool.category],
    ["chest", "recruit"],
  );
});

test("武将招募和将星寻访独立统计平均将符，纳贤恢复主推出货", () => {
  const ticket = projectDraw(name("CRespGeneralTicketOpen"), {
    items: [
      { ...loot(790004, 30), replaceItemID: 2, replaceItemNum: 1 },
      loot(790004, 9),
      { ...loot(700009), replaceItemID: 6, replaceItemNum: 1 },
    ],
  });
  assert.equal(ticket.count, 1);
  assert.equal(ticket.family, "general-ticket");
  const monthly = describeDraw(
    ticket,
    Date.parse("2026-11-30T16:00:00Z"),
    catalog,
  );
  assert.equal(monthly.pool.month, "2026-12");
  assert.equal(monthly.pool.category, "general-recruit");
  assert.equal(monthly.pool.name, "武将招募");
  const ten = projectDraw(name("CRespGeneralStarLookFor"), {
    confID: 1,
    generalStarLookForType: 2,
    lookForTimes: 87,
    items: [
      { ...loot(790004, 60), replaceItemID: 2, replaceItemNum: 1, replaceItemDecomposeScale: 5 },
      { ...loot(2), replaceItemID: 790004, replaceItemNum: 12 },
      { ...loot(790004, 80), replaceItemID: 790004, replaceItemNum: 80 },
      loot(790004, 800),
    ],
  });
  assert.equal(ten.count, 10);
  assert.equal(ten.family, "general-star");
  assert.equal(describeDraw(ten, at, catalog).pool.category, "general-recruit");
  assert.equal(ten.items[0].quantity, 60);
  const summarize = (pool) =>
    summarizePool({
      pool,
      batches: [
        { count: 1, items: ticket.items },
        { count: ten.count, items: ten.items },
        { count: 1, items: [] },
      ],
      choices: { 2: true },
    });
  for (const family of ["general-ticket", "general-star"]) {
    const details = summarize({ family, category: "recruit" });
    assert.deepEqual(details.recruitStats, {
      draws: 12,
      convertedTokens: 90,
      tokensPerDraw: 7.5,
    });
    assert.deepEqual(
      details.batches.map((batch) => batch.convertedTokens),
      [30, 60, 0],
    );
    assert.ok(details.batches.every((batch) => !batch.items.length));
    assert.deepEqual(details.keyHits, []);
  }
  for (const family of ["recruit", "chest"]) {
    const details = summarizePool({
      pool: { family, category: "recruit", keyRules: { prizes: [2] } },
      batches: [{ count: 10, items: [{ id: 2, quantity: 1 }] }],
      choices: {},
    });
    assert.equal(details.recruitStats, undefined);
    assert.equal(details.keyHits[0].id, 2);
    assert.equal(details.batches[0].items[0].id, 2);
  }
});

test("纳贤旧池只从同一活动期补主推，招募旧分类在读取时修正", async (t) => {
  const indexedDB = new IDBFactory();
  const { win, page, wb } = runtime(indexedDB);
  const store = new DrawStore(indexedDB);
  const reward = { id: 2, name: "主推武将", quantity: 1 };
  const start = period(from, until).start;
  for (const pool of [
    { key: "naxian", family: "recruit", activityId: 69, periodStart: start },
    { key: "old", family: "recruit", activityId: 69, periodStart: start - 1 },
    { key: "ticket", family: "general-ticket", category: "recruit" },
  ]) {
    await store.stage({ id: pool.key, at, order: 0 });
    await store.append({ id: pool.key, at, count: 1, pool, items: [reward] });
  }
  const ledger = createDrawLedger({ win, page, store, now: () => at });
  t.after(() => ledger.destroy());
  await ledger.ready;
  assert.deepEqual((await ledger.readPool("naxian")).keyHits, []);
  wb.event(name("CNotifyActivityList"), [
    protocol({
      activityData: [
        {
          activityConfigTyp: 1,
          activityID: 69,
          activityContent: JSON.stringify({ ...dates, DropGenerals: [2] }),
        },
      ],
    }),
    false,
  ]);
  assert.equal((await ledger.readPool("naxian")).keyHits[0].id, 2);
  assert.deepEqual((await ledger.readPool("old")).keyHits, []);
  const ticket = (await ledger.listPools()).find((pool) => pool.key === "ticket");
  assert.equal(ticket.category, "general-recruit");
});

test("纳贤100/120保底来自实时字段和同一期官网累计自选配置，旧记录按池补齐", async (t) => {
  const indexedDB = new IDBFactory();
  const { win, page, wb } = runtime(indexedDB);
  const store = new DrawStore(indexedDB);
  const { start, end } = period(from, until);
  const row = (ConfID, Name, OpenTimes, DropGenerals) => ({
    ...dates, ConfID, Name, Param: 3, DropGenerals,
    LoopChooseRewards: DropGenerals.map(ItemID => ({ ItemID, OpenTimes })),
  });
  const rows = [row(1177, "谋钟会", 120, [2]), row(1181, "星夏侯霸", 100, [6]),
    row(1184, "招贤纳士", 120, [11, 12, 13, 14, 15])];
  const current = buildDrawCatalog({ ...tables, "HolidayActivityConfig.sgs": { ActivityOpenChestConf: rows } });
  assert.equal(recruitPity({ ChooseRewardLoopNum: 120 }), 120);
  assert.equal(recruitPity({ ChooseRewardLoopNum: 100 }), 100);
  assert.equal(recruitPity({ LoopChooseRewards: [{ OpenTimes: 100 }, { OpenTimes: 120 }] }), null);
  assert.equal(recruitPity({ Name: "100纳贤", ChooseRewardLoopNum: 50 }), null);
  const pool = (key, family, id, prizes, extra = {}) => ({
    key, family, activityId: id, configId: id, periodStart: start, periodEnd: end,
    name: "旧池名", keyRules: { prizes }, ...extra
  });
  for (const p of [
    pool("120-old", "recruit", 1177, [2]),
    pool("100-chest", "chest", 1181, [6]),
    pool("different-id", "recruit", 9999, [11, 12, 13, 14, 15]),
    pool("other-period", "recruit", 1177, [2], { periodEnd: end - 1000 }),
  ]) {
    await store.stage({ id: p.key, at, order: 0 });
    await store.append({ id: p.key, at, count: 10, pool: p, items: [{ id: p.key === "100-chest" ? 6 : 2, quantity: 1, name: "奖品" }] });
  }
  const ledger = createDrawLedger({ win, page, store, loadCatalog: async () => current, now: () => at });
  t.after(() => ledger.destroy());
  await ledger.ready;
  const list = Object.fromEntries((await ledger.listPools()).map(p => [p.key, p]));
  assert.equal(list["120-old"].pityThreshold, 120);
  assert.equal(list["100-chest"].pityThreshold, 100);
  assert.equal(list["100-chest"].category, "recruit");
  assert.equal(list["different-id"].pityThreshold, 120);
  assert.equal(list["other-period"].pityThreshold, undefined);
  assert.equal((await ledger.readPool("120-old")).pool.name, "谋钟会");
  assert.equal((await store.readPool("120-old")).pool.pityThreshold, 120);
  assert.equal((await ledger.exportLedger()).pools.find(p => p.key === "120-old").pityThreshold, 120);
  wb.event(name("CNotifyActivityList"), [protocol({ activityData: [{
    activityConfigTyp: 1, activityID: 9001, activityContent: JSON.stringify({
      ...dates, ConfID: 1177, Name: "实时独立池", DropGenerals: [2], ChooseRewardLoopNum: 120
    })
  }] }), false]);
  wb.event(name("CRespNaXianActivityOpen"), [protocol({ activityID: 9001, drawType: 1, rewards: [loot(2)] }), false]);
  const live = (await ledger.listPools()).find(p => p.activityId === 9001);
  assert.equal(live.pityThreshold, 120);
  assert.equal(live.recruitConfigId, 1177);
  assert.equal(live.name, "实时独立池");
  assert.equal(catalogRecruitMeta(pool("conflict", "recruit", 1177, [6]), current), null);
  const persisted = await store.readPool(live.key);
  assert.equal(persisted.pool.pityThreshold, 120);
});

test("三国资源宝箱按开箱数统计，合并奖励换算命中，未知批次仍保留实得数量", async (t) => {
  const resourceTables = {
    "GameItemConfig.sgs": {
      ItemConf: [
        {
          ItemID: 310088,
          ItemName: "三国资源宝箱",
          ItemType: 3,
          DropID: 310088,
        },
        { ItemID: 100003, ItemName: "银两" },
        { ItemID: 100010, ItemName: "功勋" },
        { ItemID: 200007, ItemName: "武将招募令" },
      ],
    },
    "ItemPreviewConfig.sgs": {
      DropConf: [{ DropID: 310088, DropGroupID: [310088000] }],
      DropItemConf: [
        [100003, 50],
        [100010, 10],
        [200007, 1],
      ].map(([DropItemID, unit]) => ({
        DropItemID,
        DropGroupID: 310088000,
        DropItemType: 1,
        DropMinNum: unit,
        DropMaxNum: unit,
      })),
    },
  };
  const resources = buildDrawCatalog(resourceTables);
  const opening = (num, items, itemID = 310088) =>
    projectDraw(name("CRespChestOpen"), { itemID, num, items });
  const single = opening(1, [loot(100003, 50)]);
  const bulk = opening(3, [loot(100003, 100), loot(100010, 10)]);
  const converted = opening(2, [
    { ...loot(100010, 70), replaceItemID: 100003, replaceItemNum: 100 },
  ]);
  const unknown = opening(2, [loot(100003, 50), loot(999, 1)]);
  const { pool } = describeDraw(single, at, resources);
  const dayAfter = describeDraw(single, at + 86400000, resources);
  const nextMonth = describeDraw(
    single,
    Date.parse("2026-12-31T16:00:00Z"),
    resources,
  );
  assert.equal(pool.family, "resource-box");
  assert.equal(pool.month, "2026-12");
  assert.equal(pool.key, dayAfter.pool.key);
  assert.notEqual(nextMonth.pool.key, pool.key);
  assert.equal(
    describeDraw(opening(1, [loot(100003, 50)], 310089), at, resources),
    null,
  );
  assert.equal(
    projectDraw(name("CRespChestOpen"), {
      itemID: 310088,
      num: 20,
      items: [],
      errCode: 1,
    }),
    null,
  );
  const oldConverted = describeDraw(converted, at, resources).items.map(
    ({ resourceDropId, ...item }) => ({ ...item, resourceUnit: 10 }),
  );
  const summarized = summarizePool({
    pool,
    batches: [single, bulk, converted, unknown]
      .map((draw) => ({
        count: draw.count,
        items: describeDraw(draw, at, resources).items,
      }))
      .concat({ count: 2, items: oldConverted }),
  });
  assert.deepEqual(summarized.resourceBoxStats, {
    opened: 10,
    sample: 6,
    excluded: 4,
    items: [
      { id: 100003, name: "银两", quantity: 200, hits: 5, rate: 5 / 6 },
      { id: 100010, name: "功勋", quantity: 150, hits: 1, rate: 1 / 6 },
      { id: 999, name: "道具 #999", quantity: 1, hits: 0, rate: null },
      { id: 200007, name: "武将招募令", quantity: 0, hits: 0, rate: 0 },
    ],
  });
  const [convertedRow] = summarized.batches[2].items;
  assert.deepEqual(
    [convertedRow.name, convertedRow.quantity, convertedRow.replacedName, convertedRow.replacedQuantity],
    ["功勋", 70, "银两", 100],
  );
  const { win, page, wb } = runtime(new IDBFactory());
  const empty = buildDrawCatalog({ "GameItemConfig.sgs": resourceTables["GameItemConfig.sgs"] });
  const create = () => createDrawLedger({
    win,
    page,
    now: () => at,
    loadCatalog: async ({ fresh }) => (fresh ? resources : empty),
  });
  const ledger = create();
  t.after(() => ledger.destroy());
  await ledger.ready;
  const result = protocol({
    itemID: 310088,
    num: 3,
    items: [loot(100003, 100), loot(100010, 10)],
  });
  wb.event(name("CRespChestOpen"), [result, false]);
  wb.event(name("CRespChestOpen"), [result, false]);
  assert.equal((await ledger.readPool(pool.key)).resourceBoxStats.sample, 3);
  ledger.destroy();
  const reopened = create();
  t.after(() => reopened.destroy());
  await reopened.ready;
  const saved = await reopened.readPool(pool.key);
  assert.equal(saved.batches.length, 1);
  assert.equal(saved.resourceBoxStats.items[0].rate, 2 / 3);
});

test("pray applies the 100 threshold per reward entry, with per-pool manual overrides", () => {
  const { pool } = describeDraw(
    projectDraw(name("CRespPrayForBlessings"), {
      confID: 99,
      prayForBlessingsType: 2,
      items: [loot(7)],
    }),
    at,
    catalog,
  );
  const items = [
    { id: 2, name: "祈福武将", quantity: 1 },
    { id: 6, name: "热门武将", quantity: 1, defaultKey: true },
    ...[1, 99, 100, 200].map((quantity) => ({
      id: 7,
      name: "同心结",
      quantity,
    })),
    {
      id: 7,
      name: "同心结",
      quantity: 200,
      replacedId: 2,
      replacedName: "祈福武将",
      replacedQuantity: 1,
    },
  ];
  const batches = [{ id: "ten", at, firstDraw: 1, lastDraw: 10, items }];
  const normal = summarizePool({ pool, batches, choices: {} });
  assert.deepEqual(
    normal.batches[0].items.map((i) => i.key),
    [true, false, false, false, true, true, true],
  );
  assert.deepEqual(
    normal.keyHits.map(
      ({ id, quantity, replacedQuantity, compensationQuantity }) => [
        id,
        quantity,
        replacedQuantity,
        compensationQuantity,
      ],
    ),
    [
      [2, 2, 1, undefined],
      [7, 500, 0, 200],
    ],
  );
  assert.deepEqual(
    normal.itemOptions.find((i) => i.id === 7),
    {
      id: 7,
      name: "同心结",
      defaultKey: true,
      defaultMinQuantity: 100,
      override: null,
      key: true,
    },
  );
  const forced = summarizePool({
    pool,
    batches,
    choices: { 7: true, 2: false },
  });
  assert.deepEqual(
    forced.keyHits.map((r) => [r.id, r.quantity]),
    [[7, 600]],
  );
  assert.deepEqual(
    summarizePool({ pool, batches, choices: { 7: false } }).keyHits.map(
      (r) => r.id,
    ),
    [2],
  );
  const onlySmall = summarizePool({
    pool,
    batches: [{ ...batches[0], items: items.slice(2, 4) }],
    choices: {},
  });
  assert.equal(onlySmall.keyHits.length, 0);
  assert.equal(onlySmall.itemOptions[0].defaultMinQuantity, 100);
});

test("refines the exact historic pool, never reusing an old guessed key or a different period", async (t) => {
  const { win, page } = runtime(new IDBFactory());
  const store = new DrawStore(win.indexedDB);
  t.after(() => store.close());
  const info = describeDraw(
    projectDraw(name("CRespSkinActivityDraw"), skin(4)),
    at,
    catalog,
  );
  const { keyRules, ...old } = info.pool;
  await store.stage({ id: "before" });
  await store.append({
    id: "before",
    at,
    count: 1,
    pool: old,
    items: [
      { id: 4, name: "皮肤", quantity: 1, defaultKey: true },
      { id: 5, name: "陪跑皮肤", quantity: 1, defaultKey: true },
    ],
  });
  assert.deepEqual(summarizePool(await store.readPool(old.key)).keyHits, []);
  assert.equal(catalogKeyRules({ ...old, periodStart: at }, catalog), null);
  const ledger = createDrawLedger({
    win,
    page,
    loadCatalog: async () => catalog,
  });
  t.after(() => ledger.destroy());
  assert.deepEqual(
    (await ledger.readPool(old.key)).keyHits.map((i) => i.id),
    [4],
  );
  await ledger.setKeyItem(old.key, 5, true);
  assert.deepEqual(
    (await ledger.readPool(old.key)).keyHits.map((i) => i.id),
    [4, 5],
  );
  assert.equal((await store.readPool(old.key)).pool.keyRules, undefined);
});

test("main skin, display-only crystal, and return-box win use different prize rules", () => {
  const items = [3, 4, 5, 9].map((id) => loot(id));
  const check = (topic, data) =>
    describeDraw(
      projectDraw(name(topic), {
        items,
        ...data,
      }),
      at,
      catalog,
    )
      .items.filter((i) => i.defaultKey)
      .map((i) => i.id);
  assert.deepEqual(
    check("CRespSkinActivityDraw", { activityID: 1010, confID: 1665 }),
    [4],
  );
  assert.deepEqual(
    check("CRespSkinActivityDraw", { activityID: 1010, confID: 1666 }),
    [],
  );
  assert.deepEqual(
    check("CRespDrawActivityNew", { activityID: 335, drawType: 1 }),
    [4],
  );
  assert.deepEqual(
    check("CRespDrawActivityNew", { activityID: 337, drawType: 1 }),
    [3],
  );
  // Some older return pools have a generic tab title. Their selector still
  // appears in both the real drop table and the same pool's milestone list.
  const oldWheel = buildDrawCatalog({
    ...tables,
    "HolidayActivityConfig.sgs": {
      NewDrawActivityConf: [
        {
          ...dates,
          Name: "大雪夺宝",
          ConfID: 333,
          OwnItemID: 4,
          DropInfo: [{ DropID: 3 }],
          AccumulateConsumeReward: [{ ItemID: 3 }, { ItemID: 9 }],
        },
      ],
    },
  });
  assert.deepEqual(oldWheel.pools["wheel-new:333:333"][0].keyRules.prizes, [3]);
});

test(
  "bundled worker decodes the first draw catalog from an encrypted config archive",
  { timeout: 5000 },
  async (t) => {
    const { outputFiles } = await build({
      entryPoints: [
        fileURLToPath(new URL("../src/worker.mjs", import.meta.url)),
      ],
      bundle: true,
      write: false,
      format: "iife",
      loader: { ".wasm": "base64" },
    });
    const worker = new Worker(
      `
    const { parentPort } = require("node:worker_threads");
    globalThis.self = { postMessage: (value) => parentPort.postMessage(value) };
    ${outputFiles[0].text}
    parentPort.on("message", (data) => self.onmessage({ data }));
  `,
      { eval: true },
    );
    t.after(() => worker.terminate());
    const bytes = zipSync({
      "GameGeneralConfig.sgs": strToU8('{"GeneralConf":[{"GeneralID":1}]}'),
      "Skills.sgs": strToU8('{"SpellDesc":[{"SpellId":1}]}'),
      "GameItemConfig.sgs": encryptedDrawItems,
      "TaskConfig.sgs": strToU8(JSON.stringify(tables["TaskConfig.sgs"])),
      "SkinDrawActivityConfig.sgs": strToU8(
        JSON.stringify(tables["SkinDrawActivityConfig.sgs"]),
      ),
    });
    const result = await new Promise((resolve, reject) => {
      worker.once("error", reject);
      worker.on("message", (message) => {
        if (message.error) reject(new Error(message.error));
        if (message.result) resolve(message.result);
      });
      worker.postMessage({
        type: "draw-catalog",
        data: {
          bytes,
          key: "https://web.sanguosha.com/10/pc/res/config/Config.sgs",
        },
      });
    });
    assert.deepEqual(result.items[1], ["测试武将", true]);
    assert.equal(result.pools["skin:1010:1665"][0].name, "锦绣池甲");
  },
);

test("draw observer ignores business failures but counts malformed success", (t) => {
  const { win, page, wb } = runtime();
  let saved = 0,
    unknown = 0;
  t.after(
    observeGameDraws(win, page, {
      draw: () => saved++,
      status() {},
      unrecognized: () => unknown++,
    }),
  );
  const topic = name("CRespSkinActivityDraw");
  wb.event(topic, [protocol(skin(), 17), false]);
  wb.event(topic, [protocol({ errCode: 17 }), false]);
  assert.deepEqual([saved, unknown], [0, 0]);
  wb.event(topic, [protocol({ errCode: 0 }), false]);
  wb.event(topic, [protocol({ ...skin(), errCode: 0 }), false]);
  assert.deepEqual([saved, unknown], [1, 1]);
});

test("worker maps skin selection IDs, draw tabs and public periods, never guessing an unmatched period", async () => {
  assert.deepEqual(
    await compute("draw-catalog", { packed: true, bytes: pack({ tables }) }),
    catalog,
  );
  const a = projectDraw(name("CRespSkinActivityDraw"), skin(4));
  const first = describeDraw(a, at, catalog);
  assert.equal(first.pool.name, "锦绣池甲");
  assert.equal(first.pool.periodStart, Date.parse("2026-12-04T16:00:00Z"));
  assert.equal(first.items[0].defaultKey, true);
  assert.notEqual(
    describeDraw({ ...a, configId: 1666 }, at, catalog).pool.key,
    first.pool.key,
  );
  const pending = describeDraw(a, at + 10 * 86400000, catalog).pool;
  assert.equal(pending.periodStart, null);
  assert.notEqual(
    describeDraw(a, at + 11 * 86400000, catalog).pool.key,
    pending.key,
  );
  const next = buildDrawCatalog({
    ...tables,
    "TaskConfig.sgs": {
      TaskActivityTimeConf: [
        {
          ConfID: 1010,
          ActivityTaskTimeType: 4,
          Param: 2,
          StartTimeStr: "2026-12-16 00:00:00",
          EndTimeStr: "2026-12-31 23:59:59",
        },
      ],
    },
  });
  assert.notEqual(
    describeDraw(a, at + 10 * 86400000, next).pool.key,
    first.pool.key,
  );
  assert.equal(
    describeDraw(
      { ...a, family: "wheel-new", activityId: 335, configId: 335 },
      at,
      catalog,
    ).pool.name,
    "新品夺宝",
  );
});

test("IDB atomically numbers batches across tabs, persists on reload, and leaves activity snapshots alone", async () => {
  const indexedDB = new IDBFactory();
  const a = new DrawStore(indexedDB),
    b = new DrawStore(indexedDB),
    old = new Store(indexedDB);
  await old.set("settings", { keep: true });
  const single = projectDraw(name("CRespSkinActivityDraw"), skin(4));
  const info = describeDraw(single, at, catalog);
  const add = (writer, id, count, items = info.items) =>
    writer.append({ id, at, count, pool: info.pool, items });
  for (const id of ["one", "ten", "three"]) await a.stage({ id });
  assert.deepEqual(await Promise.all([add(a, "one", 1), add(b, "one", 1)]), [
    true,
    false,
  ]);
  await Promise.all([
    add(a, "ten", 10),
    add(b, "three", 1, [
      { id: 1, quantity: 1, name: "普通货币", defaultKey: false },
    ]),
  ]);
  a.close();
  b.close();
  const again = new DrawStore(indexedDB);
  const result = summarizePool(await again.readPool(info.pool.key));
  assert.equal(result.pool.totalDraws, 12);
  assert.deepEqual(
    result.batches.map((r) => [r.firstDraw, r.lastDraw]),
    [
      [1, 1],
      [2, 11],
      [12, 12],
    ],
  );
  assert.deepEqual(
    result.keyHits.map((r) => [
      r.firstDraw,
      r.lastDraw,
      r.exact,
      r.drawsSincePrevious,
    ]),
    [
      [1, 1, true, null],
      [2, 11, false, null],
    ],
  );
  await again.setKeyItem(info.pool.key, 4, false);
  await again.setKeyItem(info.pool.key, 1, true);
  assert.deepEqual(
    summarizePool(await again.readPool(info.pool.key)).keyHits.map((r) => r.id),
    [1],
  );
  assert.equal((await again.exportAll()).batches.length, 3);
  await again.clear();
  assert.deepEqual(await again.listPools(), []);
  assert.deepEqual(await old.get("settings"), { keep: true });
  again.close();
  old.close();
});

test("new batches stage while configuration is waiting and finish after reload", async (t) => {
  const indexedDB = new IDBFactory();
  const { win, page, wb } = runtime(indexedDB);
  const check = new DrawStore(indexedDB);
  let release, configStarted;
  const started = new Promise((resolve) => {
    configStarted = resolve;
  });
  const slow = new Promise((resolve) => {
    release = resolve;
  });
  const ledger = createDrawLedger({
    win,
    page,
    now: () => at,
    loadCatalog: () => {
      configStarted();
      return slow;
    },
  });
  t.after(() => {
    ledger.destroy();
    check.close();
  });
  await ledger.ready;
  wb.event(name("CRespSkinActivityDraw"), [protocol(skin()), false]);
  await started;
  wb.event(name("CRespSkinActivityDrawTen"), [protocol(skin()), false]);
  assert.equal((await check.pending()).length, 2);
  ledger.destroy();
  release(catalog);
  const resumed = createDrawLedger({
    win,
    page,
    now: () => at,
    loadCatalog: async () => catalog,
  });
  t.after(() => resumed.destroy());
  await resumed.ready;
  const [pool] = await resumed.listPools();
  assert.equal(pool.totalDraws, 11);
  assert.equal((await resumed.exportLedger()).pending.length, 0);
});
