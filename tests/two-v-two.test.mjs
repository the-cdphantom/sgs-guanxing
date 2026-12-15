import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { gunzipSync } from "node:zlib";
import { createHash } from "node:crypto";
import vm from "node:vm";
import { parse } from "acorn";
import { JSDOM } from "jsdom";
import manifest from "../assets/2v2/manifest.json" with { type: "json" };
import { createLineupIndex } from "../src/two-v-two/recommend.mjs";
import {
  captureSelectionSample,
  createSelectionAdapter,
} from "../src/two-v-two/selection.mjs";

test("内置月表与核对清单对账，包括严格大于 50 场的计数", async () => {
  const packed = await readFile(
    new URL("../assets/2v2/" + manifest.payload, import.meta.url),
  );
  assert.equal(
    createHash("sha256").update(packed).digest("hex"),
    manifest.payloadSha256,
  );
  const { rows } = JSON.parse(gunzipSync(packed));
  assert.equal(rows.length, manifest.rows);
  assert.ok(manifest.names.length > 0);
  const totals = rows.reduce(
    (out, row) => {
      out.wins += row[3];
      out.matches += row[4];
      out.over50 += Number(row[4] > 50);
      return out;
    },
    { wins: 0, matches: 0, over50: 0 },
  );

  assert.deepEqual(
    [manifest.wins, manifest.matches, manifest.over50],
    Object.values(totals),
  );
  if (
    manifest.workbookSha256 ===
      "514db4abad338ad2a6edede35181b6982e0185fc9d13f5853d438518f48957d1" &&
    !manifest.nameStatus.reviewed
  ) {
    assert.equal(manifest.names.length, 775);
    assert.equal(rows.length, 227140);
    assert.deepEqual(totals, {
      wins: 3725993,
      matches: 7097802,
      over50: 24348,
    });
    assert.deepEqual(manifest.nameStatus, {
      ambiguous: 353,
      unique: 403,
      unmatched: 19,
    });
    if (manifest.configSha256 === "3ce6b9e187145ee96be796efcc85220fa4a28fdc43fc65c2a89967d3bdda45ca") {
      const lookup = id => manifest.names[manifest.idToNameIndex[id]];
      assert.equal(new Set(Object.values(manifest.idToNameIndex)).size, 755);
      assert.equal(Object.keys(manifest.idToNameIndex).length, 781);
      assert.equal(manifest.runtimeResolved, 352);
      assert.equal(lookup(2), "关羽");
      assert.equal(lookup(61), "界关羽");
      for (const [name, formal, trial] of [
        ["SP赵云",524,1252], ["神关羽",201,281], ["神刘备",209,282],
        ["神张辽",211,280], ["谋周瑜",1630,1921], ["谋程昱",1681,1922],
        ["谋胡车儿",1663,1664], ["鲍三娘",515,1253],
      ]) {
        assert.equal(lookup(formal), name);
        assert.equal(lookup(trial), undefined);
      }
      for (const [id, name] of [
        [294,"曹植"], [1406,"界曹植"], [1341,"乐曹植"], [1724,"伍孚"], [445,"张梁"],
        [51,"张郃"], [1729,"荀勖"], [423,"蔡邕"], [1741,"谋胡烈"],
        [2044,"丁奉"], [1990,"丁奉"], [1731,"于毒"], [1732,"于毒"],
      ]) assert.equal(lookup(id), name);
      for (const id of [1340,1721,1410,1621,1730,1403,20700,20715,342]) assert.equal(lookup(id), undefined);
    }
  }
});

test("推荐保留座次与先后手方向，50 场过滤、51 场保留，并区分手动名和未审阅 ID", () => {
  const index = createLineupIndex(
    {
      rows: 5,
      names: ["甲", "乙", "丙", "丁"],
      month: "2026-11",
      idToNameIndex: { 10: 0 },
    },
    [
      [0, 0, 1, 50, 50],
      [0, 0, 2, 44, 51],
      [0, 0, 3, 1, 1],
      [0, 1, 0, 0, 53],
      [1, 0, 1, 51, 51],
    ],
  );
  const query = {
    revision: 8,
    order: "first",
    odd: [{ id: 10, name: "甲" }],
    even: ["乙", "丙", "丁"],
  };
  const standard = index(query);
  assert.equal(standard.revision, 8);
  assert.equal(standard.lowSampleCount, 2);
  assert.deepEqual(
    standard.entries.map(({ even, wins, total }) => [even, wins, total]),
    [["丙", 44, 51]],
  );
  assert.deepEqual(
    index({ ...query, odd: ["乙"], even: ["甲"] }).entries.map(
      ({ rate }) => rate,
    ),
    [0],
  );
  assert.deepEqual(
    index({ ...query, order: "second", even: ["乙"] }).entries.map(
      ({ total }) => total,
    ),
    [51],
  );
  assert.equal(
    index({ ...query, odd: [{ id: 999, name: "甲" }] }).unknownOdd,
    1,
  );
  assert.equal(index({ ...query, odd: ["甲"], even: ["甲"] }).eligibleCount, 0);
  assert.equal(
    index({ ...query, includeLow: true, even: ["丙", "丁"] }).entries[0].even,
    "丙",
  );
  assert.equal(
    index({ ...query, includeLow: true, even: ["丙", "丁"], sort: "rate" })
      .entries[0].even,
    "丁",
  );
  assert.throws(
    () =>
      createLineupIndex({ rows: 2, names: ["甲", "乙"] }, [
        [0, 0, 1, 1, 1],
        [0, 0, 1, 1, 1],
      ]),
    /键或计数/,
  );
});

test("真实构建内联的组阵 Worker 第一次查询才解压，后续复用结果", async () => {
  const source = await readFile(
    new URL("../dist/yjcm-stargazer.user.js", import.meta.url),
    "utf8",
  );
  const tree = parse(source, { ecmaVersion: "latest" });
  // The startup error boundary wraps the main IIFE in a try block.
  const statements = tree.body
    .flatMap(node => node.type === "TryStatement" ? node.block.body : [node])
    .flatMap(node => node.expression?.callee?.body?.body ?? []);
  const embedded = statements
    .flatMap((node) => node.declarations || [])
    .map(({ init }) => init?.value)
    .filter((value) => typeof value === "string" && value.startsWith("H4sI"))
    .map((value) => gunzipSync(Buffer.from(value, "base64")).toString("utf8"))
    .find((value) => value.includes("loadIndex") && value.includes("createLineupIndex"));
  assert.ok(embedded, "重新构建后应包含独立推荐 Worker");
  let decoded = 0,
    response;
  const self = {
    postMessage: (value) => {
      response = value;
    },
  };
  vm.runInNewContext(embedded, {
    self,
    TextDecoder,
    Uint8Array,
    atob(value) {
      decoded++;
      return atob(value);
    },
  });
  assert.equal(decoded, 0);
  const packed = await readFile(
    new URL("../assets/2v2/" + manifest.payload, import.meta.url),
  );
  const sample = JSON.parse(gunzipSync(packed)).rows.find((row) => row[4] > 50);
  const [order, odd, even, wins, total] = sample;
  const query = {
    revision: 10,
    order: order ? "second" : "first",
    odd: [manifest.names[odd]],
    even: [manifest.names[even]],
  };
  self.onmessage({ data: { id: 1, query } });
  assert.equal(response.id, 1);
  assert.equal(response.error, undefined);
  assert.equal(response.result.entries[0].wins, wins);
  assert.equal(response.result.entries[0].total, total);
  self.onmessage({ data: { id: 2, query } });
  assert.equal(response.id, 2);
  self.onmessage({
    data: {
      id: 3,
      query: {
        kind: "avatars",
        round: 7,
        revision: 11,
        order: "first",
        selfSeat: 4,
        teammateSeat: 1,
        self: [{ id: 420 }],
        teammate: [{ id: 1600 }],
        locks: {
          self: { state: "locked", id: 420 },
          teammate: { state: "open", id: null },
        },
      },
    },
  });
  assert.equal(response.id, 3);
  assert.equal(response.error, undefined);
  assert.equal(response.result.mode, "self-locked");
  assert.equal(response.result.round, 7);
  assert.equal(response.result.teammate[0].options[0].total, 234);
  assert.equal(response.result.topPairs.length, 1);
  assert.equal(response.result.topPairs[0].selfName, "戏志才");
  assert.equal(response.result.topPairs[0].teammateName, "星曹仁");
  assert.equal(response.result.topPairs[0].wins, 128);

  const shared = [509, 222, 1110, 2202, 1693, 1036, 1245, 1095, 1415, 1123].map(
    (id) => ({ id }),
  );
  self.onmessage({
    data: {
      id: 4,
      query: {
        kind: "avatars",
        poolKind: "shared",
        modeName: "2v2 组队共用将框",
        round: 8,
        revision: 12,
        order: "second",
        selfSeat: 3,
        teammateSeat: 2,
        self: shared,
        teammate: shared,
        locks: {
          self: { state: "open", id: null },
          teammate: { state: "locked", id: 1245 },
        },
      },
    },
  });
  assert.equal(response.id, 4);
  assert.equal(response.error, undefined);
  assert.equal(response.result.poolKind, "shared");
  assert.equal(response.result.mode, "teammate-locked");
  assert.equal(response.result.self.length, 9);
  assert.ok(response.result.topPairs.length);
  assert.ok(
    response.result.topPairs.every(
      ({ selfId, teammateId }) => selfId !== 1245 && teammateId === 1245,
    ),
  );
  assert.equal(decoded, 1);
});

test("采样按白名单导出，拒绝无关字段、出框未知名字、敌方候选及隐藏控件", () => {
  const dom = new JSDOM(
    '<main data-2v2-selection data-mode-id="8" data-phase="selecting" data-team-order="first" data-self-seat="1" data-teammate-seat="4" data-user-id="private-uid"><div data-seat="1"><b data-general-id="1" data-general-name="private-name">private-text</b><b data-general-id="2" hidden></b></div><div data-seat="4"><b data-general-id="3"></b><b data-general-id="98765432"></b></div><div data-seat="2"><b data-general-id="4" data-general-name="private-opponent"></b></div><canvas width="800" height="600"></canvas><p title="private-token">private-chat</p></main>',
    { url: "https://web.sanguosha.com/10/pc/?private-query=true" },
  );
  const { document, HTMLElement } = dom.window;
  HTMLElement.prototype.getClientRects = function () {
    return this.hidden ? [] : [{}];
  };
  try {
    const sample = captureSelectionSample(document);
    assert.deepEqual(sample, {
      schema: 1,
      status: "selection-matched",
      selection: {
        active: true,
        modeId: 8,
        modeName: "2v2排位赛",
        poolKind: "split",
        phase: "selecting",
        order: "first",
        selfSeat: 1,
        teammateSeat: 4,
        self: [{ id: 1, name: null }],
        teammate: [{ id: 3, name: null }],
      },
      structure: {
        canvas: [{ width: 800, height: 600 }],
        selectionControls: 1,
        seatControls: 3,
        generalControls: 4,
        listboxes: 0,
        dialogs: 0,
      },
    });
    assert.doesNotMatch(JSON.stringify(sample), /private|chat|token|98765432/i);
    document.querySelector("main").setAttribute("data-phase", "finished");
    const afterSelection = captureSelectionSample(document);
    assert.equal(afterSelection.selection, null);
    assert.equal(afterSelection.status, "structure-only");
  } finally {
    dom.window.close();
  }
});

test("选将适配契约覆盖休闲、排位、巅峰，座次未匹配时停在待补选状态", () => {
  const dom = new JSDOM(
    '<main data-2v2-selection data-phase="selecting" data-self-seat="1" data-teammate-seat="3"></main>',
  );
  const { document, HTMLElement } = dom.window;
  HTMLElement.prototype.getClientRects = () => [{}];
  const adapter = createSelectionAdapter(document);
  try {
    const root = document.querySelector("main");
    let revision = 0;
    for (const mode of [20, 8, 191]) {
      root.setAttribute("data-mode-id", String(mode));
      const current = adapter.snapshot();
      assert.equal(current.active, true);
      assert.equal(current.order, null);
      assert.equal(current.teammateSeat, null);
      assert.ok(current.revision > revision);
      revision = current.revision;
    }
    root.setAttribute("data-mode-id", "99999");
    assert.equal(adapter.snapshot().active, false);
  } finally {
    adapter.destroy();
    dom.window.close();
  }
});
