import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { createDrawShare } from "../src/ui/draw-share-card.mjs";

const now = Date.parse("2026-12-08T10:00:00Z");
const pool = {
  key: "recruit-share",
  family: "recruit",
  name: "招贤纳士",
  periodStart: Date.parse("2026-12-01T00:00:00Z"),
  periodEnd: Date.parse("2026-12-08T00:00:00Z"),
  totalDraws: 6,
  batchCount: 1,
};
const detail = {
  pool,
  batches: [{ id: "b1", firstDraw: 1, lastDraw: 6, count: 6, items: [] }],
  keyHits: [
    {
      id: 2001,
      name: "谋许攸",
      quantity: 1,
      exact: true,
      firstDraw: 6,
      lastDraw: 6,
    },
  ],
};

function setup(overrides = {}) {
  const sharePool = overrides.pool || pool;
  const shareDetail = overrides.detail || detail;
  const sharePools = overrides.pools || [sharePool];
  const dom = new JSDOM("<!doctype html><body><div id=host></div></body>", {
    url: "https://web.sanguosha.com/10/pc/index.html",
    runScripts: "outside-only",
    pretendToBeVisual: true,
  });
  const ctx = new Proxy(
    {
      measureText: (text) => ({ width: String(text).length * 12 }),
      setTransform() {},
      clearRect() {},
      fillRect() {},
      beginPath() {},
      moveTo() {},
      arcTo() {},
      closePath() {},
      fill() {},
      stroke() {},
      fillText() {},
    },
    {
      get(target, key) {
        if (key in target) return target[key];
        return () => {};
      },
      set(target, key, value) {
        target[key] = value;
        return true;
      },
    },
  );
  dom.window.HTMLCanvasElement.prototype.getContext = () => ctx;
  const ledger = {
    readPool: overrides.readPool || (async () => shareDetail),
  };
  const host = dom.window.document.querySelector("#host");
  const share = createDrawShare({
    document: dom.window.document,
    container: host,
    ledger,
    pools: sharePools,
  });
  return { dom, host, share };
}

test("分享弹窗默认浅色、单池卡与自定义署名", async () => {
  const { dom, host, share } = setup();
  try {
    await share.open({ detail, selectedPool: pool, poolList: [pool] });
    const overlay = host.querySelector(".draw-share-overlay");
    assert.equal(overlay.hidden, false);
    assert.equal(host.querySelector("[data-share-theme]").value, "light");
    assert.equal(host.querySelector("[data-share-pack]").value, "classic");
    assert.equal(host.querySelector("[data-share-pack]").disabled, false);
    assert.equal(host.querySelector("[data-share-date]").checked, false);
    assert.equal(host.querySelector("[data-share-save]").disabled, false);
    assert.equal(host.querySelector('[data-share-mode="single"]').getAttribute("aria-pressed"), "true");
    assert.equal(host.querySelector("[data-share-name]").value, "");
    assert.match(host.querySelector(".draw-share-status").textContent, /预览已生成/);
    const input = host.querySelector("[data-share-name]");
    input.value = "观星主公";
    input.dispatchEvent(new dom.window.Event("change", { bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve, 10));
    assert.equal(host.querySelector("[data-share-name]").value, "观星主公");
  } finally {
    share.destroy();
    dom.window.close();
  }
});

test("非四类池禁用单池分享", async () => {
  const blocked = {
    ...pool,
    key: "general-share",
    family: "general-ticket",
    category: "general-recruit",
    name: "武将招募",
    periodStart: null,
    periodEnd: null,
    pendingDay: null,
  };
  const blockedDetail = { ...detail, pool: blocked, keyHits: [] };
  const { dom, host, share } = setup({
    pool: blocked,
    detail: blockedDetail,
    pools: [blocked],
  });
  try {
    await share.open({
      detail: blockedDetail,
      selectedPool: blocked,
      poolList: [blocked],
    });
    assert.equal(host.querySelector("[data-share-pack]").disabled, true);
    assert.equal(host.querySelector("[data-share-save]").disabled, true);
    assert.equal(host.querySelector("[data-share-copy]").disabled, true);
    assert.equal(share.state.rendered, null);
  } finally {
    share.destroy();
    dom.window.close();
  }
});

test("异步周期结果不会覆盖后切换的单池卡", async () => {
  const secondPool = {
    ...pool,
    key: "skin-share",
    family: "skin",
    name: "锦绣霓裳",
    totalDraws: 6,
  };
  let resolveOld;
  const oldRead = new Promise((resolve) => {
    resolveOld = resolve;
  });
  const { dom, host, share } = setup({
    readPool: (key) => (key === pool.key ? oldRead : Promise.resolve(detail)),
  });
  try {
    const first = share.open({
      detail,
      selectedPool: pool,
      poolList: [pool, secondPool],
      initialMode: "period",
    });
    await share.open({
      detail,
      selectedPool: pool,
      poolList: [pool, secondPool],
      initialMode: "single",
    });
    resolveOld(detail);
    await first;
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(share.state.mode, "single");
    assert.equal(share.state.rendered?.kind, "single");
    assert.match(host.querySelector(".draw-share-status").textContent, /预览已生成/);
  } finally {
    share.destroy();
    dom.window.close();
  }
});

test("分享弹窗没有服务时安全跳过", () => {
  assert.equal(
    createDrawShare({
      document: {},
      container: null,
      ledger: null,
    }),
    null,
  );
});
