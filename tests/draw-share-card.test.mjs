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
    art: overrides.art,
    getArtwork: overrides.getArtwork,
    rankLedger: overrides.rankLedger,
  });
  return { dom, host, share, ctx };
}

test("战绩图使用真实目录图像并能关闭图鉴，保留九字称号与落款", async () => {
  const icon = "res/assets/runtime/general/head/test.png";
  const preview = "res/assets/runtime/general/big/static/test.png";
  const img = { naturalWidth: 120, naturalHeight: 180 };
  const drawn = [], labels = [];
  const latePool = { ...pool, totalDraws: 20 };
  const lateDetail = { ...detail, pool: latePool,
    batches: [{ id: "b1", firstDraw: 1, lastDraw: 20, count: 20, items: [] }],
    keyHits: [{ ...detail.keyHits[0], firstDraw: 20, lastDraw: 20 }] };
  const { dom, host, share, ctx } = setup({
    pool: latePool, detail: lateDetail,
    art: { load: async () => img },
    getArtwork: () => ({ 2001: { icon, preview } }),
  });
  try {
    ctx.drawImage = (...args) => drawn.push(args);
    ctx.fillText = (...args) => labels.push(args);
    await share.open({ detail: lateDetail, selectedPool: latePool, poolList: [latePool] });
    assert.ok(drawn.length > 0);
    assert.ok(labels.some(([text]) => text === "观星问计·作者CDphantom"));
    assert.ok(!labels.some(([text]) => /纯本机离线|不自动读取/.test(text)));
    host.querySelector('[data-pack-choice="empire"]').click();
    await new Promise(resolve => setTimeout(resolve, 20));
    assert.ok(labels.some(([text]) => text === "狗托可是帝王之征啊"));
    const nameInput = host.querySelector("[data-share-name]");
    nameInput.value = "😀".repeat(20);
    nameInput.dispatchEvent(new dom.window.Event("input"));
    assert.equal([...nameInput.value].length, 16);
    const checkbox = host.querySelector("[data-share-art]");
    checkbox.checked = false;
    drawn.length = 0;
    checkbox.dispatchEvent(new dom.window.Event("change", { bubbles: true }));
    await new Promise(resolve => setTimeout(resolve, 20));
    assert.equal(drawn.length, 0);
    assert.equal(host.querySelector("[data-share-save]").disabled, false);
  } finally {
    share.destroy();
    dom.window.close();
  }
});

test("单池图、图鉴深度条和本期总结使用当前池的真实100/120保底", async () => {
  for (const pityThreshold of [100, 120, undefined]) {
    const p = { ...pool, totalDraws: 100, pityThreshold, keyRules: { prizes: [2001] } };
    const d = { ...detail, pool: p, keyHits: [{ ...detail.keyHits[0], firstDraw: 100, lastDraw: 100 }] };
    const { dom, share, ctx } = setup({ pool: p, detail: d });
    const labels = [];
    ctx.fillText = value => labels.push(String(value));
    try {
      await share.open({ detail: d, selectedPool: p, poolList: [p] });
      assert.ok(labels.some(text => text.includes(pityThreshold ? pityThreshold+" 抽保底" : "保底待核实")));
      assert.ok(labels.some(text => text.includes(pityThreshold ? "100/"+pityThreshold+" 抽 · 保底参考" : "记录进度")));
      assert.ok(labels.includes(pityThreshold === 120 ? "省 20 抽" : pityThreshold === 100 ? "已达保底线" : "待核实"));
      labels.length = 0;
      await share.open({ detail: d, selectedPool: p, poolList: [p], initialMode: "period" });
      assert.ok(labels.some(text => text.includes(pityThreshold ? pityThreshold+" 抽保底" : "保底待核实")));
    } finally {
      share.destroy();
      dom.window.close();
    }
  }
});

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

test("本期总结接入帅点记录，支持无抽卡池与账号切换清空旧预览", async () => {
  const start = Date.parse("2026-12-01T00:00:00Z");
  const end = Date.parse("2026-12-08T00:00:00Z");
  const key = `period:${start}:${end}`;
  const listeners = new Set();
  let epoch = 1;
  let title = "冬至活动";
  let first = 100;
  let latest = 150;
  const rankLeather = {
    getState: () => ({ accountEpoch: epoch }),
    subscribe(fn) {
      listeners.add(fn);
      fn({ accountEpoch: epoch });
      return () => listeners.delete(fn);
    },
    async listSharePeriods() {
      return [{ key, start, end, title, kind: "period" }];
    },
    async readPeriodSummary(requested) {
      if (requested !== key) return null;
      return {
        firstScore: first,
        latestScore: latest,
        firstAt: start + 1000,
        lastAt: end - 1000,
        net: latest - first,
        categories: [{ type: 1, change: latest - first }],
        crossPeriod: null,
        sameSession: true,
        startsAtBoundary: true,
        endsAtBoundary: true,
        coverage: "覆盖期初期末",
      };
    },
  };
  const { dom, host, share, ctx } = setup({
    pools: [],
    rankLedger: rankLeather,
  });
  const labels = [];
  ctx.fillText = (...args) => labels.push(args);
  try {
    await share.open({ detail: null, selectedPool: null, poolList: [], initialMode: "period" });
    assert.equal(share.state.mode, "period");
    assert.equal(share.state.summary.rankSummary.firstScore, 100);
    assert.equal(share.state.summary.rankSummary.latestScore, 150);
    assert.doesNotMatch(share.state.summary.textSummary,/总览|概率|资源宝箱/);
    assert.ok(!labels.some(([text])=>/暂无可定级|没有其他活动|统计池数/.test(text)));
    assert.ok(labels.some(([text]) => text === "帅点记录"));
    assert.ok(labels.some(([text]) => text.includes("帅点 首次")));
    assert.ok(labels.some(([text]) => text.includes("+50")));
    assert.equal(host.querySelectorAll("[data-share-period] option").length, 1);

    epoch = 2;
    title = "新号活动";
    first = 200;
    latest = 240;
    labels.length = 0;
    for (const fn of listeners) fn({ accountEpoch: epoch });
    await new Promise((resolve) => setTimeout(resolve, 30));
    assert.equal(share.state.summary.rankSummary.firstScore, 200);
    assert.equal(share.state.summary.rankSummary.latestScore, 240);
    assert.ok(labels.some(([text]) => text === "200 → 240"));
    assert.equal(share.state.statusError, false);
  } finally {
    share.destroy();
    dom.window.close();
  }
});

test("加载期次期间关闭弹窗不会重新打开，连续切号时旧期次不会覆盖新号", async () => {
  const oldStart = Date.parse("2026-12-01T00:00:00Z");
  const oldEnd = Date.parse("2026-12-05T00:00:00Z");
  const newStart = Date.parse("2026-12-10T00:00:00Z");
  const newEnd = Date.parse("2026-12-15T00:00:00Z");
  const pending = [];
  const listeners = new Set();
  let epoch = 1;
  const rankLedger = {
    getState: () => ({ accountEpoch: epoch }),
    subscribe(fn) {
      listeners.add(fn);
      fn({ accountEpoch: epoch });
      return () => listeners.delete(fn);
    },
    listSharePeriods() {
      return new Promise((resolve) => pending.push(resolve));
    },
    async readPeriodSummary(key) {
      const newer = key === `period:${newStart}:${newEnd}`;
      return {
        firstScore: newer ? 200 : 100,
        latestScore: newer ? 260 : 150,
        firstAt: (newer ? newStart : oldStart) + 1000,
        lastAt: (newer ? newEnd : oldEnd) - 1000,
        net: newer ? 60 : 50,
        categories: [{ type: 1, change: newer ? 60 : 50 }],
        crossPeriod: null,
        sameSession: true,
        startsAtBoundary: true,
        endsAtBoundary: true,
        coverage: "覆盖期初期末",
      };
    },
  };
  const { dom, host, share } = setup({ pools: [], rankLedger });
  const oldPeriod = { key: `period:${oldStart}:${oldEnd}`, start: oldStart, end: oldEnd, title: "旧号活动", kind: "period" };
  const newPeriod = { key: `period:${newStart}:${newEnd}`, start: newStart, end: newEnd, title: "新号活动", kind: "period" };
  try {
    const opening = share.open({ detail: null, selectedPool: null, poolList: [], initialMode: "period" });
    assert.equal(pending.length, 1);
    share.close();
    pending[0]([oldPeriod]);
    await opening;
    assert.equal(host.querySelector(".draw-share-overlay").hidden, true);
    assert.equal(share.state.rendered, null);

    const opening2 = share.open({ detail: null, selectedPool: null, poolList: [], initialMode: "period" });
    assert.equal(pending.length, 2);
    pending[1]([oldPeriod]);
    await opening2;
    await new Promise((resolve) => setTimeout(resolve, 10));
    assert.match(host.querySelector("[data-share-period]").textContent, /旧号活动/);

    epoch = 2;
    for (const fn of listeners) fn({ accountEpoch: epoch });
    await new Promise((resolve) => setTimeout(resolve, 10));
    epoch = 3;
    for (const fn of listeners) fn({ accountEpoch: epoch });
    await new Promise((resolve) => setTimeout(resolve, 10));
    assert.equal(pending.length, 4);
    pending[3]([newPeriod]);
    await new Promise((resolve) => setTimeout(resolve, 30));
    assert.match(host.querySelector("[data-share-period]").textContent, /新号活动/);
    assert.equal(share.state.summary.rankSummary.firstScore, 200);

    pending[2]([oldPeriod]);
    await new Promise((resolve) => setTimeout(resolve, 30));
    assert.match(host.querySelector("[data-share-period]").textContent, /新号活动/);
    assert.equal(share.state.summary.rankSummary.firstScore, 200);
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

test("分享工作台只列活动池，浅尝默认不选，主奖和十抽保留，切换期次独立记忆", async () => {
  const small = { ...pool, key:"small",name:"浅尝活动" };
  const older = { ...pool, key:"older",name:"上一期", periodStart:pool.periodStart-15*86400000,periodEnd:pool.periodStart-8*86400000 };
  const regular = { ...pool,key:"regular",name:"十抽活动",totalDraws:10 };
  const monthly = { ...pool,key:"monthly",family:"general-star",name:"将星寻访" };
  const pools=[pool,small,regular,monthly,older];
  const { dom, host, share, ctx } = setup({pools, readPool:async key=>{
    assert.notEqual(key,monthly.key);
    const row=pools.find(p=>p.key===key);
    return {...detail,pool:row,keyHits:row===pool?detail.keyHits:[]};
  }});
  const labels=[];
  ctx.fillText=value=>labels.push(String(value));
  const tick=()=>new Promise(resolve=>setTimeout(resolve,10));
  const find=key=>host.querySelector('[data-share-pick="'+key+'"]');
  try {
    await share.open({detail,selectedPool:pool,poolList:pools,initialMode:"period"});
    assert.equal(host.querySelector('[data-share-basis]'),null);
    assert.doesNotMatch(host.textContent,/概率|将星寻访|全月活动/);
    assert.equal(find("small").checked,false);
    assert.equal(find("regular").checked,true);
    assert.equal(find(pool.key).checked,true);
    assert.equal(share.state.summary.totals.poolCount,2);
    assert.doesNotMatch(share.state.summary.textSummary,/浅尝活动|概率|理论|玩家同路/);
    assert.doesNotMatch(labels.join(" "),/概率|理论|浅尝活动|玩家同路/);
    find("small").click();await tick();
    assert.equal(share.state.summary.totals.drawCount,22);
    assert.match(share.state.summary.textSummary,/浅尝活动/);
    const select=host.querySelector("[data-share-period]");
    const change=i=>{ select.selectedIndex=i;select.dispatchEvent(new dom.window.Event("change")); };
    change(1);await tick();
    assert.equal(find("older").checked,false);
    assert.equal(share.state.rendered,null);
    assert.equal(host.querySelector("[data-share-save]").disabled,true);
    assert.match(host.querySelector(".draw-share-status").textContent,/勾选/);
    find("older").click();await tick();
    assert.equal(share.state.summary.totals.drawCount,6);
    change(0);await tick();
    assert.equal(find("small").checked,true);
    assert.equal(share.state.summary.totals.poolCount,3);
    labels.length=0;
    host.querySelector('[data-share-mode="single"]').click();await tick();
    assert.equal(host.querySelector("[data-share-picks]").hidden,true);
    assert.doesNotMatch(labels.join(" "),/概率|理论|玩家同路/);
  } finally {share.destroy();dom.window.close();}
});

test("全部取消仍能导出帅点，切换主题保留选择，关窗重开清除临时勾选",async()=>{
  const low={...pool,key:"low",name:"试水池"};
  const pools=[low];
  const rankLedger={readPeriodSummary:async()=>({firstScore:40,latestScore:60,net:20,firstAt:now-1000,lastAt:now,categories:[],sameSession:true})};
  const {dom,host,share}=setup({pools,rankLedger,readPool:async()=>({...detail,pool:low,keyHits:[]})});
  const open=()=>share.open({detail:null,selectedPool:low,poolList:pools,initialMode:"period"});
  const clicked=()=>host.querySelector("[data-share-pick]");
  const tick=()=>new Promise(resolve=>setTimeout(resolve,15));
  try {
    await open();
    assert.equal(clicked().checked,false);
    assert.equal(share.state.summary.totals.poolCount,0);
    assert.match(share.state.summary.textSummary,/帅点记录：40 → 60/);
    assert.doesNotMatch(share.state.summary.textSummary,/试水池|总览|概率/);
    clicked().click();await tick();
    host.querySelector('[data-theme-choice="dark"]').click();await tick();
    assert.equal(share.state.summary.totals.poolCount,1);
    assert.equal(share.state.summary.theme,"dark");
    assert.match(share.state.summary.textSummary,/试水池/);
    share.close();await open();assert.equal(clicked().checked,false);
    assert.equal(host.querySelector("[data-share-save]").disabled,false);
  } finally {share.destroy();dom.window.close();}
});
