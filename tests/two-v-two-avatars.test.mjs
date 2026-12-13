import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import {
  AVATAR_OVERLAY_ID,
  mountAvatarOverlay,
} from "../src/ui/two-v-two-avatars.mjs";

const selection = {
  active: true,
  modeId: null,
  phase: "selecting",
  order: "first",
  selfSeat: 4,
  teammateSeat: 1,
  self: [{ id: 1 }, { id: 3 }],
  teammate: [{ id: 2 }, { id: 4 }],
  round: 8,
  revision: 14,
  locks: {
    self: { state: "open", id: null },
    teammate: { state: "open", id: null },
  },
};

const option = (overrides = {}) => ({
  selfId: 1,
  teammateId: 2,
  odd: "队友甲",
  even: "自己甲",
  wins: 379,
  total: 656,
  rate: 379 / 656,
  lowerBound: 0.55,
  lowSample: false,
  ...overrides,
});

const layout = {
  round: 8,
  revision: 14,
  canvas: {
    width: 1600,
    height: 1000,
    rect: { x: 0, y: 0, width: 1024, height: 768 },
  },
  self: [
    { id: 1, rect: { x: 100, y: 100, width: 90, height: 90 } },
    { id: 3, rect: { x: 210, y: 100, width: 90, height: 90 } },
  ],
  teammate: [
    { id: 2, rect: { x: 600, y: 100, width: 90, height: 90 } },
    { id: 4, rect: { x: 710, y: 240, width: 90, height: 90 } },
  ],
  reserved: [{ x: 0, y: 680, width: 1024, height: 40 }],
};

const bothOpen = {
  month: "2026-11",
  round: 8,
  revision: 14,
  mode: "both-open",
  self: [
    { id: 1, status: "ready", best: false, options: [option()] },
    { id: 3, status: "low-sample", best: false, options: [] },
  ],
  teammate: [
    { id: 2, status: "ready", best: false, options: [option()] },
    { id: 4, status: "unmapped", best: false, options: [] },
  ],
};

const wait = (ms = 25) => new Promise((resolve) => setTimeout(resolve, ms));

function createFake({ results = [] } = {}) {
  let layoutListener = null,
    selectionListener = null;
  const state = { layout, selection, calls: [], results, released: 0 };
  const service = {
    month: "2026-11",
    catalog: [],
    getSelection: () => state.selection,
    subscribeAvatarLayout(listener) {
      layoutListener = listener;
      listener(null);
      return () => {
        layoutListener = null;
      };
    },
    subscribeSelection(listener) {
      selectionListener = listener;
      listener(state.selection);
      return () => {
        selectionListener = null;
      };
    },
    recommendAvatars(query) {
      state.calls.push(query);
      const next = state.results.shift() ?? bothOpen;
      return Promise.resolve(next);
    },
    release() {
      state.released++;
    },
    push(next) {
      state.layout = next;
      layoutListener?.(next);
    },
    setSelection(next) {
      state.selection = next;
      selectionListener?.(next);
    },
    get calls() {
      return state.calls;
    },
    get released() {
      return state.released;
    },
  };
  return { service, state };
}

function setup(options, mountOptions = {}) {
  const dom = new JSDOM("<!doctype html><body></body>", {
    url: "https://web.sanguosha.com/10/pc/index.html",
    runScripts: "outside-only",
    pretendToBeVisual: true,
  });
  const fake = createFake(options);
  const view = mountAvatarOverlay({
    document: dom.window.document,
    services: { twoVTwo: fake.service },
    ...mountOptions,
  });
  return { dom, service: fake.service, view, ...fake };
}

const overlay = (dom) =>
  dom.window.document.getElementById(AVATAR_OVERLAY_ID)?.shadowRoot;

test("B 双方开放时在两侧头像旁显示搭档与胜率，悬停高亮对侧并显示场次", async () => {
  const { dom, service, view } = setup();
  try {
    service.push(layout);
    await wait();
    const root = overlay(dom);
    assert.ok(root);
    const labels = [...root.querySelectorAll(".label")];
    assert.equal(labels.length, 4);
    assert.match(root.textContent, /队友甲/);
    assert.match(root.textContent, /自己甲/);
    assert.match(root.textContent, /57\.8%/);
    assert.match(root.textContent, /样本不足/);
    assert.match(root.textContent, /同名待区分/);
    assert.equal(service.calls.length, 1);
    assert.deepEqual(service.calls[0], {
      round: 8,
      revision: 14,
      includeLow: false,
    });
    const host = dom.window.document.getElementById(AVATAR_OVERLAY_ID);
    assert.equal(host.style.pointerEvents, "none");
    assert.match(root.querySelector("style").textContent, /#c8a45a/);
    assert.doesNotMatch(root.querySelector("style").textContent, /green|#22c55e|#4caf50/i);

    // 悬停己方 1 号头像，对侧搭档 2 号高亮，详情显示胜场 / 总场。
    dom.window.document.dispatchEvent(
      new dom.window.MouseEvent("pointermove", {
        clientX: 145,
        clientY: 145,
        bubbles: true,
      }),
    );
    await wait();
    const detail = root.querySelector(".detail");
    const highlight = root.querySelector(".highlight");
    assert.equal(detail.hidden, false);
    assert.match(detail.textContent, /队友甲/);
    assert.match(detail.textContent, /379 \/ 656 场/);
    assert.equal(highlight.hidden, false);
    assert.equal(highlight.style.left, "597px");
    assert.equal(highlight.style.top, "97px");
    view.clearHover();
    assert.equal(detail.hidden, true);
    assert.equal(highlight.hidden, true);
    // 移出所有头像后详情和描边收起。
    dom.window.document.dispatchEvent(
      new dom.window.MouseEvent("pointermove", {
        clientX: 145,
        clientY: 145,
        bubbles: true,
      }),
    );
    await wait();
    dom.window.document.dispatchEvent(
      new dom.window.MouseEvent("pointermove", {
        clientX: 20,
        clientY: 20,
        bubbles: true,
      }),
    );
    await wait();
    assert.equal(detail.hidden, true);
    assert.equal(highlight.hidden, true);
  } finally {
    view.destroy();
    dom.window.close();
  }
});

test("纯坐标变化沿用推荐；C 单方锁定只标注对侧且不漏第二排候选", async () => {
  const locked = {
    month: "2026-11",
    round: 8,
    revision: 15,
    mode: "self-locked",
    self: [
      {
        id: 1,
        status: "ready",
        best: false,
        options: [option({ rate: 128 / 234, wins: 128, total: 234 })],
      },
    ],
    teammate: [
      {
        id: 2,
        status: "ready",
        best: true,
        options: [option({ rate: 128 / 234, wins: 128, total: 234 })],
      },
      {
        id: 4,
        status: "ready",
        best: false,
        options: [option({ rate: 53 / 138, wins: 53, total: 138 })],
      },
    ],
  };
  const { dom, service, view } = setup({ results: [bothOpen, locked] });
  try {
    service.push(layout);
    await wait();
    assert.equal(service.calls.length, 1);
    service.push({
      ...layout,
      self: [
        { id: 1, rect: { x: 130, y: 120, width: 90, height: 90 } },
        { id: 3, rect: { x: 240, y: 120, width: 90, height: 90 } },
      ],
    });
    await wait();
    assert.equal(service.calls.length, 1, "纯坐标变化不应重查");
    // 新 revision 进入 C，只标对侧两名候选，其中第二排 38.4% 必须出现。
    service.push({ ...layout, revision: 15 });
    await wait();
    assert.equal(service.calls.length, 2);
    const root = overlay(dom);
    const labels = [...root.querySelectorAll(".label")];
    assert.equal(labels.length, 2);
    assert.match(root.textContent, /首推/);
    assert.match(root.textContent, /配阵/);
    assert.match(root.textContent, /54\.7%/);
    assert.match(root.textContent, /38\.4%/);
    assert.ok(labels.some((label) => label.classList.contains("best")));
  } finally {
    view.destroy();
    dom.window.close();
  }
});

test("双方锁定仅显示一份实际组合；离开选将清理覆盖层", async () => {
  const bothLocked = {
    month: "2026-11",
    round: 8,
    revision: 16,
    mode: "both-locked",
    self: [
      {
        id: 1,
        status: "ready",
        best: false,
        options: [option({ rate: 128 / 234, wins: 128, total: 234 })],
      },
    ],
    teammate: [
      {
        id: 2,
        status: "ready",
        best: false,
        options: [option({ rate: 128 / 234, wins: 128, total: 234 })],
      },
    ],
  };
  const { dom, service, view } = setup({ results: [bothOpen, bothLocked] });
  try {
    service.push(layout);
    await wait();
    service.push({ ...layout, revision: 16 });
    await wait();
    const root = overlay(dom);
    const labels = [...root.querySelectorAll(".label")];
    assert.equal(labels.length, 1);
    assert.match(labels[0].textContent, /队友甲/);
    assert.match(labels[0].textContent, /自己甲/);
    assert.match(labels[0].textContent, /54\.7%/);
    assert.match(labels[0].textContent, /128 \/ 234 场/);
    service.setSelection({ ...selection, active: false });
    service.push(null);
    await wait();
    const host = dom.window.document.getElementById(AVATAR_OVERLAY_ID);
    assert.equal(host.hidden, true);
    assert.equal(root.querySelectorAll(".label").length, 0);
    assert.ok(service.released >= 1, "离开选将应回收推荐线程");
  } finally {
    view.destroy();
    dom.window.close();
  }
});

test("手动浮窗仍打开时离开选将不回收推荐线程", async () => {
  const { dom, service, view } = setup({}, { canRelease: () => false });
  try {
    service.push(layout);
    await wait();
    service.setSelection({ ...selection, active: false });
    service.push(null);
    await wait();
    assert.equal(service.released, 0);
    assert.equal(
      dom.window.document.getElementById(AVATAR_OVERLAY_ID).hidden,
      true,
    );
  } finally {
    view.destroy();
    dom.window.close();
  }
});

test("中间 Top 5 按胜率展示，悬停行同时高亮双侧头像", async () => {
  const pairs = [
    { selfId: 1, teammateId: 2, selfName: "威孙权", teammateName: "张琪瑛", wins: 379, total: 656, rate: 379 / 656 },
    { selfId: 3, teammateId: 2, selfName: "吴范", teammateName: "张琪瑛", wins: 68, total: 112, rate: 68 / 112 },
    { selfId: 1, teammateId: 4, selfName: "威孙权", teammateName: "崔芷", wins: 60, total: 120, rate: 0.5 },
    { selfId: 3, teammateId: 4, selfName: "吴范", teammateName: "崔芷", wins: 53, total: 138, rate: 53 / 138 },
    { selfId: 1, teammateId: 4, selfName: "威孙权", teammateName: "陈珪", wins: 50, total: 100, rate: 0.5 },
  ];
  const result = {
    ...bothOpen,
    topPairs: pairs,
  };
  const positioned = {
    ...layout,
    center: {
      x: 400,
      obstacles: [...layout.self, ...layout.teammate].map((item) => item.rect),
    },
  };
  const { dom, service, view } = setup({ results: [result] });
  try {
    service.push(positioned);
    await wait();
    const root = overlay(dom);
    const card = root.querySelector(".top5");
    assert.equal(card.hidden, false);
    assert.equal(card.querySelectorAll("li").length, 5);
    assert.match(card.textContent, /当前将框 · 胜率前 5/);
    assert.match(card.textContent, /威孙权/);
    assert.match(card.textContent, /379\/656/);
    const left = Number.parseFloat(card.style.left);
    const top = Number.parseFloat(card.style.top);
    // 悬停第一行时同时高亮己方和队友头像。
    dom.window.document.dispatchEvent(
      new dom.window.MouseEvent("pointermove", {
        clientX: left + 20,
        clientY: top + 39,
        bubbles: true,
      }),
    );
    await wait();
    assert.equal(root.querySelector(".highlight:not(.second)").hidden, false);
    assert.equal(root.querySelector(".highlight.second").hidden, false);
    assert.ok(card.querySelector("li").classList.contains("active"));
    assert.equal(root.querySelector(".detail").hidden, true);
    dom.window.document.dispatchEvent(
      new dom.window.MouseEvent("pointermove", {
        clientX: 10,
        clientY: 10,
        bubbles: true,
      }),
    );
    await wait();
    assert.equal(root.querySelector(".highlight:not(.second)").hidden, true);
    assert.equal(root.querySelector(".highlight.second").hidden, true);
    assert.equal(card.querySelector("li").classList.contains("active"), false);
  } finally {
    view.destroy();
    dom.window.close();
  }
});

test("无合格配阵时明确提示，缺少中间定位区域时隐藏榜单", async () => {
  const empty = { ...bothOpen, topPairs: [] };
  const withCenter = {
    ...layout,
    center: { x: 400, obstacles: [] },
  };
  const { dom, service, view } = setup({ results: [empty] });
  try {
    service.push(withCenter);
    await wait();
    const card = overlay(dom).querySelector(".top5");
    assert.equal(card.hidden, false);
    assert.match(card.textContent, /这轮暂时没有够 50 场的搭配/);
    assert.equal(card.querySelectorAll("li").length, 0);
    service.push({ ...withCenter, center: null });
    await wait();
    assert.equal(overlay(dom).querySelector(".top5").hidden, true);
  } finally {
    view.destroy();
    dom.window.close();
  }
});

test("双层空隙：下方 7 将框窄缝不压死上方双大卡间的 Top 5", async () => {
  const doubleLayer = {
    ...layout,
    self: [{ id: 1, rect: { x: 100, y: 100, width: 380, height: 200 } }],
    teammate: [{ id: 2, rect: { x: 820, y: 100, width: 380, height: 200 } }],
    reserved: [],
    center: {
      x: 650,
      obstacles: [
        { x: 100, y: 100, width: 380, height: 200 },
        { x: 820, y: 100, width: 380, height: 200 },
        { x: 100, y: 400, width: 450, height: 100 },
        { x: 750, y: 400, width: 450, height: 100 },
      ],
    },
  };
  const result = {
    ...bothOpen,
    topPairs: [
      {
        selfId: 1,
        teammateId: 2,
        selfName: "甘夫人糜夫人",
        teammateName: "威刘备",
        wins: 279,
        total: 385,
        rate: 279 / 385,
      },
    ],
  };
  const { dom, service, view } = setup({ results: [result] });
  try {
    service.push(doubleLayer);
    await wait();
    const card = overlay(dom).querySelector(".top5");
    assert.equal(card.hidden, false);
    const top = Number.parseFloat(card.style.top);
    const left = Number.parseFloat(card.style.left);
    const width = Number.parseFloat(card.style.width);
    assert.ok(top < 216, "榜单应放在双大卡之间的上层空隙");
    assert.ok(left >= 480 && left + width <= 820);
    assert.match(card.textContent, /甘夫人糜夫人/);
  } finally {
    view.destroy();
    dom.window.close();
  }
});

test("内部长武将名溢出时标签切换换行模式并保留全名", async () => {
  const longResult = {
    ...bothOpen,
    self: [
      {
        id: 1,
        status: "ready",
        best: false,
        options: [option({ odd: "一测谋刘表", even: "神司马懿" })],
      },
    ],
    teammate: [
      {
        id: 2,
        status: "ready",
        best: false,
        options: [option({ odd: "一测谋刘表", even: "神司马懿" })],
      },
    ],
    topPairs: [],
  };
  const { dom, service, view } = setup({ results: [longResult] });
  try {
    Object.defineProperty(dom.window.HTMLElement.prototype, "scrollWidth", {
      configurable: true,
      get() {
        return this.tagName === "B" ? this.textContent.length * 12 : 0;
      },
    });
    Object.defineProperty(dom.window.HTMLElement.prototype, "clientWidth", {
      configurable: true,
      get() {
        return this.tagName === "B" ? 36 : 0;
      },
    });
    service.push(layout);
    await wait();
    const root = overlay(dom);
    const wrapped = [...root.querySelectorAll(".label.wrapped")];
    assert.ok(wrapped.length >= 1);
    assert.ok(
      wrapped.some((label) => label.textContent.includes("一测谋刘表")),
    );
    assert.ok(wrapped.some((label) => label.textContent.includes("神司马懿")));
  } finally {
    view.destroy();
    dom.window.close();
  }
});

test("共用框末卡长名在角标下方展开，不能回压头像或选中条", async () => {
  const { service, dom, view } = setup({ results: [{
    ...bothOpen, self: [{ id: 1, status: "ready", options: [option({ odd: "威张星彩", rate: 0.655 })] }],
  }] });
  try {
    const cards = [{ id: 1, rect: { x: 940, y: 500, width: 80, height: 80 } }];
    const frame = {
      ...layout, poolKind: "shared", shared: cards, self: cards, teammate: cards,
      reserved: [
        { x: 935, y: 468, width: 88, height: 24 },
        { x: 940, y: 562, width: 80, height: 23 },
      ],
    };
    Object.defineProperty(dom.window.HTMLElement.prototype, "scrollWidth", {
      configurable: true, get() { return this.tagName === "B" ? 100 : 0; },
    });
    service.setSelection({ ...selection, poolKind: "shared" });
    service.push(frame);
    await wait();
    const label = overlay(dom).querySelector(".label");
    assert.match(label.textContent, /威张星彩65\.5%/);
    assert.ok(label.classList.contains("wrapped"));
    assert.ok(parseFloat(label.style.top) >= 587, "标签应避开选中条下沿");
    assert.ok(parseFloat(label.style.left) + parseFloat(label.style.width) <= 1020);
    service.push({ ...frame, reserved: [] });
    await wait();
    assert.equal(overlay(dom).querySelector(".label").style.top, "582px");
  } finally {
    view.destroy();
    dom.window.close();
  }
});

test("共用框窄缝自动收窄，顶部倒计时挡住时沿中线下移", async () => {
  const anchors = Array.from({ length: 10 }, (_, index) => ({
    id: 201 + index,
    rect: { x: 80 + index * 80, y: 600, width: 70, height: 70 },
  }));
  const portraitLeft = { x: 100, y: 90, width: 300, height: 230 };
  const portraitRight = { x: 600, y: 90, width: 300, height: 230 };
  const identityLeft = { x: 100, y: 330, width: 300, height: 36 };
  const identityRight = { x: 600, y: 330, width: 300, height: 36 };
  const sharedSelection = {
    ...selection,
    modeName: "2v2 组队共用将框",
    poolKind: "shared",
    order: "second",
    selfSeat: 3,
    teammateSeat: 2,
    self: anchors.map(({ id }) => ({ id })),
    teammate: anchors.map(({ id }) => ({ id })),
  };
  const pairs = anchors.slice(0, 5).map((item, index) => ({
    selfId: item.id,
    teammateId: anchors[index + 5].id,
    selfName: "甘夫人糜夫人",
    teammateName: "威刘备",
    wins: 80 - index,
    total: 100,
    rate: (80 - index) / 100,
  }));
  const result = {
    month: "2026-11",
    round: 8,
    revision: 14,
    mode: "both-open",
    modeName: "2v2 组队共用将框",
    poolKind: "shared",
    self: anchors.map((item) => ({
      id: item.id,
      status: "ready",
      best: false,
      options: [option({ selfId: item.id, teammateId: anchors[5].id })],
    })),
    teammate: [],
    topPairs: pairs,
  };
  const sharedLayout = {
    ...layout,
    poolKind: "shared",
    self: anchors,
    teammate: anchors,
    shared: anchors,
    center: {
      x: 500,
      top: 80,
      regions: [{ kind: "between-portraits", x: 402, y: 80, width: 196, height: 250 }],
      obstacles: [
        portraitLeft,
        portraitRight,
        identityLeft,
        identityRight,
        ...anchors.map((item) => item.rect),
      ],
    },
  };
  const { service, dom, view } = setup({ results: [result] });
  try {
    service.setSelection(sharedSelection);
    service.push(sharedLayout);
    await wait();
    const root = overlay(dom);
    const card = root.querySelector(".top5");
    assert.equal(card.hidden, false);
    const width = Number.parseFloat(card.style.width);
    const left = Number.parseFloat(card.style.left);
    const top = Number.parseFloat(card.style.top);
    assert.equal(width, 192);
    assert.ok(left >= 399 && left + width <= 601);
    assert.ok(top >= 80 && top <= 330);
    assert.equal(card.querySelectorAll("li").length, 5);
    assert.ok(!root.querySelector(".mode").hidden);
    service.push({
      ...sharedLayout,
      center: {
        ...sharedLayout.center,
        regions: [
          {
            kind: "between-portraits",
            x: 402,
            y: 80,
            width: 196,
            height: 500,
          },
        ],
        obstacles: [
          ...sharedLayout.center.obstacles,
          { x: 402, y: 80, width: 18, height: 500 },
          { x: 580, y: 80, width: 18, height: 500 },
        ],
      },
    });
    await wait();
    const narrowed = Number.parseFloat(card.style.width);
    const narrowedLeft = Number.parseFloat(card.style.left);
    assert.equal(card.hidden, false);
    assert.equal(narrowed, 156);
    assert.equal(narrowedLeft, 500 - narrowed / 2);
    service.push({
      ...sharedLayout,
      center: {
        ...sharedLayout.center,
        top: 80,
        regions: [
          {
            kind: "between-portraits",
            x: 402,
            y: 80,
            width: 196,
            height: 500,
          },
        ],
        obstacles: [
          ...sharedLayout.center.obstacles,
          { x: 402, y: 80, width: 196, height: 60 },
        ],
      },
    });
    await wait();
    const shiftedTop = Number.parseFloat(card.style.top);
    assert.equal(card.hidden, false);
    assert.equal(shiftedTop, 142);
    assert.equal(Number.parseFloat(card.style.left), 500 - Number.parseFloat(card.style.width) / 2);
  } finally {
    view.destroy();
    dom.window.close();
  }
});

test("分框底排过窄时只用中线上方，精确匹配仅剩的 120 像素宽度和高度", async () => {
  const { service, dom, view } = setup({ results: [{ ...bothOpen, topPairs: [] }] });
  try {
    service.push({
      ...layout,
      center: {
        x: 450, top: 45,
        regions: [
          { kind: "between-portraits", x: 420, y: 0, width: 60, height: 500 },
          { kind: "above-candidates", x: 301, y: 0, width: 298, height: 200 },
        ],
        obstacles: [
          { x: 0, y: 0, width: 388, height: 200 },
          { x: 512, y: 0, width: 200, height: 200 },
          { x: 388, y: 0, width: 124, height: 60 },
          { x: 388, y: 120, width: 124, height: 80 },
        ],
      },
    });
    await wait();
    const card = overlay(dom).querySelector(".top5");
    assert.equal(card.hidden, false);
    assert.equal(card.style.width, "120px");
    assert.equal(card.style.left, "390px");
    assert.equal(card.style.top, "62px");
  } finally {
    view.destroy();
    dom.window.close();
  }
});

test("共用框使用右侧空白展示榜单，避开立绘和底排", async () => {
  const anchors = Array.from({ length: 10 }, (_, index) => ({
    id: 301 + index,
    rect: { x: 80 + index * 80, y: 600, width: 70, height: 70 },
  }));
  const leftPortrait = { x: 300, y: 80, width: 100, height: 170 };
  const rightPortrait = { x: 500, y: 80, width: 200, height: 170 };
  const effect = { x: 400, y: 80, width: 250, height: 170 };
  const sideSelection = {
    ...selection,
    modeName: "2v2 组队共用将框",
    poolKind: "shared",
    order: "first",
    selfSeat: 1,
    teammateSeat: 4,
    self: anchors.map(({ id }) => ({ id })),
    teammate: anchors.map(({ id }) => ({ id })),
  };
  const pairs = anchors.slice(0, 5).map((item, index) => ({
    selfId: item.id,
    teammateId: anchors[index + 5].id,
    selfName: "曹丕",
    teammateName: "威孙策",
    wins: 80 - index,
    total: 100,
    rate: (80 - index) / 100,
  }));
  const result = {
    month: "2026-11",
    round: 9,
    revision: 15,
    mode: "both-open",
    modeName: "2v2 组队共用将框",
    poolKind: "shared",
    self: anchors.map((item) => ({
      id: item.id,
      status: "ready",
      best: false,
      options: [option({ selfId: item.id, teammateId: anchors[5].id })],
    })),
    teammate: [],
    topPairs: pairs,
  };
  const sideLayout = {
    ...layout,
    poolKind: "shared",
    self: anchors,
    teammate: anchors,
    shared: anchors,
    center: {
      x: 500,
      portraitMidY: 165,
      regions: [
        { kind: "left", x: 0, y: 34, width: 196, height: 250 },
        { kind: "right", x: 720, y: 34, width: 300, height: 250 },
      ],
      obstacles: [leftPortrait, rightPortrait, effect],
    },
  };
  const { service, dom, view } = setup({ results: [result] });
  try {
    service.setSelection(sideSelection);
    service.push(sideLayout);
    await wait();
    const root = overlay(dom);
    const card = root.querySelector(".top5");
    assert.equal(card.hidden, false);
    assert.equal(card.querySelectorAll("li").length, 5);
    assert.ok(parseFloat(card.style.left) >= 720);
    assert.ok(parseFloat(card.style.left) + parseFloat(card.style.width) <= 1020);
    assert.ok(root.querySelector(".label"));
  } finally {
    view.destroy();
    dom.window.close();
  }
});

test("共用框缺座次时保留模式牌和原因，不静默消失", async () => {
  const { service, dom, view } = setup();
  try {
    service.setSelection({
      ...selection,
      modeName: "2v2 组队共用将框",
      poolKind: "shared",
      order: null,
      selfSeat: null,
      teammateSeat: null,
      self: [],
      teammate: [],
      shared: [
        { id: 1095, name: "钟毓" },
        { id: 1245, name: "柏灵筠" },
      ],
      readiness: "missing-seats",
    });
    await wait();
    const root = overlay(dom);
    const host = dom.window.document.getElementById(AVATAR_OVERLAY_ID);
    assert.equal(host.hidden, false);
    const mode = root.querySelector(".mode");
    assert.equal(mode.hidden, false);
    assert.match(mode.textContent, /2v2 组队共用将框/);
    assert.match(mode.textContent, /还没读到座位/);
    assert.match(mode.textContent, /手动查/);
    assert.equal(root.querySelectorAll(".label").length, 0);
    service.push({ ...layout, self: [], teammate: [], shared: [] });
    await wait();
    assert.equal(host.hidden, false);
    assert.equal(root.querySelector(".mode").hidden, false);
    assert.match(root.querySelector(".mode").textContent, /还没读到座位/);
    service.setSelection({ ...selection, active: false });
    await wait();
    assert.equal(host.hidden, true);
    assert.equal(root.querySelector(".mode").hidden, true);
  } finally {
    view.destroy();
    dom.window.close();
  }
});

test("共用将框：一排十卡只画单标签，模式名与双高亮正确", async () => {
  const sharedAnchors = Array.from({ length: 10 }, (_, index) => ({
    id: 101 + index,
    rect: { x: 80 + index * 90, y: 560, width: 82, height: 82 },
  }));
  const sharedSelection = {
    ...selection,
    modeName: "2v2 组队共用将框",
    poolKind: "shared",
    order: "second",
    selfSeat: 3,
    teammateSeat: 2,
    self: sharedAnchors.map(({ id }) => ({ id })),
    teammate: sharedAnchors.map(({ id }) => ({ id })),
    previews: { self: 108, teammate: 107 },
  };
  const sharedLayout = {
    ...layout,
    poolKind: "shared",
    self: sharedAnchors,
    teammate: sharedAnchors,
    shared: sharedAnchors,
    center: {
      x: 512,
      obstacles: [
        { x: 50, y: 100, width: 300, height: 200 },
        { x: 700, y: 100, width: 300, height: 200 },
        ...sharedAnchors.map((item) => item.rect),
      ],
    },
  };
  const options = sharedAnchors.map((item, index) =>
    option({
      selfId: item.id,
      teammateId: sharedAnchors[(index + 1) % sharedAnchors.length].id,
      odd: `奇数${index}`,
      even: `偶数${index}`,
      wins: 100 - index,
      total: 200,
      rate: (100 - index) / 200,
    }),
  );
  const sharedResult = {
    month: "2026-11",
    round: 8,
    revision: 14,
    mode: "both-open",
    modeName: "2v2 组队共用将框",
    poolKind: "shared",
    self: sharedAnchors.map((item, index) => ({
      id: item.id,
      status: "ready",
      best: false,
      options: [options[index]],
    })),
    teammate: sharedAnchors.map((item, index) => ({
      id: item.id,
      status: "ready",
      best: false,
      options: [options[index]],
    })),
    topPairs: options.slice(0, 5).map((entry) => ({
      selfId: entry.selfId,
      teammateId: entry.teammateId,
      selfName: entry.even,
      teammateName: entry.odd,
      wins: entry.wins,
      total: entry.total,
      rate: entry.rate,
    })),
  };
  const { service, dom, view } = setup({ results: [sharedResult] });
  try {
    service.setSelection(sharedSelection);
    service.push(sharedLayout);
    await wait();
    const root = overlay(dom);
    assert.equal(root.querySelectorAll(".label").length, 10);
    const mode = root.querySelector(".mode");
    assert.equal(mode.hidden, false);
    assert.match(mode.textContent, /2v2 组队共用将框/);
    assert.match(mode.textContent, /己方 3 号位/);
    assert.match(mode.textContent, /队友 2 号位/);
    assert.match(mode.textContent, /后手/);
    const card = root.querySelector(".top5");
    assert.equal(card.hidden, false);
    const left = Number.parseFloat(card.style.left);
    const top = Number.parseFloat(card.style.top);
    dom.window.document.dispatchEvent(
      new dom.window.MouseEvent("pointermove", {
        clientX: left + 20,
        clientY: top + 39,
        bubbles: true,
      }),
    );
    await wait();
    const first = root.querySelector(".highlight:not(.second)");
    const second = root.querySelector(".highlight.second");
    assert.equal(first.hidden, false);
    assert.equal(second.hidden, false);
    assert.equal(first.style.left, "77px");
    assert.equal(second.style.left, "167px");
  } finally {
    view.destroy();
    dom.window.close();
  }
});

test("没有头像订阅接口时不创建覆盖层", () => {
  const dom = new JSDOM("<!doctype html><body></body>");
  try {
    const view = mountAvatarOverlay({ document: dom.window.document, services: {} });
    assert.equal(view, null);
    assert.equal(dom.window.document.getElementById(AVATAR_OVERLAY_ID), null);
  } finally {
    dom.window.close();
  }
});
