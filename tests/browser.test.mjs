import { installWorker } from "./worker-harness.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { JSDOM, VirtualConsole } from "jsdom";
import { IDBFactory } from "fake-indexeddb";
import { zipSync, strToU8 } from "fflate";
import { Store, unpack } from "../src/storage.mjs";
import { buildReport } from "../src/core.mjs";
import { base64Bytes } from "../src/base64.mjs";

test("Base64 字节与 Node 对照一致，支持无填充，拒绝非法字符和长度", () => {
  for (const size of [0, 1, 2, 3, 255, 256, 257, 65537]) {
    const bytes = Buffer.from(Array.from({ length: size }, (_, i) => i & 255));
    const text = bytes.toString("base64");
    for (const encoding of [text, text.replace(/=+$/, "")])
      assert.deepEqual(Buffer.from(base64Bytes(encoding)), bytes);
  }
  for (const invalid of ["A", "a===", "A=AA", "AAA#", "AA=", "AAAA="])
    assert.throws(() => base64Bytes(invalid));
});

test("4399 官服路径与受限窗口代理：无 atob、fromBase64 或 readyState 仍挂载一次", async t => {
  const code = await fs.readFile(new URL("../dist/yjcm-stargazer.user.js", import.meta.url), "utf8");
  const { window: w } = new JSDOM("<!doctype html><body></body>", {
    url: "https://web.sanguosha.com/10/pc/4399_index.php?hidden=value",
    runScripts: "outside-only",
  });
  t.after(() => w.close());
  await new Promise(resolve => setImmediate(resolve));
  const logs = [];
  w.console.info = w.console.error = msg => logs.push(msg);
  Object.defineProperty(w, "indexedDB", { value: new IDBFactory() });
  const denied = () => { throw new TypeError("Illegal invocation"); };
  Object.defineProperty(w.document, "readyState", { configurable: true, get: denied });
  w.Uint8Array.fromBase64 = undefined;
  w.atob = denied;
  w.wrapper = new Proxy(w, { get(target, key) {
    if (["location", "addEventListener", "removeEventListener"].includes(key)) denied();
    return target[key];
  } });
  w.eval("(function(window){"+code+"\n})(wrapper)");
  w.eval(code);
  assert.equal(w.document.querySelectorAll("#yjcm-stargazer-root").length, 1);
  const ui = w.document.querySelector("#yjcm-stargazer-root").shadowRoot;
  ui.querySelector(".launch").click();
  assert.equal(ui.querySelector(".panel").hidden, false);
  assert.equal(logs.filter(x => x.includes("03 入口已挂载")).length, 1);
  assert.doesNotMatch(logs.join(" "), /hidden|value|E0[1-3]/);
  delete w.document.readyState;
  w.dispatchEvent(new w.PageTransitionEvent("pagehide"));
});

test("打包头覆盖 /10/ /x/ /10th/ 入口，且在 /x/pc/index.php?lf=0 正常挂载并打开面板", async t => {
  const code = await fs.readFile(new URL("../dist/yjcm-stargazer.user.js", import.meta.url), "utf8");
  const meta = await fs.readFile(new URL("../dist/yjcm-stargazer.meta.js", import.meta.url), "utf8");
  for (const rule of [
    "// @match        *://*.sanguosha.com/10/*",
    "// @match        *://*.sanguosha.com/x/*",
    "// @match        *://*.sanguosha.com/10th/*",
  ]) {
    assert.ok(meta.includes(rule), `缺少元数据匹配规则: ${rule}`);
    assert.ok(code.startsWith(meta), "安装包头与 .meta.js 不一致");
  }
  const { window: w } = new JSDOM("<!doctype html><body></body>", {
    url: "https://web.sanguosha.com/x/pc/index.php?lf=0",
    runScripts: "outside-only",
    pretendToBeVisual: true,
  });
  t.after(() => w.close());
  const logs = [];
  w.console.info = w.console.error = msg => logs.push(msg);
  Object.defineProperty(w, "indexedDB", { value: new IDBFactory() });
  w.eval(code);
  assert.equal(w.document.querySelectorAll("#yjcm-stargazer-root").length, 1);
  const ui = w.document.querySelector("#yjcm-stargazer-root").shadowRoot;
  ui.querySelector(".launch").click();
  assert.equal(ui.querySelector(".panel").hidden, false);
  assert.ok(logs.some(x => x.includes("03 入口已挂载")));
  assert.doesNotMatch(logs.join(" "), /lf=0|E0[1-3]/);
  w.dispatchEvent(new w.PageTransitionEvent("pagehide"));
});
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
    virtualConsole: new VirtualConsole().on("jsdomError", err => { throw err; }),
    url: "https://web.sanguosha.com/10/pc/index.html",
    runScripts: "outside-only",
    pretendToBeVisual: true,
  });
  const w = dom.window;
  const workers = installWorker(w, { now: Date.parse("2026-10-10T08:00:00Z") });
  let fetches = 0;
  let fail = false;
  let channelReply;
  const configCalls = [];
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
  w.fetch = async (address) => {
    fetches++;
    const path = new URL(address).pathname;
    configCalls.push(path);
    if (path.startsWith("/channel/")) {
      if (!channelReply) throw new TypeError("Failed to fetch");
      return new Response(channelReply);
    }
    return fail
      ? new Response("blocked", { status: 403 })
      : new Response(bytes);
  };
  w.GM_xmlhttpRequest = (options) => {
    assert.equal(options.anonymous, true);
    if (options.responseType === "arraybuffer") {
      configCalls.push("GM " + new URL(options.url).pathname);
      if (options.url.includes("/channel/")) return options.onerror();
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
    ui.querySelector('.category-tabs [data-category]:not([data-category=""])').click();
    scope.value = "upcoming";
    scope.dispatchEvent(new w.Event("change"));
    assert.equal(ui.querySelector(".kind").value, "");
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
    const primary = "/channel/res/config/Config.sgs", backup = "/10/pc/res/config/Config.sgs";
    const key = w.location.origin + primary;
    const detected = key + "?token=private";
    w.configCustomUrl = detected;
    const scan = async () => {
      configCalls.length = 0;
      const button = ui.querySelector('[data-act="scan"]');
      button.click();
      await until(() => configCalls.length && !button.disabled);
      return ui.querySelector(".status").textContent;
    };
    channelReply = bytes;
    assert.doesNotMatch(await scan(), /保底/);
    const { revision } = await savedStore.read(key);
    const empty = zipSync(Object.fromEntries(Object.entries(tables)
      .filter(([k]) => k !== "TaskConfig.sgs")
      .map(([k, v]) => [k, strToU8(JSON.stringify(v))])));
    for (const reply of [null, "<html/>", "PKbroken", empty]) {
      channelReply = reply;
      assert.match(await scan(), /检测完成.*官网保底配置/);
      assert.deepEqual(configCalls, reply ? [primary, backup] : [primary, "GM " + primary, backup]);
      assert.equal((await savedStore.read(key)).revision, revision);
      assert.deepEqual(await savedStore.get("lastConfig"), { primary: key, key: w.location.origin + backup });
      assert.match(ui.querySelector(".content").textContent, /测试活动/);
      assert.doesNotMatch(ui.querySelector(".summary").textContent, /token|private/);
    }
    const stale = { ...tables, "TaskConfig.sgs": { TaskConf: [{
      TaskID: 7, TaskName: "旧任务", TaskStartTimeStr: "2025-10-01", TaskFinishEndTimeStr: "2025-10-02",
    }] } };
    channelReply = zipSync(Object.fromEntries(Object.entries(stale)
      .map(([k,v]) => [k, strToU8(JSON.stringify(v))])));
    assert.match(await scan(), /官网保底配置/);
    assert.deepEqual(configCalls, [primary, backup]);
    assert.equal((await savedStore.read(key)).revision, revision);
    {
      // Drop the in-memory view without removing the saved channel snapshot.
      await setManual(detected);
      await setManual("");
      configCalls.length = 0;
      ui.querySelector('[data-act="close"]').click();
      ui.querySelector(".launch").click();
      await until(() => ui.querySelector(".status").textContent.includes("上次检测使用官网保底配置"));
      assert.match(ui.querySelector(".summary").textContent, /保底配置 https:\/\/web\.sanguosha\.com\/10\//);
      assert.deepEqual(configCalls, []);
    }
    fail = true;
    assert.match(await scan(), /暂未查到.*武将资料/);
    assert.deepEqual(configCalls, [primary, backup, backup.replace("/10/", "/x/")]);
    assert.equal((await savedStore.read(key)).revision, revision + 1);
    fail = false;
    channelReply = bytes;
    assert.doesNotMatch(await scan(), /保底/);
    assert.deepEqual(configCalls, [primary]);
    assert.equal((await savedStore.read(key)).revision, revision + 2);
    async function setManual(value) {
      ui.querySelector(".url").value = value;
      ui.querySelector('[data-act="save"]').click();
      await until(() => !ui.querySelector('[data-act="scan"]').disabled &&
        ui.querySelector(".status").textContent.includes("设置已保存"));
      assert.equal((await savedStore.get("settings")).url, value);
    }
    await setManual(detected);
    channelReply = null;
    assert.match(await scan(), /指定配置未能读取/);
    assert.doesNotMatch(ui.querySelector(".status").textContent, /Failed to fetch|token|private/);
    assert.deepEqual(configCalls, [primary, "GM " + primary]);
    await setManual("");
    delete w.configCustomUrl;
    assert.match(await scan(), /检测完成/);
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
    const beforeMidnight = fetches;
    const nextDay = Date.parse("2026-10-10T16:00:01Z");
    workers.dispose();
    const later = installWorker(w, { now: nextDay });
    try {
      ui.querySelector(".launch").click();
      await until(() => later.created > 0 && later.active === 0 && !ui.querySelector('[data-act="scan"]').disabled);
      assert.match(ui.querySelector(".period-line").textContent, /未对照官网公告/);
      assert.doesNotMatch(ui.querySelector(".content").textContent, /测试活动/);
      assert.equal(fetches, beforeMidnight);
      ui.querySelector('[data-act="close"]').click();
    } finally {
      later.dispose();
    }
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

test("启动失败清理占位，允许再次注入，日志不含网址、错误详情或游戏参数", async () => {
  const bundle = await fs.readFile(new URL("../dist/yjcm-stargazer.user.js", import.meta.url), "utf8");
  const dom = new JSDOM("<!doctype html><body></body>", {
    url: "https://web.sanguosha.com/10/pc/index.php?fixture=secret#hidden",
    runScripts: "outside-only", pretendToBeVisual: true,
  });
  const w = dom.window, logs = [];
  w.console.info = w.console.error = line => logs.push(line);
  Object.defineProperty(w, "indexedDB", { value: new IDBFactory() });
  const original = w.Element.prototype.attachShadow;
  try {
    w.Element.prototype.attachShadow = () => { throw new Error("private details"); };
    w.eval(bundle);
    w.document.dispatchEvent(new w.Event("DOMContentLoaded"));
    assert.equal(w.document.documentElement.hasAttribute("data-yjcm-stargazer-active"), false);
    assert.equal(w.document.getElementById("yjcm-stargazer-root"), null);
    assert.match(logs.join(" "), /E02/);
    w.Element.prototype.attachShadow = original;
    w.eval(bundle);
    w.document.dispatchEvent(new w.Event("DOMContentLoaded"));
    assert.equal(w.document.querySelectorAll("#yjcm-stargazer-root").length, 1);
    assert.match(logs.join(" "), /03 入口已挂载/);
    assert.doesNotMatch(logs.join(" "), /secret|fixture|hidden|private|sanguosha|index\.php/);
    w.dispatchEvent(new w.PageTransitionEvent("pagehide"));
  } finally {
    dom.window.close();
  }
});

test("游戏 iframe 未载入时保留可点击入口，移除后仍只有一个入口", async () => {
  const html =
    '<iframe src="https://web.sanguosha.com/10/pc/index.php"></iframe><div id="legacy-view"></div>';
  const dom = new JSDOM(html, {
    virtualConsole: new VirtualConsole().on("jsdomError", err => { throw err; }),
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
    const shadow = w.document.querySelector("#yjcm-stargazer-root").shadowRoot;
    shadow.querySelector(".launch").click();
    assert.equal(shadow.querySelector(".panel").hidden, false);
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

test("同源内页挂载失败时外页恢复入口，不循环注入", async () => {
  const source = await fs.readFile(new URL("../dist/yjcm-stargazer.user.js", import.meta.url), "utf8");
  const dom = new JSDOM('<iframe src="/10/pc/index.php"></iframe>', {
    url: "https://web.sanguosha.com/10/pc/index.html", runScripts: "outside-only",
    virtualConsole: new VirtualConsole().on("jsdomError", err => { throw err; }),
  });
  const w = dom.window;
  const child = w.document.querySelector("iframe").contentWindow;
  for (const win of [w, child])
    Object.defineProperty(win, "indexedDB", { value: new IDBFactory() });
  try {
    child.document.open();
    child.document.write("<!doctype html><body></body>");
    child.document.close();
    await new Promise(resolve => setImmediate(resolve));
    const attach = w.Element.prototype.attachShadow;
    let calls = 0;
    w.Element.prototype.attachShadow = function (options) {
      if (++calls === 1) throw new Error("child mount failed");
      return attach.call(this, options);
    };
    w.eval(source);
    await new Promise(resolve => setTimeout(resolve, 40));
    assert.equal(child.document.documentElement.getAttribute("data-yjcm-stargazer-active"), "failed");
    assert.equal(w.document.querySelectorAll("#yjcm-stargazer-root").length, 1);
    assert.equal(calls, 2);
    w.dispatchEvent(new w.PageTransitionEvent("pagehide"));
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
    virtualConsole: new VirtualConsole().on("jsdomError", err => { throw err; }),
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
