import { installWorker } from "./worker-harness.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { JSDOM } from "jsdom";
import { IDBFactory } from "fake-indexeddb";
import { zipSync, strToU8 } from "fflate";
import { Store, unpack } from "../src/storage.mjs";
import { buildReport } from "../src/core.mjs";
test("快照、报告原子存储；历史最多四份；重复检测保留最近变化", async () => {
  const store = new Store(new IDBFactory());
  let state;
  for (let i = 0; i < 7; i++) {
    const current = {
      schema: 2,
      hash: String(i),
      source: "https://example.com/Config.sgs",
      capturedAt: new Date().toISOString(),
      tables: { "A.sgs": { Rows: [{ ID: 1, value: i }] } },
    };
    const previous = state ? unpack(state.snapshot) : null;
    const report = buildReport(previous, current);
    state = await store.commit(current.source, current, report, state);
  }
  assert.equal(state.history.length, 4);
  assert.ok(state.lastChanges);
  const s = unpack(state.snapshot);
  state = await store.commit(s.source, s, buildReport(s, s), state);
  assert.equal(state.history.length, 4);
  assert.equal(unpack(state.lastChanges).diff.modified.length, 1);
  assert.equal((await store.get("source:" + s.source)).hash, "6");
  store.close();
});
test("独立打包插件在无宿主页面完成检测、搜索、配色和失败保护", async () => {
  const dom = new JSDOM("<!doctype html><body></body>", {
    url: "https://web.sanguosha.com/10/pc/index.html",
    runScripts: "outside-only",
    pretendToBeVisual: true,
  });
  const w = dom.window;
  const workers = installWorker(w, { now: Date.parse("2026-10-10T08:00:00Z") });
  let fetches = 0;
  let fail = false;
  Object.defineProperty(w, "crypto", { value: globalThis.crypto });
  Object.assign(w, {
    indexedDB: new IDBFactory(),
    TextEncoder,
    TextDecoder,
    structuredClone,
    WebAssembly,
    Response,
    AbortController,
  });
  // Align typed arrays for Node fflate and WASM while emulating the browser main world.
  for (const key of [
    "ArrayBuffer",
    "Uint8Array",
    "Uint32Array",
    "Int8Array",
    "Int16Array",
    "Uint16Array",
    "Int32Array",
    "Float32Array",
    "Float64Array",
    "DataView",
  ])
    w[key] = globalThis[key];
  const tables = {
    "GameGeneralConfig.sgs": {
      GeneralConf: [{ GeneralID: 1, GeneralName: "刘备" }],
    },
    "Skills.sgs": { SpellDesc: [{ SpellId: 31, Name: "仁德" }] },
    "GameItemConfig.sgs": { Items: [{ ItemID: 1, ItemName: "道具" }] },
    "TaskConfig.sgs": {
      TaskConf: [
        {
          TaskID: 1,
          TaskName: "测试活动",
          TaskStartTimeStr: "2026-10-04",
          TaskFinishEndTimeStr: "2026-10-11",
        },
      ],
    },
  };
  const bytes = zipSync(
    Object.fromEntries(
      Object.entries(tables).map(([k, v]) => [k, strToU8(JSON.stringify(v))]),
    ),
  );
  w.fetch = async () => {
    fetches++;
    return fail
      ? new Response("blocked", { status: 403 })
      : new Response(bytes);
  };
  w.GM_xmlhttpRequest = (options) => {
    assert.equal(options.anonymous, true);
    if (options.responseType === "arraybuffer") {
      options.onload({ status: fail ? 403 : 200, response: bytes.buffer });
      return;
    }
    assert.match(options.url, /^https:\/\/x\.sanguosha\.com\/news\//);
    const html = options.url.endsWith("/activity")
      ? '<ul class="press-list"><li><a href="/news/20260929_3980_1514.html"><div class="press-name">10.1-10.10 金秋活动</div></a></li></ul>'
      : '<div class="press-title">10.1-10.10 金秋活动</div><div class="press-content"><h2>二、稀世珍宝</h2><p><strong>武庙礼盒</strong></p><table><tr><td>道具</td><td>概率</td></tr><tr><td>测试道具</td><td>1%</td></tr></table></div>';
    options.onload({ status: 200, responseText: html });
  };
  const bundle = await fs.readFile(
    new URL("../dist/yjcm-stargazer.user.js", import.meta.url),
    "utf8",
  );
  assert.doesNotMatch(bundle, /__JND/);
  assert.match(bundle, /\/\/ @namespace\s+local\.yjcm\.stargazer/);
  assert.match(bundle, /\/\/ @name\s+观星问计/);
  w.eval(bundle);
  w.eval(bundle);
  const until = async (predicate) => {
    for (let i = 0; i < 200; i++) {
      if (predicate()) return;
      await new Promise((r) => setTimeout(r, 25));
    }
    assert.fail("UI timeout");
  };
  try {
    await until(() => w.document.querySelector("#yjcm-stargazer-root"));
    const ui = w.document.querySelector("#yjcm-stargazer-root").shadowRoot;
    assert.match(ui.querySelector(".launch").textContent, /观星问计/);
    await until(() =>
      ui.querySelector(".status").textContent.includes("点「立即检测」拉取最新活动"),
    );
    assert.equal(fetches, 0);
    assert.equal(workers.created, 0);
    assert.equal(
      ui.querySelector('[data-setting="scanOnOpen"]').checked,
      false,
    );
    ui.querySelector(".launch").click();
    await until(() => !ui.querySelector('[data-act="scan"]').disabled);
    ui.querySelector('[data-act="scan"]').click();
    await until(() =>
      ui.querySelector(".status").textContent.includes("检测完成"),
    );
    assert.equal(w.document.querySelectorAll("#yjcm-stargazer-root").length, 1);
    assert.ok(
      ui.querySelector(".summary").textContent.includes("首次检测完成"),
    );
    assert.equal(ui.querySelector(".panel").hidden, false);
    assert.equal(ui.querySelector('[data-setting="auto"]').checked, false);
    assert.equal(ui.querySelector(".tab").value, "ongoing");
    assert.match(ui.querySelector(".content table").textContent, /测试活动/);
    ui.querySelector('[data-act="expand"]').click();
    assert.ok(ui.querySelector(".panel").classList.contains("expanded"));
    ui.querySelector(".content").dispatchEvent(
      new w.KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    );
    assert.equal(
      ui.querySelector(".panel").classList.contains("expanded"),
      false,
    );
    assert.equal(ui.querySelector(".panel").hidden, false);
    const theme = ui.querySelector(".theme");
    theme.value = "light";
    theme.dispatchEvent(new w.Event("change"));
    assert.equal(ui.host.dataset.theme, "light");
    const search = ui.querySelector(".search");
    search.value = "绝不会匹配的名称";
    search.dispatchEvent(new w.Event("input"));
    assert.equal(ui.querySelector(".content table"), null);
    search.value = "";
    search.dispatchEvent(new w.Event("input"));
    assert.ok(ui.querySelector(".content table"));
    const scope = ui.querySelector(".tab");
    scope.value = "upcoming";
    scope.dispatchEvent(new w.Event("change"));
    assert.equal(ui.querySelector(".content table"), null);
    scope.value = "official";
    scope.dispatchEvent(new w.Event("change"));
    assert.match(ui.querySelector(".content").textContent, /武庙礼盒/);
    scope.value = "landlord";
    scope.dispatchEvent(new w.Event("change"));
    assert.match(ui.querySelector(".content").textContent, /这次没读到斗地主分数/);
    scope.value = "intel";
    scope.dispatchEvent(new w.Event("change"));
    assert.match(ui.querySelector(".content").textContent, /这次没读到武将资料/);
    scope.value = "ongoing";
    scope.dispatchEvent(new w.Event("change"));
    ui.querySelector('[data-act="scan"]').click();
    await until(() => !ui.querySelector('[data-act="scan"]').disabled);
    assert.ok(
      ui
        .querySelector(".status")
        .textContent.includes("新增 0 / 修改 0 / 删除 0"),
    );
    assert.equal(workers.active, 0);
    const savedStore = new Store(w.indexedDB);
    ui.querySelector('[data-setting="scanOnOpen"]').checked = true;
    ui.querySelector('[data-setting="auto"]').checked = false;
    ui.querySelector('[data-act="save"]').click();
    await until(() =>
      ui.querySelector(".status").textContent.includes("设置已保存"),
    );
    const settings = await savedStore.get("settings");
    assert.equal(settings.scanOnOpen, true);
    assert.equal(settings.auto, false);
    savedStore.close();
    const supportedWorker = w.Worker;
    w.Worker = class {
      constructor() {
        throw new Error("Worker blocked");
      }
    };
    ui.querySelector('[data-act="scan"]').click();
    await until(() =>
      ui.querySelector(".status").textContent.includes("后台处理失败"),
    );
    assert.ok(ui.querySelector(".content table"));
    w.Worker = supportedWorker;
    fail = true;
    ui.querySelector('[data-act="scan"]').click();
    await until(() =>
      ui.querySelector(".status").textContent.includes("HTTP 403"),
    );
    assert.ok(ui.querySelector(".summary").textContent.includes("配置文件"));
    ui.querySelector('[data-act="close"]').click();
    assert.equal(ui.querySelector(".panel").hidden, true);
    w.dispatchEvent(new w.PageTransitionEvent("pagehide", { persisted: true }));
    assert.equal(w.document.querySelector("#yjcm-stargazer-root"), null);
    assert.equal(workers.active, 0);
    w.dispatchEvent(new w.PageTransitionEvent("pageshow", { persisted: true }));
    assert.ok(w.document.querySelector("#yjcm-stargazer-root"));
    w.dispatchEvent(new w.PageTransitionEvent("pagehide"));
  } finally {
    workers.dispose();
    dom.window.close();
  }
});

test("外壳已有游戏 iframe 时跳过挂载，移除后恢复唯一入口", async () => {
  const html =
    '<iframe src="https://web.sanguosha.com/10/pc/index.php"></iframe><div id="legacy-view"></div>';
  const dom = new JSDOM(html, {
    url: "https://web.sanguosha.com/10/pc/index.html",
    runScripts: "outside-only",
  });
  const w = dom.window;
  Object.defineProperty(w, "indexedDB", { value: new IDBFactory() });
  try {
    w.eval(
      await fs.readFile(
        new URL("../dist/yjcm-stargazer.user.js", import.meta.url),
        "utf8",
      ),
    );
    w.document.dispatchEvent(new w.Event("DOMContentLoaded"));
    assert.equal(w.document.querySelector("#yjcm-stargazer-root"), null);
    w.document.querySelector("iframe").remove();
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(w.document.querySelectorAll("#yjcm-stargazer-root").length, 1);
    assert.ok(w.document.querySelector("#legacy-view"));
    w.dispatchEvent(new w.PageTransitionEvent("pagehide"));
    assert.equal(w.document.querySelector("#yjcm-stargazer-root"), null);
  } finally {
    dom.window.close();
  }
});

test("同源游戏框把控件挂到外层，2v2 仍从游戏框读取，卸载后恢复唯一入口", async () => {
  const source = await fs.readFile(
    new URL("../dist/yjcm-stargazer.user.js", import.meta.url),
    "utf8",
  );
  const dom = new JSDOM('<iframe src="/10/pc/index.php"></iframe>', {
    url: "https://web.sanguosha.com/10/pc/index.html",
    runScripts: "outside-only",
    pretendToBeVisual: true,
  });
  const outer = dom.window;
  const frame = outer.document.querySelector("iframe");
  const game = frame.contentWindow;
  const database = new IDBFactory();
  for (const win of [outer, game])
    Object.defineProperty(win, "indexedDB", { value: database });
  game.document.open();
  game.document.write(
    '<!doctype html><body><main data-2v2-selection data-mode-id="8" data-phase="selecting" data-team-order="first" data-self-seat="1" data-teammate-seat="4"></main></body>',
  );
  game.document.close();
  game.HTMLElement.prototype.getClientRects = () => [{}];
  const rootId = "yjcm-stargazer-root";
  try {
    outer.eval(source);
    outer.document.dispatchEvent(new outer.Event("DOMContentLoaded"));
    game.eval(source);
    game.document.dispatchEvent(new game.Event("DOMContentLoaded"));
    assert.equal(outer.document.querySelectorAll(`#${rootId}`).length, 1);
    assert.equal(game.document.getElementById(rootId), null);
    const panel = outer.document.getElementById(rootId).shadowRoot;
    panel.querySelector(".launch").click();
    panel.querySelector('[data-act="open-2v2"]').click();
    const manual = outer.document.getElementById("yjcm-stargazer-2v2-root");
    assert.match(
      manual.shadowRoot.querySelector(".selection").textContent,
      /己方 1 号位/,
    );
    assert.equal(game.document.getElementById(manual.id), null);

    game.dispatchEvent(new game.PageTransitionEvent("pagehide"));
    assert.equal(outer.document.getElementById(rootId), null);
    game.dispatchEvent(new game.PageTransitionEvent("pageshow"));
    assert.equal(outer.document.querySelectorAll(`#${rootId}`).length, 1);
    frame.remove();
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(outer.document.querySelectorAll(`#${rootId}`).length, 1);
    outer.dispatchEvent(new outer.PageTransitionEvent("pagehide"));
    assert.equal(outer.document.getElementById(rootId), null);
  } finally {
    dom.window.close();
  }
});
