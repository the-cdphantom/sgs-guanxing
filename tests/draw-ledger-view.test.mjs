import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import {
  createDrawLedgerView,
  batchRangeText,
  drawGapText,
  drawRangeText,
  formatDrawTime,
  groupPools,
  poolCategory,
  poolCountText,
} from "../src/ui/draw-ledger-view.mjs";

const now = Date.parse("2026-12-08T10:00:00Z");
const pool = (overrides = {}) => ({
  key: "p1",
  family: "skin",
  activityId: 1,
  configId: 2,
  name: "锦绣·测试",
  periodStart: Date.parse("2026-12-01T00:00:00Z"),
  periodEnd: Date.parse("2026-12-08T00:00:00Z"),
  pendingDay: null,
  totalDraws: 112,
  batchCount: 12,
  firstAt: now - 86400000,
  lastAt: now,
  ...overrides,
});
const batch = (index) => ({
  id: "b" + index,
  poolKey: "p1",
  at: now - index * 60000,
  count: index === 0 ? 1 : 10,
  firstDraw: index === 0 ? 12 : 13 + (index - 1) * 10,
  lastDraw: index === 0 ? 12 : 22 + (index - 1) * 10,
  items: [
    {
      id: 100,
      name: "武将甲",
      quantity: 1,
      defaultKey: true,
      key: index === 0,
    },
    {
      id: 101,
      name: "普通道具",
      quantity: 3,
      defaultKey: false,
      key: false,
    },
  ],
});
const detail = (overrides = {}) => ({
  pool: pool(),
  batches: Array.from({ length: 12 }, (_, i) => batch(i)),
  keyHits: [
    {
      id: 100,
      name: "武将甲",
      quantity: 1,
      batchId: "b0",
      at: now,
      exact: true,
      firstDraw: 12,
      lastDraw: 12,
      drawsSincePrevious: 12,
      replacedQuantity: 0,
    },
    {
      id: 101,
      name: "皮肤乙",
      quantity: 2,
      batchId: "b1",
      at: now,
      exact: false,
      firstDraw: 13,
      lastDraw: 22,
      drawsSincePrevious: null,
      replacedQuantity: 1,
    },
  ],
  itemOptions: [
    { id: 100, name: "武将甲", defaultKey: true, override: null, key: true },
    {
      id: 101,
      name: "普通道具",
      defaultKey: false,
      override: null,
      key: false,
    },
  ],
  ...overrides,
});

function fakeLedger({ pools = [pool()], read = () => detail() } = {}) {
  const listeners = new Set();
  const calls = { read: [], list: 0, key: [], clear: 0, export: 0 };
  let state = {
    capture: "listening",
    revision: 1,
    unrecognized: 0,
    error: null,
  };
  return {
    calls,
    getState: () => state,
    subscribe(fn) {
      listeners.add(fn);
      fn(state);
      return () => listeners.delete(fn);
    },
    async listPools() {
      calls.list++;
      return pools;
    },
    readPool(key) {
      calls.read.push(key);
      return read(key);
    },
    async setKeyItem(key, id, value) {
      calls.key.push([key, id, value]);
      state = { ...state, revision: state.revision + 1 };
      for (const fn of listeners) fn(state);
      return true;
    },
    async exportLedger() {
      calls.export++;
      return { schema: 1, pools: [], batches: [], keyItems: [], pending: [] };
    },
    async clear() {
      calls.clear++;
      pools = [];
      state = { ...state, revision: state.revision + 1 };
      for (const fn of listeners) fn(state);
    },
    setState(fields) {
      state = { ...state, ...fields };
      for (const fn of listeners) fn(state);
    },
  };
}

const wait = (ms = 30) => new Promise((resolve) => setTimeout(resolve, ms));
const containerFor = (dom) => {
  const node = dom.window.document.createElement("div");
  dom.window.document.body.append(node);
  return node;
};

test("存储拒绝访问时状态通知不会反复读取账本，记录变化仍能刷新", async () => {
  const dom = new JSDOM("<!doctype html><body></body>", { pretendToBeVisual: true });
  const ledger = fakeLedger();
  let reads = 0;
  ledger.listPools = async () => {
    if (++reads === 1) ledger.setState({ error: "存储受限" });
    throw new DOMException("存储受限", "SecurityError");
  };
  const view = createDrawLedgerView({ document: dom.window.document, ledger });
  try {
    view.show(containerFor(dom));
    await wait();
    ledger.setState({ capture: "listening" });
    await wait();
    assert.equal(reads, 1);
    ledger.setState({ revision: 2 });
    await wait();
    assert.equal(reads, 2);
  } finally {
    view.destroy();
    dom.window.close();
  }
});

test("抽卡记录按期分组、显示总抽数、关键出货和十连区间", async () => {
  const dom = new JSDOM("<!doctype html><body></body>", {
    runScripts: "outside-only",
    pretendToBeVisual: true,
  });
  const ledger = fakeLedger({
    pools: [
      pool(),
      pool({
        key: "p2",
        name: "祈福·待归期",
        family: "pray",
        periodStart: null,
        periodEnd: null,
        pendingDay: "2026-12-07",
        totalDraws: 3,
        batchCount: 1,
      }),
    ],
  });
  const downloads = [];
  const view = createDrawLedgerView({
    document: dom.window.document,
    ledger,
    download: (name, data, type) => downloads.push({ name, data, type }),
  });
  try {
    view.show(containerFor(dom));
    await wait();
    const root = dom.window.document.querySelector(".draw-ledger");
    assert.ok(root);
    assert.match(root.textContent, /正在记录/);
    assert.match(root.textContent, /锦绣·测试/);
    assert.doesNotMatch(root.textContent, /祈福·待归期/);
    assert.match(root.textContent, /共记录 112 抽/);
    assert.match(root.textContent, /第 12 抽/);
    assert.match(root.textContent, /第 13–22 抽（这次十连内）/);
    assert.match(root.textContent, /距上次同道具 12 抽/);
    assert.match(root.textContent, /其中 1 个重复转换/);
    assert.equal(root.querySelectorAll(".draw-pool").length, 1);
    root.querySelector('[data-draw-category="pending"]').click();
    await wait();
    assert.match(root.textContent, /祈福·待归期/);
    assert.match(root.textContent, /待归期 · 2026-12-07/);
    assert.equal(
      root.querySelector('[data-draw-category="pending"]').getAttribute("aria-selected"),
      "true",
    );
    root.querySelector('[data-draw-category="skin"]').click();
    await wait();
    assert.match(root.textContent, /1 \/ 2 页 · 12 次/);
    assert.equal(root.querySelectorAll(".draw-batch").length, 10);
    root.querySelectorAll(".draw-pager button")[1].click();
    await wait();
    assert.match(root.textContent, /2 \/ 2 页 · 12 次/);
    assert.equal(root.querySelectorAll(".draw-batch").length, 2);
  } finally {
    view.destroy();
    dom.window.close();
  }
});

test("九大类分开、类别下拉与每类上次池子记忆", async () => {
  const dom = new JSDOM("<!doctype html><body></body>", {
    runScripts: "outside-only",
    pretendToBeVisual: true,
  });
  const categories = [
    ["r1", "纳贤一", "recruit", "recruit"],
    ["r2", "纳贤二", "recruit", "recruit"],
    ["g1", "招募一", "general-ticket", "general-recruit"],
    ["s1", "锦绣一", "skin", "skin"],
    ["p1", "祈福一", "pray", "pray"],
    ["w1", "转盘一", "wheel", "wheel"],
    ["j1", "宝玉一", "jade-box", "jade-box"],
    ["rb1", "资源一", "resource-box", "resource-box"],
    ["o1", "其他一", "general", "other"],
  ];
  const pools = categories.map(([key, name, family, category]) =>
    pool({
      key,
      name,
      family,
      category:
        category === "recruit"
          ? "recruit"
          : category === "general-recruit"
            ? "general-recruit"
            : undefined,
      totalDraws: 10,
      batchCount: 1,
    }),
  );
  pools.push(
    pool({
      key: "pending1",
      name: "待归期一",
      family: "pray",
      periodStart: null,
      periodEnd: null,
      pendingDay: "2026-12-07",
      totalDraws: 3,
      batchCount: 1,
    }),
  );
  const byKey = new Map(pools.map((entry) => [entry.key, entry]));
  const ledger = fakeLedger({
    pools,
    read: (key) =>
      Promise.resolve(
        detail({
          pool: byKey.get(key),
          batches: [],
          keyHits: [],
          itemOptions: [],
        }),
      ),
  });
  const view = createDrawLedgerView({
    document: dom.window.document,
    ledger,
    download: () => {},
  });
  try {
    view.show(containerFor(dom));
    await wait();
    const root = dom.window.document.querySelector(".draw-ledger");
    assert.equal(root.querySelectorAll(".draw-categories [data-draw-category]").length, 9);
    assert.match(root.querySelector(".draw-pools").textContent, /纳贤一/);
    root.querySelector('[data-draw-category="recruit"]').click();
    await wait();
    root.querySelectorAll(".draw-pool")[1].click();
    await wait();
    assert.match(root.querySelector(".draw-main").textContent, /纳贤二/);
    root.querySelector('[data-draw-category="recruit"]').dispatchEvent(
      new dom.window.KeyboardEvent("keydown", {
        key: "ArrowRight",
        bubbles: true,
      }),
    );
    await wait();
    assert.equal(
      root
        .querySelector('[data-draw-category="general-recruit"]')
        .getAttribute("aria-selected"),
      "true",
    );
    assert.match(root.querySelector(".draw-main").textContent, /招募一/);
    root.querySelector('[data-draw-category="skin"]').click();
    await wait();
    assert.match(root.querySelector(".draw-main").textContent, /锦绣一/);
    const select = root.querySelector(".draw-category-select");
    select.value = "recruit";
    select.dispatchEvent(new dom.window.Event("change"));
    await wait();
    assert.match(root.querySelector(".draw-main").textContent, /纳贤二/);
    select.value = "pending";
    select.dispatchEvent(new dom.window.Event("change"));
    await wait();
    assert.match(root.querySelector(".draw-pools").textContent, /待归期一/);
    assert.match(root.querySelector(".draw-pools").textContent, /待归期 · 2026-12-07/);
    select.value = "resource-box";
    select.dispatchEvent(new dom.window.Event("change"));
    await wait();
    assert.match(root.querySelector(".draw-pools").textContent, /资源一/);
  } finally {
    view.destroy();
    dom.window.close();
  }
});

test("切到空大类会作废旧池请求并立即结束加载态", async () => {
  const dom = new JSDOM("<!doctype html><body></body>", {
    runScripts: "outside-only",
    pretendToBeVisual: true,
  });
  let resolveSecond;
  const first = pool({ key: "r1", name: "纳贤一" });
  const second = pool({ key: "r2", name: "纳贤二" });
  const ledger = fakeLedger({
    pools: [first, second],
    read: (key) =>
      key === "r2"
        ? new Promise((resolve) => {
            resolveSecond = () => resolve(detail({ pool: second }));
          })
        : Promise.resolve(detail({ pool: first })),
  });
  const view = createDrawLedgerView({
    document: dom.window.document,
    ledger,
    download: () => {},
  });
  try {
    view.show(containerFor(dom));
    await wait();
    const root = dom.window.document.querySelector(".draw-ledger");
    root.querySelectorAll(".draw-pool")[1].click();
    await wait(5);
    root.querySelector('[data-draw-category="pray"]').click();
    await wait(5);
    assert.match(root.querySelector(".draw-pools").textContent, /祈福.*还没有记录/);
    assert.doesNotMatch(root.querySelector(".draw-pools").textContent, /正在读取/);
    assert.equal(root.querySelector('[data-draw="export"]').disabled, false);
    resolveSecond();
    await wait();
    assert.match(root.querySelector(".draw-pools").textContent, /祈福.*还没有记录/);
    assert.doesNotMatch(root.querySelector(".draw-main").textContent, /纳贤二/);
  } finally {
    view.destroy();
    dom.window.close();
  }
});

test("自定义关键道具、导出和二次确认清空", async () => {
  const dom = new JSDOM("<!doctype html><body></body>", {
    runScripts: "outside-only",
    pretendToBeVisual: true,
  });
  const ledger = fakeLedger();
  const downloads = [];
  const view = createDrawLedgerView({
    document: dom.window.document,
    ledger,
    download: (name, data, type) => downloads.push({ name, data, type }),
  });
  try {
    view.show(containerFor(dom));
    await wait();
    const root = dom.window.document.querySelector(".draw-ledger");
    const checkbox = root.querySelector('[data-key-item="101"]');
    checkbox.checked = true;
    checkbox.dispatchEvent(new dom.window.Event("change"));
    await wait();
    assert.deepEqual(ledger.calls.key, [["p1", 101, true]]);
    root.querySelector('[data-draw="export"]').click();
    await wait();
    assert.equal(ledger.calls.export, 1);
    assert.equal(
      downloads[0].name,
      `观星问计-抽卡记录-${formatDrawTime(Date.now()).slice(0, 10)}.json`,
    );
    assert.equal(downloads[0].type, "application/json");
    const clear = root.querySelector('[data-draw="clear"]');
    clear.click();
    await wait();
    assert.equal(ledger.calls.clear, 0);
    assert.match(clear.textContent, /确认清空/);
    clear.click();
    await wait();
    assert.equal(ledger.calls.clear, 1);
    assert.match(root.textContent, /还没有记录/);
  } finally {
    view.destroy();
    dom.window.close();
  }
});

test("同池勾选保留设置展开和流水页，切池取消清空确认", async () => {
  const dom = new JSDOM("<!doctype html><body></body>", {
    runScripts: "outside-only",
    pretendToBeVisual: true,
  });
  const pools = [
    pool(),
    pool({ key: "p2", name: "第二个池子" }),
  ];
  const ledger = fakeLedger({
    pools,
    read: (key) =>
      Promise.resolve(
        detail({
          pool:
            key === "p2"
              ? pool({ key: "p2", name: "第二个池子" })
              : pool(),
        }),
      ),
  });
  const view = createDrawLedgerView({
    document: dom.window.document,
    ledger,
    download: () => {},
  });
  try {
    view.show(containerFor(dom));
    await wait();
    const root = dom.window.document.querySelector(".draw-ledger");
    root.querySelectorAll(".draw-pager button")[1].click();
    await wait();
    assert.match(root.textContent, /2 \/ 2 页/);
    const settings = root.querySelector("details.draw-card");
    settings.open = true;
    settings.dispatchEvent(new dom.window.Event("toggle"));
    assert.equal(settings.open, true);
    const checkbox = root.querySelector('[data-key-item="101"]');
    checkbox.checked = true;
    checkbox.dispatchEvent(new dom.window.Event("change"));
    await wait();
    assert.equal(ledger.calls.key.length, 1);
    // 一次保存只触发一次列表 + 一次详情读取；详情不闪、设置仍展开、页码仍为第二页。
    assert.equal(ledger.calls.list, 2);
    assert.equal(ledger.calls.read.length, 2);
    assert.equal(root.querySelector("details.draw-card").open, true);
    assert.match(root.textContent, /2 \/ 2 页/);
    const clear = root.querySelector('[data-draw="clear"]');
    clear.click();
    await wait();
    assert.match(clear.textContent, /确认清空/);
    const second = [...root.querySelectorAll(".draw-pool")].find((button) =>
      button.textContent.includes("第二个池子"),
    );
    second.click();
    await wait();
    assert.match(clear.textContent, /清空记录/);
    assert.doesNotMatch(clear.textContent, /确认/);
    clear.click();
    await wait();
    assert.match(clear.textContent, /确认清空/);
    root.querySelector('[data-draw="export"]').click();
    await wait();
    assert.match(clear.textContent, /清空记录/);
  } finally {
    view.destroy();
    dom.window.close();
  }
});

test("流水按单条标记高亮，显示数量门槛和返还数量", async () => {
  const dom = new JSDOM("<!doctype html><body></body>", {
    runScripts: "outside-only",
    pretendToBeVisual: true,
  });
  const customPool = pool({ name: "祈福·门槛测试" });
  const customDetail = {
    pool: customPool,
    batches: [
      {
        id: "b1",
        poolKey: "p1",
        at: now,
        count: 10,
        firstDraw: 1,
        lastDraw: 10,
        items: [
          {
            id: 501,
            name: "同心结",
            quantity: 99,
            key: false,
            defaultKey: false,
          },
          {
            id: 501,
            name: "同心结",
            quantity: 100,
            key: true,
            defaultKey: true,
          },
        ],
      },
    ],
    keyHits: [
      {
        id: 501,
        name: "同心结",
        quantity: 199,
        batchId: "b1",
        at: now,
        exact: false,
        firstDraw: 1,
        lastDraw: 10,
        drawsSincePrevious: null,
        replacedQuantity: 0,
        compensationQuantity: 100,
      },
    ],
    itemOptions: [
      {
        id: 501,
        name: "同心结",
        defaultKey: true,
        defaultMinQuantity: 100,
        override: null,
        key: true,
      },
    ],
  };
  const ledger = fakeLedger({
    pools: [customPool],
    read: () => Promise.resolve(customDetail),
  });
  const view = createDrawLedgerView({
    document: dom.window.document,
    ledger,
    download: () => {},
  });
  try {
    view.show(containerFor(dom));
    await wait();
    const root = dom.window.document.querySelector(".draw-ledger");
    const spans = [...root.querySelectorAll(".draw-items > span")].filter(
      (span) => span.textContent.includes("同心结 × 99"),
    );
    assert.ok(spans.length);
    assert.equal(spans[0].classList.contains("key"), false);
    const hundreds = [...root.querySelectorAll(".draw-items > span")].filter(
      (span) => span.textContent.includes("同心结 × 100"),
    );
    assert.ok(hundreds.length);
    assert.equal(hundreds[0].classList.contains("key"), true);
    assert.match(root.textContent, /默认：单条 ≥100 个/);
    assert.doesNotMatch(root.textContent, /默认：单条 ≥1 个/);
    assert.match(root.textContent, /两次 50 不凑一起算/);
    assert.match(root.textContent, /其中 100 个来自返还/);
    const checkbox = root.querySelector('[data-key-item="501"]');
    checkbox.checked = false;
    checkbox.dispatchEvent(new dom.window.Event("change"));
    await wait();
    const restore = root.querySelector('[data-restore-key="501"]');
    assert.ok(restore);
    restore.click();
    await wait();
    assert.deepEqual(ledger.calls.key.at(-1), ["p1", 501, null]);
  } finally {
    view.destroy();
    dom.window.close();
  }
});

test("宝玉盒子按盒显示连开区间和开盒流水", async () => {
  const dom = new JSDOM("<!doctype html><body></body>", {
    runScripts: "outside-only",
    pretendToBeVisual: true,
  });
  const jadePool = pool({
    key: "jade",
    family: "jade-box",
    configId: 202137,
    name: "冥赵云礼盒",
    totalDraws: 51,
    batchCount: 2,
  });
  const jadeDetail = {
    pool: jadePool,
    batches: [
      {
        id: "j1",
        poolKey: "jade",
        at: now - 1000,
        count: 1,
        firstDraw: 1,
        lastDraw: 1,
        items: [
          {
            id: 760770,
            name: "传世宝玉",
            quantity: 1,
            key: true,
            defaultKey: true,
          },
        ],
      },
      {
        id: "j2",
        poolKey: "jade",
        at: now,
        count: 50,
        firstDraw: 2,
        lastDraw: 51,
        items: [
          {
            id: 202137,
            name: "冥赵云",
            quantity: 1,
            key: true,
            defaultKey: true,
          },
          { id: 761550, name: "宝玉碎片", quantity: 10, key: false },
          { id: 761550, name: "宝玉碎片", quantity: 22, key: false },
        ],
      },
    ],
    keyHits: [
      {
        id: 202137,
        name: "冥赵云",
        quantity: 1,
        batchId: "j2",
        at: now,
        exact: false,
        firstDraw: 2,
        lastDraw: 51,
        drawsSincePrevious: null,
        replacedQuantity: 0,
      },
    ],
    itemOptions: [
      {
        id: 202137,
        name: "冥赵云",
        defaultKey: true,
        override: null,
        key: true,
      },
    ],
  };
  const ledger = fakeLedger({
    pools: [jadePool],
    read: () => Promise.resolve(jadeDetail),
  });
  const view = createDrawLedgerView({
    document: dom.window.document,
    ledger,
    download: () => {},
  });
  try {
    view.show(containerFor(dom));
    await wait();
    const root = dom.window.document.querySelector(".draw-ledger");
    assert.match(root.textContent, /宝玉盒子/);
    assert.match(root.textContent, /共开 51 盒/);
    assert.match(root.textContent, /共开盒数/);
    assert.match(root.textContent, /开盒次数/);
    assert.match(root.textContent, /第 2–51 盒（本次连开内）/);
    assert.match(root.textContent, /开盒流水/);
    assert.match(root.textContent, /第 1 盒/);
    assert.match(root.textContent, /第 2–51 盒/);
    assert.doesNotMatch(root.textContent, /第 2–51 抽/);
    const itemText = [...root.querySelectorAll(".draw-batch .draw-items")]
      .map((node) => node.textContent)
      .find((text) => text.includes("宝玉碎片"));
    assert.match(itemText, /宝玉碎片 × 32/);
    assert.equal((itemText.match(/宝玉碎片/g) || []).length, 1);
  } finally {
    view.destroy();
    dom.window.close();
  }
});

test("纳贤恢复主推武将和关键道具，不显示将符", async () => {
  const dom = new JSDOM("<!doctype html><body></body>", {
    runScripts: "outside-only",
    pretendToBeVisual: true,
  });
  const recruitPool = pool({
    key: "naxian",
    family: "recruit",
    category: "recruit",
    name: "招贤纳士",
    totalDraws: 20,
    batchCount: 1,
  });
  const detail = {
    pool: recruitPool,
    batches: [
      {
        id: "n1",
        poolKey: "naxian",
        at: now,
        count: 10,
        firstDraw: 1,
        lastDraw: 10,
        items: [{ id: 201, name: "主推武将", quantity: 1, key: true }],
      },
    ],
    keyHits: [
      {
        id: 201,
        name: "主推武将",
        quantity: 1,
        firstDraw: 1,
        lastDraw: 10,
        exact: false,
        replacedQuantity: 0,
        compensationQuantity: 0,
      },
    ],
    itemOptions: [
      { id: 201, name: "主推武将", key: true, defaultKey: true },
    ],
  };
  const ledger = fakeLedger({
    pools: [recruitPool],
    read: () => Promise.resolve(detail),
  });
  const view = createDrawLedgerView({
    document: dom.window.document,
    ledger,
    download: () => {},
  });
  try {
    view.show(containerFor(dom));
    await wait();
    const root = dom.window.document.querySelector(".draw-ledger");
    assert.match(root.textContent, /主推武将/);
    assert.match(root.textContent, /关键道具出货/);
    assert.match(root.textContent, /关键道具设置/);
    assert.doesNotMatch(root.textContent, /转换将符|平均每抽将符/);
  } finally {
    view.destroy();
    dom.window.close();
  }
});

test("武将招募只显示总抽数、转换将符和平均每抽将符", async () => {
  const dom = new JSDOM("<!doctype html><body></body>", {
    runScripts: "outside-only",
    pretendToBeVisual: true,
  });
  const recruitPool = pool({
    key: "ticket",
    family: "general-ticket",
    category: "recruit",
    name: "武将招募",
    totalDraws: 20,
    batchCount: 2,
  });
  const recruitDetail = {
    pool: recruitPool,
    batches: [
      {
        id: "t1",
        poolKey: "ticket",
        at: now,
        count: 10,
        firstDraw: 1,
        lastDraw: 10,
        items: [],
        convertedTokens: 12,
      },
      {
        id: "t2",
        poolKey: "ticket",
        at: now - 1000,
        count: 10,
        firstDraw: 11,
        lastDraw: 20,
        items: [],
        convertedTokens: 0,
      },
    ],
    keyHits: [],
    itemOptions: [],
    recruitStats: { draws: 20, convertedTokens: 12, tokensPerDraw: 0.6 },
  };
  const ledger = fakeLedger({
    pools: [recruitPool],
    read: () => Promise.resolve(recruitDetail),
  });
  const view = createDrawLedgerView({
    document: dom.window.document,
    ledger,
    download: () => {},
  });
  try {
    view.show(containerFor(dom));
    await wait();
    const root = dom.window.document.querySelector(".draw-ledger");
    assert.match(root.textContent, /总抽数/);
    assert.match(root.textContent, /转换将符/);
    assert.match(root.textContent, /平均每抽将符/);
    assert.match(root.textContent, /0\.6/);
    assert.match(root.textContent, /招募流水/);
    assert.match(root.textContent, /转换将符 × 12/);
    assert.match(root.textContent, /没转出将符/);
    assert.doesNotMatch(root.textContent, /关键道具设置|关键道具出货/);
    assert.doesNotMatch(root.textContent, /普通道具 ×/);
  } finally {
    view.destroy();
    dom.window.close();
  }
});

test("没有活动时间的常驻将星寻访仍归招募，不进入待归期", async () => {
  const dom = new JSDOM("<!doctype html><body></body>", {
    runScripts: "outside-only",
    pretendToBeVisual: true,
  });
  const starPool = pool({
    key: "star",
    family: "general-star",
    category: "general-recruit",
    name: "将星寻访",
    periodStart: null,
    periodEnd: null,
    pendingDay: null,
    totalDraws: 10,
    batchCount: 1,
  });
  const ledger = fakeLedger({
    pools: [starPool],
    read: () =>
      Promise.resolve({
        pool: starPool,
        batches: [],
        keyHits: [],
        itemOptions: [],
        recruitStats: {
          draws: 10,
          convertedTokens: 3,
          tokensPerDraw: 0.3,
        },
      }),
  });
  const view = createDrawLedgerView({
    document: dom.window.document,
    ledger,
    download: () => {},
  });
  try {
    view.show(containerFor(dom));
    await wait();
    const root = dom.window.document.querySelector(".draw-ledger");
    assert.equal(
      root
        .querySelector('[data-draw-category="general-recruit"]')
        .getAttribute("aria-selected"),
      "true",
    );
    assert.match(root.textContent, /将星寻访/);
    assert.match(root.textContent, /平均每抽将符/);
    assert.match(root.textContent, /0\.3/);
    assert.notEqual(
      root.querySelector('[data-draw-category="pending"]').getAttribute("aria-selected"),
      "true",
    );
  } finally {
    view.destroy();
    dom.window.close();
  }
});

test("三国资源宝箱显示开箱数、物品数量和样本概率", async () => {
  const dom = new JSDOM("<!doctype html><body></body>", {
    runScripts: "outside-only",
    pretendToBeVisual: true,
  });
  const boxPool = pool({
    key: "resource",
    family: "resource-box",
    name: "三国资源宝箱",
    totalDraws: 10,
    batchCount: 2,
  });
  const boxDetail = {
    pool: boxPool,
    batches: [
      {
        id: "r1",
        poolKey: "resource",
        at: now,
        count: 4,
        firstDraw: 1,
        lastDraw: 4,
        items: [
          {
            id: 1,
            name: "银两",
            quantity: 200,
            resourceUnit: 50,
            key: false,
          },
        ],
      },
      {
        id: "r2",
        poolKey: "resource",
        at: now - 1000,
        count: 6,
        firstDraw: 5,
        lastDraw: 10,
        items: [
          {
            id: 1,
            name: "银两",
            quantity: 300,
            resourceUnit: 50,
            key: false,
          },
          {
            id: 2,
            name: "功勋",
            quantity: 6,
            resourceUnit: 1,
            key: false,
          },
        ],
      },
    ],
    keyHits: [],
    itemOptions: [],
    resourceBoxStats: {
      opened: 10,
      sample: 8,
      excluded: 2,
      items: [
        { id: 1, name: "银两", quantity: 500, hits: 8, rate: 1 },
        { id: 2, name: "功勋", quantity: 6, hits: 0, rate: null },
      ],
    },
  };
  const ledger = fakeLedger({
    pools: [boxPool],
    read: () => Promise.resolve(boxDetail),
  });
  const view = createDrawLedgerView({
    document: dom.window.document,
    ledger,
    download: () => {},
  });
  try {
    view.show(containerFor(dom));
    await wait();
    const root = dom.window.document.querySelector(".draw-ledger");
    assert.match(root.textContent, /总开箱数/);
    assert.match(root.textContent, /有效样本箱数/);
    assert.match(root.textContent, /各物品开出情况/);
    assert.match(root.textContent, /银两/);
    assert.match(root.textContent, /功勋/);
    assert.match(root.textContent, /100\.0%/);
    assert.match(root.textContent, /样本不足/);
    assert.match(root.textContent, /开箱流水/);
    assert.match(root.textContent, /第 1–4 箱/);
    assert.match(root.textContent, /第 5–10 箱/);
    assert.doesNotMatch(root.textContent, /关键道具设置/);
  } finally {
    view.destroy();
    dom.window.close();
  }
});

test("切换池子时丢弃旧请求，状态和待归期文案准确", async () => {
  const dom = new JSDOM("<!doctype html><body></body>", {
    runScripts: "outside-only",
    pretendToBeVisual: true,
  });
  let resolveFirst;
  const first = new Promise((resolve) => {
    resolveFirst = resolve;
  });
  const ledger = fakeLedger({
    pools: [pool(), pool({ key: "p2", name: "第二个池子" })],
    read: (key) =>
      key === "p1"
        ? first
        : Promise.resolve(
            detail({ pool: pool({ key: "p2", name: "第二个池子" }) }),
          ),
  });
  const view = createDrawLedgerView({
    document: dom.window.document,
    ledger,
    download: () => {},
  });
  try {
    view.show(containerFor(dom));
    await wait();
    const root = dom.window.document.querySelector(".draw-ledger");
    const second = [...root.querySelectorAll(".draw-pool")].find((button) =>
      button.textContent.includes("第二个池子"),
    );
    second.click();
    await wait();
    assert.match(root.textContent, /第二个池子/);
    resolveFirst(detail());
    await wait();
    assert.match(root.querySelector(".draw-main").textContent, /第二个池子/);
    assert.doesNotMatch(root.querySelector(".draw-main").textContent, /锦绣·测试/);
  } finally {
    view.destroy();
    dom.window.close();
  }
});

test("文本数据不拼 HTML，未知池提示和状态可更新", async () => {
  const dom = new JSDOM("<!doctype html><body></body>", {
    runScripts: "outside-only",
    pretendToBeVisual: true,
  });
  const ledger = fakeLedger({
    pools: [pool({ name: "<img src=x onerror=alert(1)>" })],
  });
  const view = createDrawLedgerView({
    document: dom.window.document,
    ledger,
    download: () => {},
  });
  try {
    view.show(containerFor(dom));
    await wait();
    const root = dom.window.document.querySelector(".draw-ledger");
    assert.equal(root.querySelectorAll("img").length, 0);
    assert.match(root.textContent, /<img src=x onerror=alert\(1\)>/);
    ledger.setState({ unrecognized: 2, capture: "unsupported" });
    await wait();
    assert.match(root.textContent, /有 2 笔发奖没认出来/);
    assert.match(root.textContent, /还没连上游戏/);
    ledger.setState({ error: "本地存储不可用" });
    await wait();
    assert.match(root.textContent, /本地存储不可用/);
  } finally {
    view.destroy();
    dom.window.close();
  }
});

test("纯函数：十连区间、间隔和按期分组", () => {
  assert.equal(
    drawRangeText({ exact: true, firstDraw: 12, lastDraw: 12 }),
    "第 12 抽",
  );
  assert.equal(
    drawRangeText({ exact: false, firstDraw: 13, lastDraw: 22 }),
    "第 13–22 抽（这次十连内）",
  );
  assert.equal(drawGapText({ drawsSincePrevious: 8 }), "距上次同道具 8 抽");
  assert.equal(drawGapText({ drawsSincePrevious: null }), "");
  assert.equal(
    drawRangeText(
      { exact: false, firstDraw: 2, lastDraw: 51 },
      "jade-box",
    ),
    "第 2–51 盒（本次连开内）",
  );
  assert.equal(
    drawGapText({ drawsSincePrevious: 3 }, "jade-box"),
    "距上次同道具 3 盒",
  );
  assert.equal(
    batchRangeText({ firstDraw: 2, lastDraw: 51 }, "jade-box"),
    "第 2–51 盒",
  );
  assert.equal(poolCountText({ family: "jade-box" }, 50), "共开 50 盒");
  assert.equal(poolCountText({ family: "resource-box" }, 50), "共开 50 箱");
  assert.equal(poolCountText({ family: "recruit" }, 50), "共记录 50 抽");
  assert.equal(
    poolCategory({
      family: "resource-box",
      periodStart: null,
      month: "2026-12",
    }),
    "resource-box",
  );
  assert.equal(
    poolCategory({
      family: "general-ticket",
      periodStart: null,
      month: "2026-12",
    }),
    "general-recruit",
  );
  assert.equal(
    poolCategory({ family: "general-star", periodStart: null }),
    "general-recruit",
  );
  assert.equal(
    groupPools([
      {
        key: "m",
        family: "resource-box",
        periodStart: Date.parse("2026-12-01T00:00:00Z"),
        periodEnd: Date.parse("2026-12-31T00:00:00Z"),
        month: "2026-12",
        lastAt: 1,
      },
    ])[0].label,
    "按月 · 2026-12",
  );
  assert.equal(
    drawRangeText({ exact: false, firstDraw: 2, lastDraw: 5 }, "resource-box"),
    "第 2–5 箱（本次连开内）",
  );
  const groups = groupPools([pool(), pool({ key: "p2", pendingDay: "2026-12-07", periodStart: null, periodEnd: null })]);
  assert.equal(groups.length, 2);
  assert.equal(groups[0].pending, false);
  assert.equal(groups.at(-1).pending, true);
  assert.equal(formatDrawTime(Date.parse("2026-12-08T00:00:00Z")).slice(0, 10), "2026-12-08");
});
