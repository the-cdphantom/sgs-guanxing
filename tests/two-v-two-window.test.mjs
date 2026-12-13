import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { mountTwoVTwo, WINDOW_ID } from "../src/ui/two-v-two-window.mjs";

const fullSelection = {
  active: true,
  modeId: 8,
  phase: "selecting",
  order: "first",
  selfSeat: 1,
  teammateSeat: 4,
  self: [{ id: 60, name: "界刘备" }],
  teammate: [{ id: 61, name: "界关羽" }],
  revision: 3,
};

const result = (overrides = {}) => ({
  month: "2026-11",
  revision: 3,
  order: "first",
  entries: [
    {
      odd: "界刘备",
      even: "界关羽",
      wins: 60,
      total: 100,
      rate: 0.6,
      lowerBound: 0.5,
      lowSample: false,
    },
  ],
  eligibleCount: 1,
  lowSampleCount: 0,
  missingPairs: 0,
  unknownOdd: 0,
  unknownEven: 0,
  ...overrides,
});

function fakeService({ selection = fullSelection, recommend = () => result() } = {}) {
  let listener = null;
  const state = { selection, sample: "selection-matched", released: 0 };
  const calls = [];
  return {
    month: "2026-11",
    catalog: ["甲", "乙", "丙", "丁"],
    getSelection: () => state.selection,
    subscribeSelection(fn) {
      listener = fn;
      fn(state.selection);
      return () => {
        listener = null;
      };
    },
    recommend: async (query) => {
      calls.push(query);
      return recommend(query);
    },
    downloadSample: () => state.sample,
    release() {
      state.released++;
    },
    push(selection) {
      state.selection = selection;
      listener?.(selection);
    },
    setSample(value) {
      state.sample = value;
    },
    calls,
    get released() {
      return state.released;
    },
  };
}

const until = async (check, label) => {
  for (let i = 0; i < 200; i++) {
    if (check()) return;
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  assert.fail("等待超时：" + label);
};

function setup(options) {
  const dom = new JSDOM("<!doctype html><body></body>", {
    url: "https://web.sanguosha.com/10/pc/index.html",
    runScripts: "outside-only",
    pretendToBeVisual: true,
  });
  const service = fakeService(options);
  const view = mountTwoVTwo({
    document: dom.window.document,
    services: {
      twoVTwo: service,
      preferences: { get: async () => null, set: async () => {} },
    },
    theme: () => "light",
    autoOpen: true,
  });
  const host = dom.window.document.querySelector("#" + WINDOW_ID);
  return { dom, service, view, host, ui: host?.shadowRoot };
}

test("自动识别完整选将时弹出浮窗、显示胜率并支持排序和低样本切换", async () => {
  const { dom, service, view, host, ui } = setup();
  try {
    assert.ok(host);
    assert.equal(host.hidden, false);
    assert.equal(host.dataset.theme, "light");
    assert.match(ui.querySelector(".month").textContent, /2026年11月/);
    assert.equal(ui.querySelector(".source").textContent, "数据来源：《22组阵胜率》2026年11月");
    assert.match(ui.querySelector(".selection").textContent, /模式 8 · 先手/);
    assert.match(ui.querySelector(".selection").textContent, /己方 1 号位/);
    assert.match(ui.querySelector(".selection").textContent, /奇数位/);
    await until(
      () => ui.querySelector(".results").textContent.includes("60.0%"),
      "首次推荐结果",
    );
    assert.match(ui.querySelector(".results").textContent, /60\.0%/);
    assert.match(ui.querySelector(".results").textContent, /奇数位.*界刘备/);
    assert.match(ui.querySelector(".results").textContent, /60 \/ 100 场/);
    assert.deepEqual(service.calls[0], {
      revision: 3,
      order: "first",
      odd: [{ id: 60, name: "界刘备" }],
      even: [{ id: 61, name: "界关羽" }],
      includeLow: false,
      sort: "conservative",
      limit: 12,
    });
    const sort = ui.querySelector("[data-sort]");
    sort.value = "rate";
    sort.dispatchEvent(new dom.window.Event("change", { bubbles: true }));
    await until(() => service.calls.length === 2, "排序后重查");
    assert.equal(service.calls[1].sort, "rate");
    const low = ui.querySelector("[data-low]");
    low.checked = true;
    low.dispatchEvent(new dom.window.Event("change", { bubbles: true }));
    await until(() => service.calls.length === 3, "低样本重查");
    assert.equal(service.calls[2].includeLow, true);
    let leaked = 0,
      wheelLeaked = 0;
    dom.window.document.addEventListener("click", () => leaked++);
    dom.window.document.addEventListener("wheel", () => wheelLeaked++);
    ui.querySelector('[data-act="fold"]').click();
    ui.querySelector(".body").dispatchEvent(
      new dom.window.Event("wheel", { bubbles: true, cancelable: true }),
    );
    assert.equal(leaked, 0);
    assert.equal(wheelLeaked, 0);
    assert.ok(ui.querySelector(".window").classList.contains("collapsed"));
    assert.equal(ui.querySelector('[data-act="fold"]').textContent, "展开");
    ui.querySelector('[data-act="fold"]').click();
    assert.equal(ui.querySelector(".window").classList.contains("collapsed"), false);
    ui.querySelector('[data-act="close"]').click();
    assert.equal(host.hidden, true);
    assert.ok(service.released >= 1);
    // 手动关闭后，同一局选将的候选变化不应再次自动弹出；离开选将后才重置。
    service.push({ ...fullSelection, revision: 4 });
    assert.equal(host.hidden, true);
    service.push({ ...fullSelection, active: false, revision: 5 });
    service.push({ ...fullSelection, revision: 6 });
    assert.equal(host.hidden, false);
  } finally {
    view.destroy();
    dom.window.close();
  }
});

test("无高样本时提供低样本入口；离开选将自动收起；手动查表与采样状态可用", async () => {
  const { dom, service, view, host, ui } = setup({
    recommend: (query) =>
      query.includeLow
        ? result({
            entries: [
              {
                odd: "甲",
                even: "乙",
                wins: 1,
                total: 2,
                rate: 0.5,
                lowerBound: 0.2,
                lowSample: true,
              },
            ],
            eligibleCount: 1,
            lowSampleCount: 1,
          })
        : result({
            entries: [],
            eligibleCount: 0,
            lowSampleCount: 1,
            missingPairs: 2,
          }),
  });
  try {
    await until(
      () => ui.querySelector(".results").textContent.includes("显示冷门搭配"),
      "低样本按钮",
    );
    assert.match(ui.querySelector(".results").textContent, /缺少 2 组月表记录/);
    ui.querySelector('[data-act="show-low"]').click();
    await until(
      () =>
        !ui.querySelector(".results").textContent.includes("显示冷门搭配") &&
        ui.querySelector(".results").textContent.includes("1 / 2 场"),
      "低样本结果",
    );
    assert.equal(
      ui.querySelector(".results").textContent.includes("显示冷门搭配"),
      false,
    );
    const after = service.calls.at(-1);
    assert.equal(after.includeLow, true);
    service.push({ ...fullSelection, active: false, revision: 4 });
    assert.equal(host.hidden, true);
    assert.ok(service.released >= 1);
    view.show({ manual: true });
    assert.equal(host.hidden, false);
    assert.equal(ui.querySelector(".manual").open, true);
    ui.querySelector("[data-manual-order]").value = "";
    ui.querySelector("[data-manual-odd]").value = "";
    ui.querySelector("[data-manual-even]").value = "";
    ui.querySelector('[data-act="manual-search"]').click();
    assert.match(ui.querySelector(".results").textContent, /请先选择先手或后手/);
    ui.querySelector("[data-manual-order]").value = "second";
    ui.querySelector("[data-manual-odd]").value = "甲";
    ui.querySelector("[data-manual-even]").value = "甲";
    const beforeSame = service.calls.length;
    ui.querySelector('[data-act="manual-search"]').click();
    assert.match(
      ui.querySelector(".results").textContent,
      /不能选择同一名武将/,
    );
    assert.equal(service.calls.length, beforeSame);
    ui.querySelector("[data-manual-even]").value = "乙";
    ui.querySelector('[data-act="manual-search"]').click();
    await until(() => service.calls.at(-1)?.odd?.[0] === "甲", "手动查表");
    assert.deepEqual(service.calls.at(-1), {
      revision: 4,
      order: "second",
      odd: ["甲"],
      even: ["乙"],
      includeLow: true,
      sort: "conservative",
      limit: 12,
    });
    service.setSample("structure-only");
    ui.querySelector('[data-act="sample"]').click();
    assert.match(ui.querySelector(".sample-status").textContent, /请附一张选将截图/);
    service.setSample("selection-matched");
    ui.querySelector('[data-act="sample"]').click();
    assert.match(ui.querySelector(".sample-status").textContent, /已保存选将信息/);
    view.destroy();
    assert.equal(dom.window.document.getElementById(WINDOW_ID), null);
  } finally {
    dom.window.close();
  }
});

test("选将信息不完整时自动打开手动补选，补齐后按新 revision 重新推荐", async () => {
  const incomplete = {
    ...fullSelection,
    order: null,
    teammateSeat: null,
    teammate: [],
    revision: 7,
  };
  const { dom, service, view, host, ui } = setup({ selection: incomplete });
  try {
    assert.ok(host);
    assert.equal(host.hidden, false);
    assert.match(ui.querySelector(".selection").textContent, /先后手未确认/);
    assert.equal(ui.querySelector(".manual").open, true);
    assert.match(ui.querySelector(".results").textContent, /手动选好再查/);
    assert.equal(service.calls.length, 0);
    assert.equal(
      ui.querySelectorAll("[data-manual-odd] option").length,
      service.catalog.length + 1,
    );
    service.push({
      ...fullSelection,
      revision: 8,
      self: [{ id: 62, name: "界张飞" }],
      teammate: [{ id: 63, name: "界诸葛亮" }],
    });
    await until(() => service.calls.length === 1, "补齐后自动推荐");
    assert.deepEqual(service.calls[0].odd, [{ id: 62, name: "界张飞" }]);
    assert.deepEqual(service.calls[0].even, [{ id: 63, name: "界诸葛亮" }]);
    assert.equal(service.calls[0].revision, 8);
  } finally {
    view.destroy();
    dom.window.close();
  }
});

test("浮窗显示共用将框模式名、座次和先后手", async () => {
  const { dom, view } = setup({
    selection: {
      ...fullSelection,
      modeName: "2v2 组队共用将框",
      poolKind: "shared",
      order: "second",
      selfSeat: 3,
      teammateSeat: 2,
      self: [{ id: 107, name: "柏灵筠" }, { id: 108, name: "钟毓" }],
      teammate: [{ id: 107, name: "柏灵筠" }, { id: 108, name: "钟毓" }],
    },
  });
  try {
    const shadow = dom.window.document.querySelector(`#${WINDOW_ID}`).shadowRoot;
    await until(
      () => shadow.querySelector(".selection").textContent.includes("组队共用将框"),
      "共用框模式",
    );
    const text = shadow.querySelector(".selection").textContent;
    assert.match(text, /2v2 组队共用将框/);
    assert.match(text, /后手/);
    assert.match(text, /己方 3 号位/);
    assert.match(text, /队友 2 号位/);
  } finally {
    view.destroy();
    dom.window.close();
  }
});

test("共用框座次缺失时手动查表预填共享武将并说明原因", async () => {
  const sharedSelection = {
    ...fullSelection,
    modeName: "2v2 组队共用将框",
    poolKind: "shared",
    order: null,
    selfSeat: null,
    teammateSeat: null,
    self: [],
    teammate: [],
    shared: [
      { id: 1245, name: "柏灵筠" },
      { id: 1095, name: "钟毓" },
    ],
    readiness: "missing-seats",
  };
  const { dom, view } = setup({ selection: sharedSelection });
  try {
    const shadow = dom.window.document.querySelector(`#${WINDOW_ID}`).shadowRoot;
    await until(
      () => shadow.querySelector(".selection").textContent.includes("还没读到座位"),
      "共用框缺座次提示",
    );
    const text = shadow.querySelector(".selection").textContent;
    assert.match(text, /2v2 组队共用将框/);
    assert.match(text, /共用 2 名/);
    assert.match(text, /还没读到座位/);
    const odd = shadow.querySelector("[data-manual-odd]");
    const even = shadow.querySelector("[data-manual-even]");
    assert.ok([...odd.options].some((option) => option.value === "柏灵筠"));
    assert.ok([...odd.options].some((option) => option.value === "钟毓"));
    assert.ok([...even.options].some((option) => option.value === "柏灵筠"));
    assert.ok([...even.options].some((option) => option.value === "钟毓"));
    odd.value = "钟毓";
    even.value = "柏灵筠";
    assert.match(shadow.querySelector(".hint").textContent, /已读到共用框里的 2 名武将/);
  } finally {
    view.destroy();
    dom.window.close();
  }
});

test("没有 2v2 服务时不创建浮窗，不干扰既有面板", () => {
  const dom = new JSDOM("<!doctype html><body></body>");
  try {
    const view = mountTwoVTwo({
      document: dom.window.document,
      services: {},
    });
    assert.equal(view, null);
    assert.equal(dom.window.document.getElementById(WINDOW_ID), null);
  } finally {
    dom.window.close();
  }
});

test("默认不随选将自动弹出，仍可手动打开作为兜底", () => {
  const dom = new JSDOM("<!doctype html><body></body>", {
    url: "https://web.sanguosha.com/10/pc/index.html",
    runScripts: "outside-only",
    pretendToBeVisual: true,
  });
  const service = fakeService();
  const view = mountTwoVTwo({
    document: dom.window.document,
    services: {
      twoVTwo: service,
      preferences: { get: async () => null, set: async () => {} },
    },
  });
  try {
    assert.equal(dom.window.document.getElementById(WINDOW_ID), null);
    view.show({ manual: true });
    assert.ok(dom.window.document.getElementById(WINDOW_ID));
    assert.equal(dom.window.document.getElementById(WINDOW_ID).hidden, false);
  } finally {
    view.destroy();
    dom.window.close();
  }
});
