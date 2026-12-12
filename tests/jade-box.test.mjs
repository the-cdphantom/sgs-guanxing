import assert from "node:assert/strict";
import test from "node:test";
import { IDBFactory } from "fake-indexeddb";
import { buildDrawCatalog, describeDraw } from "../src/draw-ledger/catalog.mjs";
import { projectDraw } from "../src/draw-ledger/protocol.mjs";
import { createDrawLedger } from "../src/draw-ledger/service.mjs";
import { DrawStore, summarizePool } from "../src/draw-ledger/store.mjs";

const when = Date.parse("2026-12-09T05:00:00Z"),
  after = Date.parse("2026-12-18T05:00:00Z");
const dates = {
  StartTimeStr: "2026-12-05 00:00:00",
  EndTimeStr: "2026-12-14 23:59:59",
};
const item = (ItemID, ItemName, ItemType, extra = {}) => ({
  ItemID,
  ItemName,
  ItemType,
  ...extra,
});
const activity = (ConfID, ChestItemID, OwnItemID) => ({
  ...dates,
  ConfID,
  ChestItemID,
  OwnItemID,
  SingleMaxOpenNum: 50,
  OpenChestActivityType: 2,
  ExchangItemID: 760770,
  TreasureItemIDs: [OwnItemID, 760770],
  OpenChestGeneralGroupConf: [{ GeneralItemID: OwnItemID }],
});
const tables = {
  "GameItemConfig.sgs": {
    ItemConf: [
      item(202137, "冥赵云礼盒", 3),
      item(202091, "威张辽礼盒", 3),
      item(202070, "星河璀璨宝箱", 3),
      item(4025610, "冥赵云", 4),
      item(4022000, "威张辽", 4),
      item(4011500, "陆凯", 4),
      item(760770, "传世宝玉", 23),
      item(761550, "宝玉碎片", 23),
      item(310168, "传世宝玉*5", 3, {
        AutoUse: 1,
        DropItemPack: [{ ItemID: 760770, Num: 5 }],
      }),
      item(202136, "冥赵云宝玉礼", 3, {
        AutoUse: 1,
        DropItemPack: [{ ItemID: 760770, Num: 4 }],
      }),
    ],
  },
  "HolidayActivityConfig.sgs": {
    ActivityOpenChestBConf: [
      activity(33, 202137, 4025610),
      activity(13, 202091, 4022000),
      { ...activity(2, 202070, 4025610), OpenChestActivityType: 3 },
    ],
  },
};
const catalog = buildDrawCatalog(tables);
const activityTopic = "cmsg.CRespActivityOpenChestB";
const bagTopic = "cmsg.CRespChestOpen";
const loot = (itemID, num = 1, more = {}) => ({ itemID, num, ...more });
const open = (activityID, openNum, rewards, at = when) =>
  describeDraw(
    projectDraw(activityTopic, { activityID, openNum, rewards }),
    at,
    catalog,
  );
const bag = (itemID, num, items, at = when) =>
  describeDraw(projectDraw(bagTopic, { itemID, num, items }), at, catalog);

test("uses the confirmed box count and separates each box and period", () => {
  const a = open(33, 50, [loot(761550, 2)]);
  const b = bag(202137, 3, [loot(761550)]);
  assert.equal(a.pool.key, b.pool.key);
  assert.equal(a.pool.name, "冥赵云礼盒");
  assert.equal(a.pool.configId, 202137);
  assert.notEqual(open(13, 1, [loot(761550)]).pool.key, a.pool.key);
  assert.deepEqual(
    projectDraw(activityTopic, {
      activityID: 33,
      openNum: 50,
      rewards: [loot(761550)],
    }).count,
    50,
  );
  assert.equal(
    projectDraw(bagTopic, { itemID: 202137, num: 3, items: [loot(761550)] })
      .count,
    3,
  );
  const outside = bag(202137, 50, [loot(761550)], after);
  assert.equal(outside.pool.periodStart, null);
  assert.equal(outside.pool.pendingDay, "2026-12-18");
  assert.notEqual(outside.pool.key, a.pool.key);
  assert.equal(outside.items[0].defaultKey, true);
  assert.equal(open(33, 1, [loot(761550)], after), null);
  assert.equal(open(33, 51, [loot(761550)]), null);
});

test("does not mistake purchases, normal boxes, failed opens or reward claims for jade draws", () => {
  assert.equal(open(33, 10, [loot(202137, 10)]), null);
  assert.equal(open(2, 1, [loot(760770)]), null);
  assert.equal(bag(202070, 10, [loot(760770)]), null);
  assert.equal(bag(202136, 1, [loot(760770, 4)]), null);
  for (const body of [
    { errCode: 17, activityID: 33, openNum: 50, rewards: [loot(760770)] },
    { activityID: 33, openNum: 0, rewards: [loot(760770)] },
    { activityID: 33, openNum: 10, rewards: [] },
  ])
    assert.equal(projectDraw(activityTopic, body), null);
  assert.equal(
    projectDraw("cmsg.CRespGetActivityOpenChestBOwnItemReward", {
      activityID: 33,
      items: [loot(760770)],
    }),
    null,
  );
});

test("only flags jade, fragments and this box's general; expands verified auto-use amounts", () => {
  const { pool, items } = open(33, 50, [
    loot(761550, 5),
    loot(310168, 2),
    loot(4025610),
    loot(4022000),
    loot(4011500),
    loot(202136, 1, { replaceItemID: 4025610, replaceItemNum: 1 }),
  ]);
  assert.deepEqual(
    items.map((r) => [r.id, r.quantity, r.defaultKey]),
    [
      [761550, 5, true],
      [760770, 10, true],
      [4025610, 1, true],
      [4022000, 1, false],
      [4011500, 1, false],
      [760770, 4, true],
    ],
  );
  assert.equal(items[1].sourceItemId, 310168);
  const batches = [
    { id: "one", at: when, count: 50, firstDraw: 1, lastDraw: 50, items },
  ];
  const hits = summarizePool({ pool, batches, choices: {} }).keyHits;
  assert.deepEqual(
    hits.map(
      ({
        id,
        quantity,
        compensationQuantity,
        replacedQuantity,
        firstDraw,
        lastDraw,
      }) => [
        id,
        quantity,
        compensationQuantity,
        replacedQuantity,
        firstDraw,
        lastDraw,
      ],
    ),
    [
      [761550, 5, undefined, 0, 1, 50],
      [760770, 14, 4, 0, 1, 50],
      [4025610, 2, undefined, 1, 1, 50],
    ],
  );
  assert.equal(
    summarizePool({ pool, batches, choices: { 4011500: true } }).keyHits.some(
      (r) => r.id === 4011500,
    ),
    true,
  );
});

test("ledger saves one result for a repeated notification and drops non-jade generic callbacks", async (t) => {
  const db = new IDBFactory();
  class EventDispatcher {
    handlers = new Map();
    on(topic, target, cb) {
      this.handlers.set(topic, [target, cb]);
    }
    off(topic) {
      this.handlers.delete(topic);
    }
    event(topic, args) {
      const row = this.handlers.get(topic);
      if (row) row[1].apply(row[0], args);
    }
  }
  class WBMgr extends EventDispatcher {
    AddEventListener() {}
    RemoveEventListener() {}
  }
  const store = new DrawStore(db);
  const service = createDrawLedger({
    win: {
      indexedDB: db,
      setInterval,
      clearInterval,
      crypto: globalThis.crypto,
    },
    page: { Laya: { EventDispatcher } },
    loadCatalog: async () => catalog,
    now: () => when,
  });
  t.after(() => {
    service.destroy();
    store.close();
  });
  await service.ready;
  const events = new WBMgr();
  const send = (name, payload) => events.event(name, [payload, false]);
  const response = {
    Protocol: {
      ProtoData: { activityID: 33, openNum: 50, rewards: [loot(761550)] },
    },
  };
  send(activityTopic, response);
  send(activityTopic, response);
  send(bagTopic, {
    Protocol: { ProtoData: { itemID: 202070, num: 50, items: [loot(760770)] } },
  });
  send(bagTopic, {
    Protocol: { ProtoData: { itemID: 202137, num: 2, items: [loot(761550)] } },
  });
  const pools = await service.listPools();
  assert.equal(pools.length, 1);
  assert.equal(pools[0].totalDraws, 52);
  assert.equal((await service.readPool(pools[0].key)).batches.length, 2);
  assert.equal((await store.pending()).length, 0);
});
