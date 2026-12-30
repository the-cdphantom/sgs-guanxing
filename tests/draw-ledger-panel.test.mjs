import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { mount } from "../src/ui/panel.mjs";

function services({ ledger } = {}) {
  const view = {
    settings: { url: "", auto: false, scanOnOpen: false, minutes: 30 },
    busy: false,
    record: null,
    report: null,
    source: "",
    status: "已载入缓存",
    error: false,
  };
  return {
    getState: () => view,
    subscribe(listener) {
      listener(view);
      return () => {};
    },
    scan: async () => null,
    loadCached: async () => null,
    importSnapshot: async () => {},
    loadChanges: async () => null,
    diagnostics: () => ({}),
    preferences: { get: async () => null, set: async () => {} },
    ...(ledger ? { drawLedger: ledger } : {}),
  };
}

function fakeLedger() {
  const pool = {
    key: "p1",
    family: "skin",
    activityId: 1,
    configId: 2,
    name: "锦绣·面板测试",
    periodStart: Date.parse("2026-12-01T00:00:00Z"),
    periodEnd: Date.parse("2026-12-08T00:00:00Z"),
    pendingDay: null,
    totalDraws: 10,
    batchCount: 1,
    firstAt: Date.parse("2026-12-05T00:00:00Z"),
    lastAt: Date.parse("2026-12-06T00:00:00Z"),
  };
  const listeners = new Set();
  return {
    getState: () => ({
      capture: "listening",
      revision: 1,
      unrecognized: 0,
      error: null,
    }),
    subscribe(fn) {
      listeners.add(fn);
      fn(this.getState());
      return () => listeners.delete(fn);
    },
    async listPools() {
      return [pool];
    },
    async readPool() {
      return {
        pool,
        batches: [
          {
            id: "b1",
            poolKey: "p1",
            at: pool.lastAt,
            count: 10,
            firstDraw: 1,
            lastDraw: 10,
            items: [
              {
                id: 100,
                name: "武将甲",
                quantity: 1,
                defaultKey: true,
                key: true,
              },
            ],
          },
        ],
        keyHits: [
          {
            id: 100,
            name: "武将甲",
            quantity: 1,
            batchId: "b1",
            at: pool.lastAt,
            exact: false,
            firstDraw: 1,
            lastDraw: 10,
            drawsSincePrevious: null,
            replacedQuantity: 0,
          },
        ],
        itemOptions: [
          {
            id: 100,
            name: "武将甲",
            defaultKey: true,
            override: null,
            key: true,
          },
        ],
      };
    },
    async setKeyItem() {
      return true;
    },
    async exportLedger() {
      return { schema: 1, pools: [], batches: [] };
    },
    async clear() {},
  };
}

test("主面板新增抽卡记录页签并加载本机账本", async () => {
  const dom = new JSDOM("<!doctype html><body></body>", {
    url: "https://web.sanguosha.com/10/pc/index.html",
    runScripts: "outside-only",
    pretendToBeVisual: true,
  });
  const panel = mount({
    document: dom.window.document,
    services: services({ ledger: fakeLedger() }),
  });
  try {
    panel.show();
    const ui = dom.window.document.querySelector("#yjcm-stargazer-root").shadowRoot;
    const tab = ui.querySelector(".tab");
    assert.ok([...tab.options].some((option) => option.value === "draws"));
    const scope = ui.querySelector('.scope-tabs [data-scope="draws"]');
    assert.ok(scope);
    scope.click();
    await new Promise((resolve) => setTimeout(resolve, 50));
    assert.equal(scope.getAttribute("aria-pressed"), "true");
    assert.equal(tab.value, "draws");
    const content = ui.querySelector(".content");
    assert.match(content.textContent, /锦绣·面板测试/);
    assert.match(content.textContent, /共记录 10 抽/);
    assert.match(content.textContent, /第 1–10 抽（这次十连内）/);
    assert.equal(ui.querySelector(".period-line").textContent, "抽卡记录（仅存本机）");
    assert.equal(ui.querySelector('[data-act="next"]').disabled, true);
  } finally {
    panel.destroy();
    dom.window.close();
  }
});

test("没有接通账本时抽卡记录页签给出明确提示", async () => {
  const dom = new JSDOM("<!doctype html><body></body>", {
    url: "https://web.sanguosha.com/10/pc/index.html",
    runScripts: "outside-only",
    pretendToBeVisual: true,
  });
  const panel = mount({ document: dom.window.document, services: services() });
  try {
    panel.show();
    const ui = dom.window.document.querySelector("#yjcm-stargazer-root").shadowRoot;
    const tab = ui.querySelector(".tab");
    tab.value = "draws";
    tab.dispatchEvent(new dom.window.Event("change"));
    assert.match(ui.querySelector(".content").textContent, /没有接通抽卡记录/);
  } finally {
    panel.destroy();
    dom.window.close();
  }
});

test("收起主面板后新抽卡通知不读取账本或图鉴，重新打开才刷新", async () => {
  const dom = new JSDOM("<!doctype html><body></body>", {
    url: "https://web.sanguosha.com/10/pc/index.html",
    pretendToBeVisual: true,
  });
  const ledger = fakeLedger();
  let notify, reads = 0, artReads = 0;
  ledger.subscribe = fn => { notify = fn; fn(ledger.getState()); return () => {}; };
  const list = ledger.listPools;
  ledger.listPools = async () => { reads++; return list(); };
  ledger.getArtwork = async () => { artReads++; return {}; };
  const panel = mount({ document: dom.window.document, services: services({ ledger }) });
  const tick = () => new Promise(resolve => setTimeout(resolve, 30));
  try {
    panel.show();
    const ui = dom.window.document.querySelector("#yjcm-stargazer-root").shadowRoot;
    ui.querySelector('[data-scope="draws"]').click();
    await tick();
    assert.equal(reads, 1);
    assert.equal(artReads, 1);
    panel.hide();
    notify({ ...ledger.getState(), revision: 2 });
    await tick();
    assert.equal(reads, 1);
    assert.equal(artReads, 1);
    panel.show();
    await tick();
    assert.equal(reads, 2);
    assert.equal(artReads, 2);
  } finally {
    panel.destroy();
    dom.window.close();
  }
});
