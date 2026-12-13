import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { JSDOM } from "jsdom";
import manifest from "../assets/2v2/manifest.json" with { type: "json" };
import { readLayaSelection } from "../src/two-v-two/laya-selection.mjs";
import {
  captureSelectionSample,
  createSelectionAdapter,
} from "../src/two-v-two/selection.mjs";

const seat = (text, extra) => ({ seatNumTxt: { text }, ...extra });
const cards = (...renderers) => ({ CurDrawRenderers: renderers });

function stageWith(view, ...siblings) {
  const children = [view, ...siblings];
  class Stage {
    numChildren = children.length;
    getChildAt(index) {
      return children[index];
    }
  }
  const stage = new Stage();
  view.parent = stage;
  return { Laya: { stage } };
}

test("Laya 排位读取界面绝对座次与双方可见将框，忽略网络座位索引", () => {
  const page = stageWith({
    name: "NSHappySelectGeneralWindow",
    selfSeatUI: seat("4号位", { SeatID: 0 }),
    partnerSeatUI: seat("1号位", { SeatID: 3 }),
    panel: cards(
      { GeneralID: 1234 },
      { Card: { CardId: 420 } },
      { GeneralID: 211, visible: false },
      { GeneralID: 1532, CanSelect: false },
      { GeneralID: 1234 },
    ),
    partnerpanel: cards({ GeneralCard: { CardId: 1532 } }, { GeneralID: 211 }),
  });
  assert.deepEqual(readLayaSelection(page).selection, {
    active: true,
    modeId: null,
    modeName: "2v2 分将框",
    poolKind: "split",
    phase: "selecting",
    order: "first",
    selfSeat: 4,
    teammateSeat: 1,
    self: [
      { id: 1234, name: "周不疑" },
      { id: 420, name: "戏志才" },
    ],
    teammate: [
      { id: 1532, name: "诸葛均" },
      { id: 211, name: "神张辽" },
    ],
  });
  assert.equal(manifest.names[manifest.idToNameIndex[420]], "戏志才");
  assert.equal(manifest.names[manifest.idToNameIndex[211]], "神张辽");
  assert.equal(manifest.idToNameIndex[280], undefined, "神张辽·体验不套用正式版胜率");
});

test("Laya 巅峰赛识别后手和已确认队友，拒绝不成对的座位并在离开时复位", () => {
  const view = {
    name: "PeakSelectGeneralWindow",
    orderView: { FixedViewId: 3 },
    partnerSeatUI: seat("二号位", { GeneralID: 1532, isConfirm: true }),
    panel: cards({ GeneralID: 420 }),
    partnerPanel: cards({ GeneralID: 211 }),
    modeId: 9999,
  };
  const page = stageWith(view);
  const snapshot = () => readLayaSelection(page).selection;
  assert.equal(snapshot().order, "second");
  assert.equal(snapshot().modeId, null);
  assert.equal(snapshot().modeName, "2v2 巅峰赛");
  view.name = "NSHappySelectGeneralWindow";
  view.modeId = 8;
  assert.equal(snapshot().modeName, "2v2排位赛");
  view.name = "PeakSelectGeneralWindow";
  assert.deepEqual(snapshot().teammate, [{ id: 1532, name: "诸葛均" }]);
  view.partnerSeatUI = seat("4号位");
  assert.equal(snapshot().teammateSeat, null);
  assert.deepEqual(snapshot().teammate, []);
  view.isEnterGame = true;
  assert.equal(snapshot(), undefined);
});

test("共用将框根据官方行动提示识别 3/2 后手，只确认锁将才收窄候选", () => {
  // The ten public IDs are in the same order as the supplied sample.
  const ids = [509, 222, 1110, 2202, 1693, 1036, 1245, 1095, 1415, 1123];
  const view = {
    name: "HappyTeamSelectGeneralWindow",
    tipTxt: {
      _innerHTML:
        "你是<font style='color:#E76D01'>第三个</font>行动，请选择你的武将",
    },
    selfSeatUI: {
      GeneralID: 1095,
      isConfirm: false,
      confirmBtn: { visible: true },
    },
    partnerSeatUI: { GeneralID: 1245, isConfirm: false },
    selfSelectGeneralID: 1095,
    partnerSelectGeneralID: 1245,
    panel: cards(...ids.map((GeneralID) => ({ GeneralID }))),
  };
  const page = stageWith(view);
  const read = () => readLayaSelection(page, { track: true });
  const selected = ({ selection }, side) => selection[side].map(({ id }) => id);
  const initial = read();
  assert.equal(initial.selection.modeName, "2v2 组队共用将框");
  assert.equal(initial.selection.poolKind, "shared");
  assert.deepEqual(
    [
      initial.selection.selfSeat,
      initial.selection.teammateSeat,
      initial.selection.order,
    ],
    [3, 2, "second"],
  );
  assert.deepEqual(initial.selection.previews, { self: 1095, teammate: 1245 });
  assert.deepEqual(selected(initial, "self"), ids);
  assert.deepEqual(selected(initial, "teammate"), ids);
  assert.deepEqual(
    Object.values(initial.locks).map(({ state }) => state),
    ["open", "open"],
  );

  const preview = view.panel.CurDrawRenderers.find(item => item.GeneralID === 1245);
  preview.CanSelect = false;
  assert.deepEqual(selected(read(), "self"), ids);
  assert.deepEqual(selected(read(), "shared"), ids);
  preview.isBan = true;
  assert.ok(!selected(read(), "self").includes(1245));
  preview.isBan = false;
  preview.CanSelect = true;
  view.partnerSeatUI.isConfirm = true;
  assert.deepEqual(
    selected(read(), "self"),
    ids.filter((id) => id !== 1245),
  );
  assert.deepEqual(selected(read(), "teammate"), [1245]);

  view.selfConfirm = true;
  assert.deepEqual(read().locks, {
    self: { state: "locked", id: 1095 },
    teammate: { state: "locked", id: 1245 },
  });
  view.partnerSeatUI.isConfirm = false;
  assert.deepEqual(selected(read(), "self"), [1095]);
  assert.deepEqual(
    selected(read(), "teammate"),
    ids.filter((id) => id !== 1095),
  );
  view.selfSelectGeneralID = 999999;
  assert.equal(read().locks.self.state, "unresolved");
  view.tipTxt._innerHTML = "其他玩家说你是第三个行动，请选择你的武将";
  assert.equal(read().selection.selfSeat, null);
  assert.equal(read().selection.teammateSeat, null);
  view.tipTxt._innerHTML = "你是第一个行动，请选择你的武将";
  assert.deepEqual(
    [
      read().selection.selfSeat,
      read().selection.teammateSeat,
      read().selection.order,
    ],
    [1, 4, "first"],
  );
});

test("共用将框读取真实牌桌座位字段、动作提示变体和原生顺序图，安全诊断保留信号名", () => {
  const { window } = new JSDOM("");
  const view = {
    name: "HappyTeamSelectGeneralWindow",
    selfSeatUI: {},
    partnerSeatUI: {},
    panel: cards({ GeneralID: 1095 }, { GeneralID: 1245 }),
  };
  const table = new (class TableGameScene {})();
  const ownSeat = { IsSelf: true, FixedViewId: 3, Index: 0 };
  Object.defineProperty(ownSeat, "PlayerInfo", {
    get() {
      assert.fail("不应读取玩家资料");
    },
  });
  table.SelfSeatUi = { Seat: ownSeat };
  const page = stageWith(view, table);
  const capture = () => captureSelectionSample(window.document, page);
  try {
    view.tipTxt = { text: "等待队友选将" };
    assert.equal(capture().selection.selfSeat, 3);
    assert.equal(capture().structure.runtime.shared.seatSource, "table-seat");
    ownSeat.IsSelf = false;
    assert.equal(capture().selection.readiness, "missing-seats");
    table.sceneIsActivate = false;
    for (const text of [
      "你是 第３个 行动，请选择武将",
      "你是 <span style = 'color: red'>第三个</span> 行动。等待队友选将",
      "你为三号位：请等待队友",
    ]) {
      view.tipTxt = { text };
      assert.equal(capture().selection.selfSeat, 3, text);
      assert.equal(capture().structure.runtime.shared.seatSource, "action-tip");
    }
    view.tipTxt = { _innerHTML: "等待第一个行动的队友。private-text" };
    view.orderTip = {
      texture: { url: "res/ui/newStyleSelectGeneral_turn3.png?private-query" },
    };
    assert.equal(capture().structure.runtime.shared.seatSource, "order-icon");
    assert.equal(capture().selection.selfSeat, 3);
    view.tipTxt = { text: "你是第一个行动" };
    assert.equal(capture().selection.selfSeat, 1);
    view.partnerSeatUI = seat("二号位");
    const conflict = capture();
    assert.equal(conflict.selection.readiness, "missing-seats");
    assert.equal(conflict.structure.runtime.shared.seatConflict, true);
    assert.equal(conflict.status, "structure-only");
    assert.doesNotMatch(
      JSON.stringify(conflict),
      /private|newStyleSelectGeneral|等待队友/,
    );
  } finally {
    window.close();
  }
});

test("共用框缺座次仍交付十张卡及锁将，同局保留座次且退出后不会沿用", () => {
  const { window } = new JSDOM("");
  const ids = [509, 222, 1110, 2202, 1693, 1036, 1245, 1095, 1415, 1123];
  const renderers = ids.map((GeneralID) => ({ GeneralID }));
  const own = renderers[7],
    ally = renderers[6];
  own.selectTag = { texture: { url: "atlas/newStyleSelectGenera_team4.png" } };
  ally.selectTag = { texture: { url: "atlas/newStyleSelectGenera_team5.png" } };
  own.Confirm = false;
  ally.Confirm = true;
  const view = {
    name: "HappyTeamSelectGeneralWindow",
    selfSeatUI: {},
    partnerSeatUI: {},
    panel: cards(...renderers),
  };
  const page = stageWith(view);
  const adapter = createSelectionAdapter(window.document, page);
  try {
    const incomplete = adapter.snapshot();
    assert.equal(incomplete.readiness, "missing-seats");
    assert.deepEqual(
      incomplete.shared.map(({ id }) => id),
      ids,
    );
    assert.equal(incomplete.previews.self, 1095);
    assert.deepEqual(incomplete.locks.teammate, { state: "locked", id: 1245 });
    assert.equal(incomplete.self.length, 9);
    assert.equal(incomplete.teammate[0].id, 1245);
    assert.deepEqual(
      adapter.captureSample().structure.runtime.shared.selectionTags,
      { self: true, teammate: true },
    );

    view.tipTxt = { _innerHTML: "<b>你是第三个</b>行动，请选择你的武将" };
    const ready = adapter.snapshot();
    assert.equal(ready.readiness, "ready");
    view.tipTxt._innerHTML = "等待队友选择";
    assert.equal(adapter.snapshot().revision, ready.revision);
    assert.equal(
      adapter.captureSample().structure.runtime.shared.seatSource,
      "retained",
    );
    view.selfConfirm = 1;
    view.selfSelectGeneralID = 1095;
    assert.deepEqual(adapter.snapshot().locks.self, {
      state: "locked",
      id: 1095,
    });
    assert.equal(adapter.snapshot().shared.length, 10);

    view.isEnterGame = true;
    assert.equal(adapter.snapshot().readiness, "inactive");
    view.isEnterGame = false;
    const next = adapter.snapshot();
    assert.ok(next.round > ready.round);
    assert.equal(next.readiness, "missing-seats");
    assert.equal(next.selfSeat, null);
  } finally {
    adapter.destroy();
    window.close();
  }
});

test("共用将框保持物理卡片坐标，中央避让大卡、原生选择标签和倒计时", () => {
  const { window } = new JSDOM(
    '<canvas id="layaCanvas" width="1000" height="600"></canvas>',
  );
  const { document } = window;
  document.querySelector("canvas").getBoundingClientRect = () => ({
    left: 0,
    top: 0,
    width: 1000,
    height: 600,
  });
  const sprite = (x, y, width, height) => ({
    width,
    height,
    localToGlobal: (point) => ({ x: point.x + x, y: point.y + y }),
  });
  const view = {
    name: "HappyTeamSelectGeneralWindow",
    selfSeatUI: seat("3号位", {
      GeneralID: 1095,
      isConfirm: true,
      nameBg: sprite(600, 304, 220, 25),
      nameLabel: sprite(602, 308, 216, 16),
      officialTag: sprite(675, 336, 60, 21),
      ...sprite(635, 125, 160, 170),
    }),
    partnerSeatUI: {
      ...sprite(275, 125, 165, 170),
      nameBg: sprite(245, 304, 225, 25),
    },
    panel: cards(
      {
        GeneralID: 1095,
        selectTag: sprite(300, 435, 90, 20),
        ...sprite(300, 375, 85, 85),
      },
      {
        GeneralID: 1245,
        clientRecommendTag: sprite(400, 350, 90, 20),
        ...sprite(400, 375, 85, 85),
      },
      { GeneralID: 999999, ...sprite(500, 375, 85, 85) },
    ),
    countDownUI: sprite(390, 525, 220, 14),
  };
  const sideName = sprite(825, 308, 160, 21);
  Object.defineProperty(sideName, "text", {
    get() {
      assert.fail("只应读取名称控件的矩形");
    },
  });
  const scene = new (class TableGameScene {})();
  scene.seatContainer = {
    seatUIs: [
      {
        seatAvatar: sprite(860, 220, 100, 80),
        otherTopManager: { playerNameTxt: sideName },
      },
    ],
  };
  const page = stageWith(view, scene);
  page.Laya.Point = class {
    constructor(x, y) {
      this.x = x;
      this.y = y;
    }
  };
  Object.assign(page.Laya.stage, { clientScaleX: 1, clientScaleY: 1 });
  try {
    const { layout } = readLayaSelection(page, { document });
    assert.equal(layout.poolKind, "shared");
    assert.equal(layout.center.x, 537.5);
    assert.equal(layout.center.top, 125);
    assert.deepEqual(layout.self, [layout.shared[0]]);
    assert.deepEqual(layout.teammate, [layout.shared[1]]);
    assert.equal(layout.self[0].rect.y, 375);
    for (const x of [
      275, 635, 300, 400, 500, 390, 600, 602, 675, 245, 825, 860,
    ]) {
      assert.ok(layout.center.obstacles.some((rect) => rect.x === x));
    }
    assert.deepEqual(layout.center.regions, [
      { kind: "between-portraits", x: 440, y: 0, width: 195, height: 375 },
    ]);
    const sample = captureSelectionSample(document, page);
    assert.equal(sample.status, "selection-matched");
    assert.deepEqual(sample.selection.locks.self, {
      state: "locked",
      id: 1095,
    });
    assert.deepEqual(
      sample.structure.avatarLayout.shared.map(({ id }) => id),
      [1095, 1245],
    );
    assert.equal(sample.structure.avatarLayout.center, undefined);
  } finally {
    window.close();
  }
});

test("共用框仅底排能投影时，按采样画布居中，外框相交和队友座框消失仍可推荐", () => {
  const { window } = new JSDOM('<canvas id="layaCanvas" width="1630" height="1032"></canvas>');
  const { document } = window;
  document.querySelector("canvas").getBoundingClientRect = () => ({
    left: 17, top: 8, width: 1304, height: 825.6,
  });
  const sprite = (x, y, width, height) => ({
    width, height, localToGlobal: p => ({ x: x + p.x, y: y + p.y }),
  });
  const ids = [509, 222, 1110, 2202, 1693, 1036, 1245, 1095, 1415, 1123];
  const view = {
    name: "HappyTeamSelectGeneralWindow",
    tipTxt: { text: "你是第一个行动，请选择你的武将" },
    selfSeatUI: { confirmBtn: sprite(950, 322, 106, 45) },
    partnerSeatUI: {},
    panel: cards(...ids.map((GeneralID, i) => ({
      GeneralID, ...sprite(135 + 141 * i, 607, 0, 0),
      getSelfBounds: () => ({ x: 0, y: 0, width: 106, height: 106 }),
    }))),
  };
  const page = stageWith(view);
  page.Laya.Point = class { constructor(x, y) { this.x = x; this.y = y; } };
  Object.assign(page.Laya.stage, { clientScaleX: 1, clientScaleY: 1 });
  const read = () => readLayaSelection(page, { track: true, document });
  try {
    const { layout } = read();
    assert.equal(layout.shared.length, 10);
    assert.equal(layout.center?.x, 669);
    assert.equal(layout.center.rankBox.x, 1077);
    assert.ok(Math.abs(layout.center.rankBox.y - 220) < 0.01);
    assert.equal(layout.rowControls.length, 0);
    assert.ok(layout.center.regions[0].width >= 145);
    assert.ok(layout.center.obstacles.some(rect => rect.x === 777));
    Object.assign(view.selfSeatUI, sprite(700, 127, 430, 331));
    Object.assign(view.partnerSeatUI, sprite(500, 127, 430, 331));
    assert.deepEqual(read().layout.center, layout.center);
    view.partnerSeatUI.visible = false;
    assert.equal(read().selection.teammateSeat, 4);
    assert.equal(read().layout.center.x, 669);
    const sample = captureSelectionSample(document, page);
    assert.equal(sample.structure.runtime.shared.ranking.anchor, "shared-row");
    assert.equal(sample.structure.avatarLayout.center, undefined);
  } finally {
    window.close();
  }
});

test("共用框用固定卡面或底板补全缺失和偏宽座框，换将与特效不推移中线", () => {
  const { window } = new JSDOM('<canvas id="layaCanvas" width="1600" height="900"></canvas>');
  const { document } = window;
  document.querySelector("canvas").getBoundingClientRect = () => ({
    left: 0, top: 0, width: 1600, height: 900,
  });
  class Point {
    constructor(x, y) {
      this.x = x;
      this.y = y;
    }
  }
  const sprite = (x, y, width, height) => ({
    width, height, localToGlobal: (point) => new Point(x + point.x, y + point.y),
  });
  const confirmBtn = sprite(942, 255, 106, 45);
  const leftAvatar = {
    ...sprite(454, 63, 370, 278),
    contentSp: sprite(510, 95, 196, 250),
  };
  const rightAvatar = {
    ...sprite(817, 40, 330, 304),
    contentSp: sprite(893, 95, 196, 250),
  };
  Object.defineProperty(rightAvatar, "skeleton", {
    get() {
      assert.fail("固定榜单无需读取动态特效节点");
    },
  });
  const leftName = {
    ...sprite(468, 347, 176, 26),
    textWidth: 350,
    align: "center",
  };
  Object.defineProperty(leftName, "text", {
    get() {
      assert.fail("不应读取玩家名称");
    },
  });
  const ids = [509, 222, 44, 2202, 1693, 1036, 1245, 1095, 1415, 1123];
  const renderers = ids.map((GeneralID, index) => ({
    GeneralID,
    ...sprite(120 + index * 139, 544, 103, 103),
  }));
  const ally = renderers[2];
  ally.selectTag = { texture: { url: "atlas/newStyleSelectGenera_team5.png" } };
  ally.Confirm = false;
  const view = {
    name: "HappyTeamSelectGeneralWindow",
    selfSeatUI: seat("1号位", {
      ...sprite(760, 72, 390, 315),
      bg: { ...sprite(893, 95, 196, 250), visible: false },
      generalUI: { generalSkinAvatar: rightAvatar },
      GeneralID: 1095,
      confirmBtn,
      nameBg: sprite(879, 349, 270, 30),
    }),
    partnerSeatUI: seat("4号位", {
      localToGlobal: (point) => new Point(point.x + 510, point.y + 95),
      getSelfBounds() {
        assert.fail("定位不能读取座框内容的动画边界");
      },
      generalUI: { generalSkinAvatar: leftAvatar },
      GeneralID: 44,
      nameLabel: leftName,
      officialTag: sprite(540, 417, 125, 26),
    }),
    panel: cards(...renderers),
    countDownUI: sprite(500, 824, 600, 14),
    tipTxt: sprite(609, 790, 380, 24),
  };
  const table = new (class TableGameScene {})();
  table.seatContainer = {
    seatUIs: [
      { seatAvatar: sprite(145, 232, 75, 76) },
      {
        seatAvatar: sprite(1352, 232, 75, 76),
        otherTopManager: { peakGameTitleText: sprite(1322, 340, 134, 30) },
      },
    ],
  };
  const page = stageWith(view, table);
  page.Laya.Point = Point;
  Object.assign(page.Laya.stage, { clientScaleX: 1, clientScaleY: 1 });
  const read = () => readLayaSelection(page, { track: true, document });
  try {
    const { layout, locks, selection } = read();
    assert.equal(layout.shared.length, 10);
    assert.equal(layout.center.top, 95);
    assert.equal(layout.center.x, 799.5);
    assert.deepEqual(layout.center.regions, [
      { kind: "between-portraits", x: 706, y: 0, width: 187, height: 544 },
    ]);
    for (const bounds of [
      { x: 942, y: 255, width: 106, height: 45 },
      { x: 381, y: 347, width: 350, height: 26 },
      { x: 1322, y: 340, width: 134, height: 30 },
    ]) assert.ok(layout.center.obstacles.some((rect) =>
      Object.keys(bounds).every((key) => rect[key] === bounds[key]),
    ));
    for (const x of [454, 455, 790, 817])
      assert.ok(!layout.center.obstacles.some((rect) => rect.x === x));
    const fits = (region, box) => (
      box.x >= region.x && box.y >= region.y &&
      box.x + box.width <= region.x + region.width &&
      box.y + box.height <= region.y + region.height &&
      layout.center.obstacles.every((rect) =>
        box.x + box.width + 2 <= rect.x || box.x >= rect.x + rect.width + 2 ||
        box.y + box.height + 2 <= rect.y || box.y >= rect.y + rect.height + 2)
    );
    assert.ok(fits(layout.center.regions[0], { x: 711.5, y: 153, width: 176, height: 190 }));
    assert.deepEqual(locks.teammate, { state: "open", id: null });
    assert.equal(selection.previews.teammate, 44);
    assert.equal(selection.self.length, 10);
    view.partnerSeatUI.isConfirm = true;
    assert.deepEqual(read().locks.teammate, { state: "locked", id: 44 });
    assert.equal(read().selection.self.length, 9);
    assert.equal(read().selection.self.some(({ id }) => id === 44), false);
    const checkPosition = (center) => {
      assert.equal(center.x, layout.center.x);
      assert.equal(center.top, layout.center.top);
      assert.deepEqual(center.regions, layout.center.regions);
    };
    view.partnerSeatUI.bg = { ...sprite(510, 95, 196, 250), visible: false };
    view.partnerSeatUI.generalUI.generalSkinAvatar = null;
    checkPosition(read().layout.center);
    // Empty static image slots may have only intrinsic graphic bounds.
    view.partnerSeatUI.bg = {
      ...sprite(510, 95, 0, 0), visible: false,
      getSelfBounds: () => ({ x: 0, y: 0, width: 196, height: 250 }),
    };
    checkPosition(read().layout.center);
    const withoutEffect = read().layout.center;
    const movingEffect = sprite(680, 70, 310, 330);
    view.selfSeatUI.effect = movingEffect;
    for (const effectWidth of [95, 330, 500]) {
      movingEffect.width = effectWidth;
      assert.deepEqual(read().layout.center, withoutEffect);
    }
    view.selfSeatUI.GeneralID = 1245;
    view.selfSeatUI.generalUI.generalSkinAvatar.contentSp = sprite(881, 93, 214, 259);
    assert.equal(read().selection.previews.self, 1245);
    checkPosition(read().layout.center);
    view.selfSeatUI.generalUI.generalSkinAvatar.visible = false;
    view.selfSeatUI.bg.visible = true;
    checkPosition(read().layout.center);
    view.selfSeatUI.visible = false;
    checkPosition(read().layout.center);
  } finally {
    window.close();
  }
});

test("采样仅查看白名单，适配器保留不完整选将供手动补选", () => {
  const { window } = new JSDOM('<canvas width="1630" height="1032"></canvas>');
  const view = {
    name: "LowRankHappySelectGeneralWindow",
    selfSeatUI: seat("1号位"),
    selfGeneralPanel: cards({ GeneralID: 1234 }),
  };
  const unexpected = [];
  for (const key of [
    "PlayerInfo",
    "UID",
    "nickname",
    "token",
    "chat",
    "enemyPanel",
  ]) {
    Object.defineProperty(view, key, {
      enumerable: true,
      get() {
        unexpected.push(key);
        return "私人数据";
      },
    });
  }
  const page = stageWith(view);
  const adapter = createSelectionAdapter(window.document, page);
  try {
    assert.equal(adapter.snapshot().active, true);
    assert.deepEqual(adapter.snapshot().teammate, []);
    const sample = captureSelectionSample(window.document, page);
    assert.deepEqual(sample.structure.runtime, {
      engine: "Laya",
      window: "LowRankHappySelectGeneralWindow",
      visited: 2,
      classes: ["Stage"],
      controls: {
        orderView: false,
        selfSeat: true,
        teammateSeat: false,
        selfPanel: true,
        teammatePanel: false,
      },
    });
    assert.equal(sample.status, "structure-only");
    assert.deepEqual(sample.selection.self, [{ id: 1234, name: "周不疑" }]);
    assert.deepEqual(unexpected, []);
    assert.ok(!JSON.stringify(sample).includes("私人数据"));
    view.name = "私人数据";
    assert.equal(
      captureSelectionSample(window.document, page).structure.runtime.window,
      null,
    );
    assert.equal(adapter.snapshot().active, false);
  } finally {
    adapter.destroy();
    window.close();
  }
});

test("头像几何区分两块画布，换算平面节点与精灵，窗口缩放不重算胜率", async () => {
  const { window } = new JSDOM(
    '<canvas id="stats" width="4000" height="3000"></canvas><canvas id="game" width="1600" height="1000" style="object-fit:contain;object-position:50% 50%"></canvas>',
    { pretendToBeVisual: true },
  );
  const { document } = window;
  const canvas = document.getElementById("game");
  let displayWidth = 800;
  canvas.getBoundingClientRect = () => ({
    left: 72,
    top: 36,
    width: displayWidth,
    height: 600,
  });
  document.getElementById("stats").getBoundingClientRect = () => ({
    left: 0,
    top: 0,
    width: 1200,
    height: 800,
  });
  class Point {
    constructor(x, y) {
      this.x = x;
      this.y = y;
    }
  }
  const render = { localToGlobal: ({ x, y }) => ({ x: x + 100, y: y + 60 }) };
  const flat = {
    render,
    renderX: 20,
    renderY: 40,
    width: 100,
    height: 120,
    renderScaleX: 0.5,
    renderScaleY: 0.5,
  };
  const sprite = {
    width: 100,
    height: 120,
    localToGlobal: ({ x, y }) => ({ x: x + 350, y: y + 200 }),
  };
  const picked = {
    width: 110,
    height: 140,
    localToGlobal: ({ x, y }) => ({ x: x + 500, y: y + 100 }),
  };
  const view = {
    name: "NSHappySelectGeneralWindow",
    selfSeatUI: seat("4号位", {
      GeneralID: 420,
      generalUI: { generalSkinAvatar: sprite },
    }),
    partnerSeatUI: seat("1号位", {
      GeneralID: 1532,
      generalUI: { generalSkinAvatar: picked },
    }),
    panel: cards({
      GeneralID: 420,
      generalUI: { optImg: flat, recommendTex: sprite },
    }),
    partnerpanel: cards({ GeneralID: 1532, ...sprite }),
    countDownUI: sprite,
  };
  const page = stageWith(view);
  Object.assign(page.Laya, { Point, Render: { canvas } });
  page.Laya.stage.transform = { a: 2, b: 0, c: 0, d: 2, tx: 10, ty: 20 };
  const adapter = createSelectionAdapter(document, page);
  const layouts = [],
    selections = [];
  const removeSelection = adapter.subscribe((snapshot) =>
    selections.push(snapshot),
  );
  const removeLayout = adapter.subscribeLayout((layout) =>
    layouts.push(layout),
  );
  const nextPaint = () =>
    new Promise((resolve) => window.requestAnimationFrame(resolve));
  try {
    assert.deepEqual(layouts[0].canvas, {
      width: 1600,
      height: 1000,
      rect: { x: 72, y: 86, width: 800, height: 500 },
    });
    assert.deepEqual(layouts[0].self, [
      { id: 420, rect: { x: 197, y: 196, width: 50, height: 60 } },
    ]);
    assert.deepEqual(layouts[0].teammate[0].rect, {
      x: 427,
      y: 296,
      width: 100,
      height: 120,
    });
    assert.equal(layouts[0].reserved.length, 2);
    displayWidth = 640;
    window.dispatchEvent(new window.Event("resize"));
    await nextPaint();
    assert.deepEqual(layouts.at(-1).self[0].rect, {
      x: 172,
      y: 224,
      width: 40,
      height: 48,
    });
    assert.equal(layouts.at(-1).revision, layouts[0].revision);
    assert.equal(selections.length, 1);

    view.partnerConfirm = true;
    window.dispatchEvent(new window.Event("resize"));
    await nextPaint();
    assert.deepEqual(selections.at(-1).locks, {
      self: { state: "open", id: null },
      teammate: { state: "locked", id: 1532 },
    });
    assert.deepEqual(layouts.at(-1).teammate[0].rect, {
      x: 476,
      y: 224,
      width: 88,
      height: 112,
    });
    view.selfConfirm = true;
    assert.deepEqual(adapter.snapshot().locks.self, {
      state: "locked",
      id: 420,
    });
    const sample = captureSelectionSample(document, page);
    assert.equal(sample.structure.avatarLayout.teammate[0].id, 1532);
    assert.deepEqual(Object.keys(sample.structure.avatarLayout), [
      "canvas",
      "self",
      "teammate",
    ]);
    view.selfSeatUI.GeneralID = 987654;
    assert.deepEqual(adapter.snapshot().locks.self, {
      state: "unresolved",
      id: null,
    });
    const round = adapter.snapshot().round;
    view.isEnterGame = true;
    window.dispatchEvent(new window.Event("resize"));
    await nextPaint();
    assert.equal(layouts.at(-1), null);
    view.isEnterGame = false;
    assert.ok(adapter.snapshot().round > round);
  } finally {
    removeLayout();
    removeSelection();
    adapter.destroy();
    window.close();
  }
});

test("中间榜单避让可见大卡、不可选卡片、原生角标和倒计时", () => {
  const { window } = new JSDOM(
    '<canvas id="layaCanvas" width="1000" height="600"></canvas>',
  );
  const { document } = window;
  document.querySelector("canvas").getBoundingClientRect = () => ({
    left: 0,
    top: 0,
    width: 1000,
    height: 600,
  });
  const sprite = (x, y, width, height) => ({
    width,
    height,
    localToGlobal: (point) => ({ x: point.x + x, y: point.y + y }),
  });
  const view = {
    name: "NSHappySelectGeneralWindow",
    selfSeatUI: seat("4号位", {
      GeneralID: 420,
      ...sprite(250, 20, 125, 150),
      generalUI: { generalSkinAvatar: sprite(250, 20, 125, 150) },
    }),
    partnerSeatUI: seat("1号位", {
      GeneralID: 1532,
      ...sprite(630, 20, 125, 150),
      generalUI: { generalSkinAvatar: sprite(630, 20, 125, 150) },
    }),
    panel: cards(
      { GeneralID: 420, ...sprite(100, 350, 100, 120) },
      {
        GeneralID: 1234,
        CanSelect: false,
        generalUI: { recommendTex: sprite(320, 330, 80, 20) },
        ...sprite(270, 350, 100, 120),
      },
    ),
    partnerpanel: cards({ GeneralID: 1532, ...sprite(740, 350, 100, 120) }),
    countDownUI: sprite(400, 530, 200, 15),
  };
  const page = stageWith(view);
  page.Laya.Point = class {
    constructor(x, y) {
      this.x = x;
      this.y = y;
    }
  };
  Object.assign(page.Laya.stage, { clientScaleX: 1, clientScaleY: 1 });
  try {
    const layout = () => readLayaSelection(page, { document }).layout;
    const open = layout();
    assert.deepEqual(
      open.self.map(({ id }) => id),
      [420],
    );
    assert.equal(open.center.x, 502.5);
    assert.equal(open.center.portraitMidY, 95);
    for (const rect of [
      { x: 250, y: 20, width: 125, height: 150 },
      { x: 630, y: 20, width: 125, height: 150 },
      { x: 270, y: 350, width: 100, height: 120 },
      { x: 320, y: 330, width: 80, height: 20 },
      { x: 400, y: 530, width: 200, height: 15 },
    ]) {
      assert.ok(
        open.center.obstacles.some(
          (blocker) => JSON.stringify(blocker) === JSON.stringify(rect),
        ),
      );
    }
    view.selfConfirm = true;
    assert.equal(layout().self[0].rect.y, 20);
    view.selfSeatUI.generalUI.generalSkinAvatar = {
      ...sprite(190, 12, 362, 215),
      contentSp: sprite(250, 20, 125, 150),
    };
    assert.deepEqual(layout().self[0].rect, { x: 250, y: 20, width: 125, height: 150 });
    assert.equal(layout().center.x, open.center.x);
    view.partnerSeatUI.generalUI.generalSkinAvatar = sprite(630, 20, 125, 150);
    assert.equal(layout().center.x, open.center.x);
    assert.equal(layout().center.top, open.center.top);
    assert.deepEqual(layout().center.regions, open.center.regions);
    assert.ok(layout().center.obstacles.some(({ x }) => x === 630));
    assert.equal(
      captureSelectionSample(document, page).structure.avatarLayout.center,
      undefined,
    );
  } finally {
    window.close();
  }
});

test("分框和巅峰赛缺座框时从两侧候选卡测中缝，倒计时下面仍有中央纵带", () => {
  const { window } = new JSDOM('<canvas id="layaCanvas" width="1000" height="600"></canvas>');
  const { document } = window;
  document.querySelector("canvas").getBoundingClientRect = () => ({
    left: 0, top: 0, width: 1000, height: 600,
  });
  const sprite = (x, y, width, height) => ({
    width, height,
    localToGlobal: (point) => ({ x: point.x + x, y: point.y + y }),
  });
  const view = {
    name: "NSHappySelectGeneralWindow",
    orderView: { FixedViewId: 1 },
    partnerSeatUI: seat("4号位"),
    panel: cards(
      { GeneralID: 420, ...sprite(180, 375, 115, 95) },
      { GeneralID: 1234, ...sprite(300, 375, 115, 95) },
    ),
    partnerpanel: cards(
      { GeneralID: 1532, ...sprite(575, 380, 115, 95) },
      { GeneralID: 211, ...sprite(695, 380, 115, 95) },
    ),
    countDownUI: sprite(430, 80, 130, 36),
  };
  view.partnerPanel = view.partnerpanel;
  const page = stageWith(view);
  page.Laya.Point = class {
    constructor(x, y) {
      this.x = x;
      this.y = y;
    }
  };
  Object.assign(page.Laya.stage, { clientScaleX: 1, clientScaleY: 1 });
  try {
    const read = () => readLayaSelection(page, { document }).layout;
    const { center } = read();
    assert.equal(center.x, 495);
    assert.equal(center.top, 93.75);
    assert.deepEqual(center.regions, [
      { kind: "between-portraits", x: 415, y: 0, width: 160, height: 475 },
      { kind: "above-candidates", x: 0, y: 0, width: 1000, height: 375 },
    ]);
    assert.ok(center.obstacles.some(({ x, y }) => x === 430 && y === 80));
    const { y, height } = center.regions[0];
    assert.ok(y <= 118 && y + height >= 118 + 150);
    view.name = "PeakSelectGeneralWindow";
    assert.deepEqual(read().center, center);
    view.panel.CurDrawRenderers[0].GeneralID = 1095;
    assert.deepEqual(read().center, center);
    Object.assign(view.panel.CurDrawRenderers[1], sprite(460, 375, 115, 95));
    const touching = read().center;
    assert.equal(touching.x, 575);
    assert.equal(touching.regions[0].width, 0);
    assert.deepEqual(touching.regions[1], center.regions[1]);
  } finally {
    window.close();
  }
});

test("头像推荐仅接收当前选将轮次，旧请求返回时不会覆盖新一局", async () => {
  const compiled = await build({
    entryPoints: [
      fileURLToPath(new URL("../src/two-v-two/service.mjs", import.meta.url)),
    ],
    bundle: true,
    format: "esm",
    write: false,
    plugins: [
      {
        name: "worker-source",
        setup(builder) {
          builder.onResolve({ filter: /^stargazer-lineup-worker$/ }, () => ({
            path: "stub",
            namespace: "stub",
          }));
          builder.onLoad({ filter: /.*/, namespace: "stub" }, () => ({
            contents: 'export default "H4sIAAAAAAAACwMAAAAAAAAAAAA="',
          }));
        },
      },
    ],
  });
  const { createTwoVTwoService } = await import(
    "data:text/javascript;base64," +
      Buffer.from(compiled.outputFiles[0].contents).toString("base64")
  );
  const { window } = new JSDOM("", { pretendToBeVisual: true });
  let worker;
  window.Worker = class {
    constructor() {
      worker = this;
    }
    postMessage(request) {
      this.request = request;
    }
    terminate() {
      this.terminated = true;
    }
    respond() {
      const { id, query } = this.request;
      this.onmessage({
        data: {
          id,
          result: {
            round: query.round,
            revision: query.revision,
            mode: "both-open",
          },
        },
      });
    }
  };
  window.URL.createObjectURL = () => "blob:local-fixture";
  window.URL.revokeObjectURL = () => {};
  const view = {
    name: "NSHappySelectGeneralWindow",
    selfSeatUI: seat("4号位"),
    partnerSeatUI: seat("1号位"),
    panel: cards({ GeneralID: 420 }),
    partnerpanel: cards({ GeneralID: 1532 }),
  };
  const page = stageWith(view);
  const service = createTwoVTwoService(window, page);
  const unsubscribe = service.subscribeAvatarLayout(() => {});
  try {
    const first = service.getSelection();
    const current = service.recommendAvatars(first);
    assert.equal(worker.request.query.kind, "avatars");
    service.release();
    assert.equal(worker.terminated, undefined);
    worker.respond();
    assert.equal((await current).round, first.round);

    const delayed = service.recommendAvatars(first);
    page.Laya.stage = stageWith({ ...view }).Laya.stage;
    const second = service.getSelection();
    assert.ok(second.round > first.round && second.revision > first.revision);
    worker.respond();
    assert.equal(await delayed, null);
    assert.equal(await service.recommendAvatars(first), null);

    const sharedView = {
      name: "HappyTeamSelectGeneralWindow",
      tipTxt: { text: "等待队友选将" },
      selfSeatUI: {},
      partnerSeatUI: {},
      panel: cards({ GeneralID: 1095 }, { GeneralID: 1245 }),
    };
    page.Laya.stage = stageWith(sharedView).Laya.stage;
    const incomplete = service.getSelection();
    const previousRequest = worker.request;
    assert.equal(incomplete.readiness, "missing-seats");
    assert.equal(await service.recommendAvatars(incomplete), null);
    assert.equal(worker.request, previousRequest);
    assert.equal(incomplete.shared.length, 2);
    sharedView.tipTxt.text = "你是第三个行动，请选择武将";
    const ready = service.getSelection();
    const recommendation = service.recommendAvatars(ready);
    sharedView.tipTxt.text = "等待队友选将";
    assert.equal(worker.request.query.poolKind, "shared");
    worker.respond();
    assert.equal((await recommendation).revision, ready.revision);
    assert.equal(
      service.captureSample().structure.runtime.shared.seatSource,
      "retained",
    );
  } finally {
    unsubscribe();
    service.destroy();
    window.close();
  }
});
