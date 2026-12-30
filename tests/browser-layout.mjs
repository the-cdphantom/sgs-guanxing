// Run after npm run build with node tests/browser-layout.mjs.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { zipSync, strToU8 } from "fflate";
import { gunzipSync } from "node:zlib";
import manifest from "../assets/2v2/manifest.json" with { type: "json" };
import updates from "../release-channels.json" with { type: "json" };
import bulletins from "../src/official-cache.json" with { type: "json" };

// Public signed manifest from an older version, served locally through CDP.
const updateFixture = await readFile(new URL("./fixtures/release-0.1.2.json", import.meta.url), "base64");

const sampleGeneralId = Number(Object.keys(manifest.idToNameIndex)[0]);
const lineupRows = JSON.parse(
  gunzipSync(
    await readFile(
      new URL("../assets/2v2/" + manifest.payload, import.meta.url),
    ),
  ),
).rows;
const idsByName = new Map();
for (const [id, index] of Object.entries(manifest.idToNameIndex)) {
  const name = manifest.names[index];
  if (!idsByName.has(name)) idsByName.set(name, []);
  idsByName.get(name).push(Number(id));
}
const autoRow = lineupRows.find(
  ([, odd, even, , total]) =>
    total > 50 &&
    idsByName.has(manifest.names[odd]) &&
    idsByName.has(manifest.names[even]),
);
assert.ok(autoRow, "月表中应有可自动推荐的样本");
const autoOddId = idsByName.get(manifest.names[autoRow[1]])[0];
const autoEvenId = idsByName.get(manifest.names[autoRow[2]])[0];
const extraIds = [...idsByName.values()]
  .flat()
  .filter((id) => id !== autoOddId && id !== autoEvenId)
  .slice(0, 2);

const chrome = [
  process.env.STARGAZER_CHROME,
  process.env.ProgramFiles && join(process.env.ProgramFiles, "Google/Chrome/Application/chrome.exe"),
  process.env["ProgramFiles(x86)"] && join(process.env["ProgramFiles(x86)"], "Microsoft/Edge/Application/msedge.exe"),
].find((path) => path && existsSync(path));
assert.ok(chrome, "Set STARGAZER_CHROME to a Chromium executable");

const gameFrameURL = "https://web.sanguosha.com/10/pc/index.php";
const gameURL = gameFrameURL + "?source=fixture";
const channelURL = "https://web.sanguosha.com/10/pc/4399_index.php?source=fixture";
const noJit = process.env.STARGAZER_JITLESS === "1";
const configURL = "https://web.sanguosha.com/10/pc/res/config/Config.sgs";
const requests = [];
const generals = Array.from({ length: 70 }, (_, index) => ({
  GeneralID: index + 1,
  GeneralName: "武将" + (index + 1),
  GeneralItemId: index + 1000,
  InRuleType: [1],
  SellTimeStartStr: "2027-08-01 00:00:00",
}));
const clock = Date.now();
const thisIssue = bulletins.articles.find(a => a.start <= clock && a.end >= clock);
const previewStart = (thisIssue?.end ?? clock) + 3600000;
const tables = {
  "TaskConfig.sgs": {
    TaskConf: [
      { TaskID: 911, TaskName: "跨期测试任务", TaskStartTimeStr: new Date(clock - 5 * 86400000).toISOString(), TaskFinishEndTimeStr: new Date(previewStart + 86400000).toISOString() },
      { TaskID: 912, TaskName: "预告测试任务", TaskStartTimeStr: new Date(previewStart).toISOString(), TaskFinishEndTimeStr: new Date(previewStart + 86400000).toISOString() },
    ],
  },
  "GameGeneralConfig.sgs": { GeneralConf: generals },
  "GeneralCards.sgs": { Character: [] },
  "Skills.sgs": { SpellDesc: [{ SpellId: 1, Name: "测试技能" }] },
  "GameItemConfig.sgs": {
    Items: [{ ItemID: 1, ItemName: "测试道具" }],
    ItemConf: [{ ItemID: 1, ItemName: "测试道具", ItemType: 4, GeneralID: 1 },
      { ItemID: 2, ItemName: "缺图道具", ItemType: 3, Resource: "missing-fixture" }],
  },
  "GeneralSkinInfoConfig.sgs": { SkinConf: [{SkinID: 1, SkinGradeType: 1, RelationGeneralID: [1], Resource: "draw-fixture"}] },
  "FightLandlordConfig.sgs": {
    GameFightLord2022GeneralConf: generals.map(
      ({ GeneralID, GeneralName }) => ({
        GeneralID,
        GeneralName,
        GeneralScore: 1,
      }),
    ),
  },
  "AthleticsSeasonConf.sgs": {
    AthleticGeneralConf: generals.map(({ GeneralID }) => ({
      GeneralID,
      FightLandlordMatchScore: 100 - GeneralID,
    })),
  },
};
const archive = Buffer.from(
  zipSync(
    Object.fromEntries(
      Object.entries(tables).map(([name, table]) => [
        name,
        strToU8(JSON.stringify(table)),
      ]),
    ),
  ),
).toString("base64");
const bundle = await readFile(
  new URL("../dist/yjcm-stargazer.user.js", import.meta.url),
  "utf8",
);
const fixturePng = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aH1sAAAAASUVORK5CYII=";
const previewDir = process.env.STARGAZER_DRAW_PREVIEWS;
const fixtureHead = process.env.STARGAZER_DRAW_HEAD ? await readFile(process.env.STARGAZER_DRAW_HEAD, "base64") : fixturePng;
const fixtureSplash = process.env.STARGAZER_DRAW_SPLASH ? await readFile(process.env.STARGAZER_DRAW_SPLASH, "base64") : fixturePng;

async function waitFor(check, label, timeout = 10000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    const value = await check();
    if (value) return value;
    await delay(40);
  }
  throw new Error("Timed out: " + label);
}

const profile = await mkdtemp(join(tmpdir(), "stargazer-layout-"));
const browser = spawn(
  chrome,
  [
    "--headless",
    ...(noJit ? ["--js-flags=--jitless"] : []),
    "--disable-gpu",
    "--disable-software-rasterizer",
    "--disable-background-networking",
    "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost",
    "--disable-extensions",
    "--no-first-run",
    "--no-default-browser-check",
    "--user-data-dir=" + profile,
    "--remote-debugging-port=0",
    "about:blank",
  ],
  { windowsHide: true, stdio: ["ignore", "ignore", "pipe"] },
);

let socket;
let stderr = "";
browser.stderr.setEncoding("utf8");
browser.stderr.on("data", (chunk) => {
  stderr = (stderr + chunk).slice(-3500);
});
async function runBrowserChecks() {
  const port = await waitFor(async () => {
    if (browser.exitCode != null)
      throw new Error("Chromium exited " + browser.exitCode);
    const status = await readFile(
      join(profile, "DevToolsActivePort"),
      "utf8",
    ).catch(() => "");
    return Number(status.split("\n")[0]);
  }, "Chromium DevTools");
  const targets = await (
    await fetch("http://127.0.0.1:" + port + "/json/list")
  ).json();
  socket = new WebSocket(
    targets.find((target) => target.type === "page").webSocketDebuggerUrl,
  );
  await waitFor(() => socket.readyState === WebSocket.OPEN, "DevTools socket");

  let id = 0;
  const pending = new Map();
  function send(method, params = {}) {
    const seq = ++id;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(seq);
        reject(new Error("DevTools timed out: " + method));
      }, 10000);
      pending.set(seq, (message) => {
        clearTimeout(timer);
        if (message.error)
          reject(new Error(method + ": " + message.error.message));
        else resolve(message.result);
      });
      socket.send(JSON.stringify({ id: seq, method, params }));
    });
  }
  let interceptError;
  socket.addEventListener("message", ({ data }) => {
    const message = JSON.parse(data);
    if (message.id) {
      pending.get(message.id)?.(message);
      pending.delete(message.id);
      return;
    }
    if (message.method !== "Fetch.requestPaused") return;
    const { requestId, request } = message.params;
    if (request.url.includes("/res/assets/runtime/general/") && request.url.endsWith("/draw-fixture.png")) {
      void send("Fetch.fulfillRequest", { requestId, responseCode: 200,
        responseHeaders: [{ name: "Access-Control-Allow-Origin", value: "*" }, { name: "Content-Type", value: "image/png" }],
        body: request.url.includes("/big/static/") ? fixtureSplash : fixtureHead,
      }).catch(error => { interceptError = error; });
      return;
    }
    if (request.url === updates.channels[0].manifestUrl) {
      void send("Fetch.fulfillRequest", {
        requestId, responseCode: 200,
        responseHeaders: [
          { name: "Access-Control-Allow-Origin", value: "*" },
          { name: "Content-Type", value: "application/json" },
        ],
        body: updateFixture,
      }).catch(error => { interceptError = error; });
      return;
    }
    const url = new URL(request.url);
    const isPage = [gameURL, gameFrameURL, channelURL].includes(request.url);
    const fixture = url.pathname.split("/")[1];
    if (url.pathname.endsWith("/Config.sgs")) requests.push(fixture);
    const invalid = { html: "<html>登录页</html>", broken: "PKbad-zip" }[fixture];
    if (!isPage && !invalid && url.origin + url.pathname !== configURL) {
      void send("Fetch.failRequest", {
        requestId,
        errorReason: "BlockedByClient",
      }).catch((error) => {
        interceptError = error;
      });
      return;
    }
    void send("Fetch.fulfillRequest", {
      requestId,
      responseCode: 200,
      responseHeaders: [
        ...(isPage ? [{
          name: "Content-Security-Policy",
          value: "script-src 'unsafe-inline' 'self' 'unsafe-eval' blob:; worker-src 'self' blob:",
        }] : []),
        {
          name: "Content-Type",
          value: isPage
            ? "text/html; charset=utf-8"
            : "application/octet-stream",
        },
      ],
      body: isPage
        ? Buffer.from(
            "<!doctype html><meta charset=utf-8><body><iframe hidden></iframe></body>",
          ).toString("base64")
        : invalid ? Buffer.from(invalid).toString("base64") : archive,
    }).catch((error) => {
      interceptError = error;
    });
  });

  async function evaluate(expression, contextId) {
    if (interceptError) throw interceptError;
    const result = await send("Runtime.evaluate", {
      contextId,
      expression,
      returnByValue: true,
      awaitPromise: true,
    });
    if (result.exceptionDetails)
      throw new Error(
        result.exceptionDetails.exception?.description ||
          result.exceptionDetails.text,
      );
    return result.result.value;
  }

  function pageDriver() {
    const shadow = document.querySelector("#yjcm-stargazer-root").shadowRoot;
    const find = (selector) => shadow.querySelector(selector);
    const rect = (node) => {
      const { x, y, left, right, top, bottom, width, height } =
        node.getBoundingClientRect();
      return { x, y, left, right, top, bottom, width, height };
    };
    const center = (box) => ({
      x: box.x + box.width / 2,
      y: box.y + box.height / 2,
    });
    window.ui = {
      click: (selector) => find(selector).click(),
      status: () => find(".status").textContent,
      navigate: (tab) => {
        if (innerWidth <= 650) {
          const select = find(".tab");
          select.value = tab;
          select.dispatchEvent(new Event("change", { bubbles: true }));
        } else {
          find(`.scope-tabs [data-scope="${tab}"]`).click();
        }
      },
      measure(selector) {
        const panel = rect(find(".panel")),
          footer = rect(find(".footer"));
        const content = find(".content"),
          nextElement = find('[data-act="next"]');
        const next = rect(nextElement),
          centerNext = center(next);
        const header = rect(find(".header"));
        const authors = [...shadow.querySelectorAll(".author-links a")].map(
          (link) => {
            const bounds = rect(link);
            const point = center(bounds);
            return {
              label: link.textContent,
              href: link.href,
              target: link.target,
              rel: link.rel,
              rect: bounds,
              heading: find(".heading").contains(link),
              hit: link.contains(shadow.elementFromPoint(point.x, point.y)),
            };
          },
        );
        return {
          panel,
          header,
          footer,
          next,
          centerNext,
          authors,
          categoryDisplay: getComputedStyle(find(".category-tabs")).display,
          nextDisabled: nextElement.disabled,
          nextHit: nextElement.contains(
            shadow.elementFromPoint(centerNext.x, centerNext.y),
          ),
          content: rect(content),
          overflow: content.scrollHeight > content.clientHeight,
          ids: [...shadow.querySelectorAll(selector)].map(
            (item) => item.dataset.generalId || item.textContent,
          ),
          page: find(".page").textContent,
          bodyText: content.textContent,
        };
      },
    };
  }

  const failures = [];
  function check(condition, message, dimension, tab) {
    if (!condition) failures.push(dimension + " " + tab + " " + message);
  }
  function inside(box, bounds) {
    return (
      box.width > 0 &&
      box.height > 0 &&
      box.left >= bounds.left - 1 &&
      box.right <= bounds.right + 1 &&
      box.top >= bounds.top - 1 &&
      box.bottom <= bounds.bottom + 1
    );
  }
  async function clickShadow(hostSelector, selector) {
    const point = await evaluate(`(() => {
      const host = document.querySelector(${JSON.stringify(hostSelector)});
      const root = host?.shadowRoot;
      const element = root?.querySelector(${JSON.stringify(selector)});
      if (!element) return null;
      const rect = element.getBoundingClientRect();
      if (!rect.width || !rect.height) return { hit: false };
      const x = rect.left + rect.width / 2, y = rect.top + rect.height / 2;
      const hit = root.elementFromPoint(x, y);
      return { x, y, hit: element === hit || element.contains(hit) };
    })()`);
    if (!point?.hit) return false;
    for (const [type, buttons] of [
      ["mousePressed", 1],
      ["mouseReleased", 0],
    ])
      await send("Input.dispatchMouseEvent", {
        type,
        x: point.x,
        y: point.y,
        button: "left",
        buttons,
        clickCount: 1,
      });
    return true;
  }
  await send("Page.enable");
  console.log("Browser", (await send("Browser.getVersion")).userAgent);
  await send("Fetch.enable", { patterns: [{ urlPattern: "*" }] });
  await send("Page.navigate", { url: gameURL });
  await waitFor(
    () =>
      evaluate(
        "document.readyState === 'complete' && location.href === " +
          JSON.stringify(gameURL),
      ),
    "fixture loaded",
  );
  await evaluate(`window.startupLog = [];
    for (const k of ['info','error']) {
      const original = console[k];
      console[k] = (...args) => {
        if (String(args[0]).startsWith('[观星问计]')) startupLog.push(args[0]);
        original.apply(console,args);
      };
    }`);
  await evaluate(bundle);
  await waitFor(
    () => evaluate("!!document.getElementById('yjcm-stargazer-root')"),
    "built userscript mounted",
  );
  const steps = await evaluate("startupLog");
  assert.deepEqual(steps.map(line => line.split(" ")[1]), ["01", "02", "03"]);
  assert.doesNotMatch(steps.join(" "), /source|fixture|https?:|index\.php/);
  console.log(JSON.stringify({ steps, noJit }));
  if (noJit) {
    assert.ok(await clickShadow("#yjcm-stargazer-root", ".launch"));
    assert.ok(await evaluate("document.getElementById('yjcm-stargazer-root').shadowRoot.querySelector('.panel').offsetWidth"));
    console.log("禁用 JIT 的入口及主面板点击通过");
    return;
  }
  await evaluate("(" + pageDriver.toString() + ")()");
  await evaluate("ui.click('.launch')");
  await waitFor(
    () => evaluate("ui.status().includes('立即检测')"),
    "app readiness",
  );
  assert.deepEqual(await evaluate(`(async () => {
    const root = document.querySelector("#yjcm-stargazer-root").shadowRoot;
    root.querySelector(".author-links button").click();
    const dialog = root.querySelector(".community");
    const img = dialog.querySelector("img");
    await img.decode();
    const bounds = dialog.getBoundingClientRect();
    const visible = dialog.open && bounds.top >= 0 && bounds.bottom <= innerHeight &&
      bounds.left >= 0 && bounds.right <= innerWidth;
    dialog.querySelector("button").click();
    return [visible, img.src.startsWith("data:image/jpeg;base64,"), img.naturalWidth,
      img.naturalHeight, dialog.open, root.querySelector(".panel").hidden];
  })()`), [true, true, 1080, 1920, false, false]);
  // Record before creating a local snapshot so the installed worker downloads the catalog.
  await evaluate(`(() => {
    class EventDispatcher {
      listeners = new Map();
      on(t, ctx, fn) { this.listeners.set(t, [ctx, fn]); }
      off(t) { this.listeners.delete(t); }
      event(t, args) { const row = this.listeners.get(t); if (row) row[1].apply(row[0], args); }
    }
    class WBMgr extends EventDispatcher { AddEventListener() {} RemoveEventListener() {} }
    window.Laya = { EventDispatcher };
    window.injectDraw = () => {
      const wb = new WBMgr();
      window.rankFixtureDispatcher = wb;
      wb.event("cmsg.CNotifyActivityList", [{ Protocol: { errCode: 0, ProtoData: { activityData: [{
        activityConfigTyp: 1, activityID: 69, activityContent: JSON.stringify({
          Name: "回归测试纳贤", StartTimeStr: "2025-01-01 00:00:00", EndTimeStr: "2099-01-01 00:00:00", DropGenerals: [1], ChooseRewardLoopNum: 120,
        }),
      }] } } }, false]);
      const results = { Protocol: { errCode: 0, ProtoData: {
        activityID: 69, drawType: 2, rewards: [{ itemID: 1, num: 6 }, { itemID: 2, num: 1 }],
      } } };
      wb.event("cmsg.CRespNaXianActivityOpen", [results, false]);
      wb.event("cmsg.CRespNaXianActivityOpen", [results, false]);
    };
  })()`);
  await delay(350);
  requests.length = 0;
  await evaluate("window.configCustomUrl = '/broken/'; window.injectDraw()");
  const recordedDraw = await waitFor(() => evaluate(`new Promise((resolve, reject) => {
    const opening = indexedDB.open("yjcm-stargazer-draw-ledger-v1");
    opening.onerror = () => reject(opening.error);
    opening.onsuccess = () => {
      const db = opening.result;
      if (!db.objectStoreNames.contains("batches")) { db.close(); resolve(null); return; }
      const tx = db.transaction(["pools", "batches"]);
      const pools = tx.objectStore("pools").getAll(), batches = tx.objectStore("batches").getAll();
      tx.oncomplete = () => {
        db.close();
        resolve(pools.result.length ? { pools: pools.result, batches: batches.result } : null);
      };
      tx.onabort = () => { db.close(); reject(tx.error); };
    };
  })`), "draw ledger recorded");
  assert.equal(recordedDraw.pools[0].name, "回归测试纳贤");
  assert.equal(recordedDraw.pools[0].totalDraws, 10);
  assert.equal(recordedDraw.pools[0].pityThreshold, 120);
  assert.equal(recordedDraw.batches.length, 1);
  assert.equal(recordedDraw.batches[0].items[0].name, "测试道具");
  assert.deepEqual([recordedDraw.batches[0].firstDraw, recordedDraw.batches[0].lastDraw], [1, 10]);
  assert.deepEqual(requests, ["broken", "10"]);
  await evaluate(`(() => {
    const wb = window.rankFixtureDispatcher;
    const emit = (topic, data, replay = false) => wb.event(topic, [
      { Protocol: { errCode: 0, ProtoData: data } }, replay
    ]);
    emit("cmsg.CRespLogin", { userID: 424242 });
    emit("cmsg.CNotifyUserOfficialRankData", { officialRankData: { score: 500 } }, true);
    emit("cmsg.CNotifyUserOfficialRankData", { officialRankData: { score: 1230, officialRankScore: { 1: 200 } } });
    emit("cmsg.CRespLogin", { userID: 515151 });
    emit("cmsg.CNotifyUserOfficialRankData", { officialRankData: { score: 81, officialRankScore: { 10: 7 } } });
  })()`);
  const recordedRanks = await waitFor(() => evaluate(`new Promise((resolve, reject) => {
    const opening = indexedDB.open("yjcm-stargazer-rank-ledger-v1");
    opening.onerror = () => reject(opening.error);
    opening.onsuccess = () => {
      const db = opening.result;
      const tx = db.transaction(["profiles", "samples"]);
      const profiles = tx.objectStore("profiles").getAll(), samples = tx.objectStore("samples").getAll();
      tx.oncomplete = () => {
        db.close();
        resolve(samples.result.length >= 2 ? { profiles: profiles.result, samples: samples.result } : null);
      };
      tx.onabort = () => { db.close(); reject(tx.error); };
    };
  })`), "rank ledger recorded");
  assert.equal(recordedRanks.profiles.length, 2);
  assert.ok(recordedRanks.profiles.every(row => /^[a-f0-9]{64}$/.test(row.identity)));
  assert.deepEqual(recordedRanks.samples.map(row => row.score), [1230, 81]);
  assert.equal(new Set(recordedRanks.samples.map(row => row.profileId)).size, 2);
  assert.deepEqual(recordedRanks.samples.map(row => row.breakdown), [{1:200},{10:7}]);
  console.log("帅点账本：打包脚本与抽卡共用监听，过滤回放、保存分类点数并按登录角色分档。");
  await evaluate("delete window.configCustomUrl");
  console.log("抽卡账本：无基线时主源 ZIP 损坏，官网保底读出道具名，保存十连、匹配池期、合并重复通知。");

  await evaluate("ui.click('[data-act=scan]')");
  await waitFor(() => evaluate("ui.status().includes('检测完成')"), "scan");
  for (const source of ["untrusted", "blocked", "html", "broken"]) {
    const path = source === "untrusted" ? "https://example.test/" : "/" + source + "/";
    requests.length = 0;
    await evaluate(`window.configCustomUrl = "${path}"; ui.click('[data-act=scan]')`);
    await waitFor(() => requests.length && evaluate(`ui.status().includes("检测完成") &&
      ui.status().includes("官网保底配置") &&
      !document.querySelector("#yjcm-stargazer-root").shadowRoot.querySelector("[data-act=scan]").disabled`), source);
    assert.deepEqual(requests, source === "untrusted" ? ["10"] : [source, "10"]);
    assert.ok(await evaluate(`document.querySelector("#yjcm-stargazer-root").shadowRoot.querySelector(".summary")
      .textContent.includes("官网保底配置 ${configURL}")`));
  }
  await evaluate("delete window.configCustomUrl");
  console.log("无法识别、请求被拦、返回网页、损坏 ZIP 时均改用官网保底配置，显示实际来源。");
  for (const [scope, label] of [["ongoing", "跨期测试任务"], ["upcoming", "预告测试任务"]]) {
    await evaluate("ui.navigate(" + JSON.stringify(scope) + ")");
    const found = await evaluate(`(() => {
      const root = document.querySelector("#yjcm-stargazer-root").shadowRoot;
      const input = root.querySelector(".search");
      input.value = "${label}";
      input.dispatchEvent(new Event("input"));
      const visible = root.querySelector(".content").textContent.includes("${label}");
      input.value = "";
      input.dispatchEvent(new Event("input"));
      return visible &&
        root.querySelector(".summary").textContent.includes("未对照官网公告");
    })()`);
    assert.ok(found, scope + " must show configured tasks with announcement requests blocked");
  }
  console.log("公告请求被拦截时，当期跨期任务和下期候选均可查看。");

  for (const [width, height] of [
    [1440, 720],
    [390, 720],
  ]) {
    const dimension = width + "×" + height;
    await send("Emulation.setDeviceMetricsOverride", {
      width,
      height,
      deviceScaleFactor: 1,
      mobile: false,
    });
    for (const [tab, cards, pageSize] of [
      ["landlord", ".intel-score-card", 54],
      ["intel", ".intel-general", 12],
    ]) {
      await evaluate("ui.navigate(" + JSON.stringify(tab) + ")");
      const first = await evaluate("ui.measure(" + JSON.stringify(cards) + ")");
      const { page, panel, footer, next, nextHit, categoryDisplay, authors } =
        first;
      console.log(
        JSON.stringify({
          dimension,
          tab,
          page,
          count: first.ids.length,
          panelBottom: panel.bottom,
          footerTop: footer.top,
          footerBottom: footer.bottom,
          nextBottom: next.bottom,
          nextHit,
          categoryDisplay,
          authors: authors.map(({ label, rect, hit }) => ({
            label,
            top: rect.top,
            right: rect.right,
            hit,
          })),
        }),
      );
      check(categoryDisplay === "none", "活动分类栏应隐藏", dimension, tab);
      check(
        first.ids.length === pageSize && /^1 \/ [2-9]/.test(page),
        "第一页夹具数量不足",
        dimension,
        tab,
      );
      check(
        inside(footer, panel) && inside(next, panel),
        "分页栏或按钮被面板裁切",
        dimension,
        tab,
      );
      check(
        first.content.height > 0 && first.content.bottom <= footer.top + 1,
        "内容区挤压分页栏",
        dimension,
        tab,
      );
      check(
        nextHit && !first.nextDisabled,
        "下一页按钮不可点击",
        dimension,
        tab,
      );
      if (nextHit && !first.nextDisabled) {
        for (const [type, buttons] of [
          ["mousePressed", 1],
          ["mouseReleased", 0],
        ]) {
          await send("Input.dispatchMouseEvent", {
            type,
            ...first.centerNext,
            button: "left",
            buttons,
            clickCount: 1,
          });
        }
        const second = await evaluate(
          "ui.measure(" + JSON.stringify(cards) + ")",
        );
        check(
          /^2 \/ /.test(second.page) && second.ids[0] !== first.ids[0],
          "点击后未进入第 2 页",
          dimension,
          tab,
        );
        console.log(
          JSON.stringify({
            dimension,
            tab,
            afterClick: second.page,
            count: second.ids.length,
          }),
        );
      }
      if (tab === "landlord") {
        const author = authors.find((link) => link.label === "作者@CDphantom");
        const support = authors.find((link) => link.label === "支持作者");
        check(
          author?.href === "https://space.bilibili.com/323588945" &&
            support?.href === "https://ifdian.net/a/CDphantom",
          "作者或支持入口有误",
          dimension,
          tab,
        );
        for (const link of authors)
          check(
            link.heading &&
              inside(link.rect, first.header) &&
              link.hit &&
              link.target === "_blank" &&
              /noopener/.test(link.rel) &&
              /noreferrer/.test(link.rel),
            link.label + " 未在标题旁正确显示",
            dimension,
            tab,
          );
        check(
          !first.bodyText.includes("调整后"),
          "图鉴匹配分仍有旧文案",
          dimension,
          tab,
        );
      }
    }
    if (width === 1440) {
      await evaluate("ui.navigate('draws')");
      await waitFor(
        () =>
          evaluate(
            "!!document.querySelector('#yjcm-stargazer-root').shadowRoot.querySelector('[data-draw-category=\"skin\"]')",
          ),
        "桌面抽卡大类按钮",
        15000,
      );
      const desktopCategories = await evaluate(`(() => {
        const shadow = document.querySelector('#yjcm-stargazer-root').shadowRoot;
        const tabs = shadow.querySelector('.draw-categories');
        const body = shadow.querySelector('.draw-body');
        return {
          visible: getComputedStyle(tabs).display !== 'none',
          columns: getComputedStyle(body).gridTemplateColumns.split(' ').length,
        };
      })()`);
      check(
        desktopCategories.visible && desktopCategories.columns === 2,
        "桌面抽卡大类或分栏未显示",
        dimension,
        "draws",
      );
      await evaluate(
        "document.querySelector('#yjcm-stargazer-root').shadowRoot.querySelector('[data-draw-category=\"skin\"]').click()",
      );
      await waitFor(
        () =>
          evaluate(
            "document.querySelector('#yjcm-stargazer-root').shadowRoot.querySelector('.draw-main').textContent.includes('还没有记录')",
          ),
        "桌面空抽卡大类",
        10000,
      );
      await evaluate("ui.navigate('landlord')");
      await waitFor(
        () =>
          evaluate(`(() => {
            const shadow = document.querySelector('#yjcm-stargazer-root').shadowRoot;
            return Number(shadow.querySelector('.page').textContent.match(/· (\\d+) 条记录/)?.[1] || 0) > 0;
          })()`),
        "桌面抽卡大类不污染图鉴列表",
        15000,
      );
      await evaluate("ui.navigate('ongoing')");
      await delay(200);
      const afterDraw = await evaluate(`(() => {
        const shadow = document.querySelector('#yjcm-stargazer-root').shadowRoot;
        return {
          tab: shadow.querySelector('.tab').value,
          kind: shadow.querySelector('.kind').value,
          scope: shadow.querySelector('.scope-tabs [data-scope="ongoing"]').getAttribute('aria-pressed'),
          category: shadow.querySelector('.category-tabs')?.textContent || '',
        };
      })()`);
      console.log(JSON.stringify({ afterDraw }));
      check(
        afterDraw.tab === "ongoing" &&
          afterDraw.kind === "" &&
          afterDraw.scope === "true" &&
          afterDraw.category.includes("全部活动"),
        "桌面抽卡大类污染活动筛选",
        dimension,
        "draws",
      );
      console.log(
        JSON.stringify({
          desktopDrawCategories: desktopCategories,
          activityAfterDraw: "ok",
        }),
      );
    }
  }
  // 抽卡记录页签：真实面板里能打开账本空状态，不影响后续 2v2。
  await evaluate("ui.navigate('draws')");
  await waitFor(
    () =>
      evaluate(
        "!!document.querySelector('#yjcm-stargazer-root').shadowRoot.querySelector('.draw-category-select')",
      ),
    "抽卡记录分类入口",
    15000,
  );
  await evaluate(`(() => {
    const select = document.querySelector('#yjcm-stargazer-root').shadowRoot.querySelector('.draw-category-select');
    select.value = 'recruit';
    select.dispatchEvent(new Event('change', { bubbles: true }));
  })()`);
  await waitFor(
    () =>
      evaluate(`(() => {
        const text = document.querySelector('#yjcm-stargazer-root').shadowRoot.querySelector('.content').textContent;
        return text.includes('回归测试纳贤') && text.includes('共记录 10 抽') &&
          text.includes('第 1–10 抽') && !text.includes('正在读取');
      })()`),
    "抽卡记录读取已记录池",
    15000,
  );
  const drawPanel = await evaluate(`(() => {
    const shadow = document.querySelector('#yjcm-stargazer-root').shadowRoot;
    const ledger = shadow.querySelector('.draw-ledger');
    const rect = ledger.getBoundingClientRect();
    return {
      text: shadow.querySelector('.content').textContent,
      status: shadow.querySelector('.draw-status')?.textContent || '',
      page: shadow.querySelector('.period-line').textContent,
      hasLedger: !!ledger,
      inside: rect.left >= 0 && rect.right <= innerWidth + 1,
      mobileNav:
        getComputedStyle(shadow.querySelector('.scope-tabs')).display === 'none' &&
        shadow.querySelector('.tab').getBoundingClientRect().width > 0 &&
        shadow.querySelector('.tab').value === 'draws',
      drawCategoriesHidden:
        getComputedStyle(shadow.querySelector('.draw-categories')).display === 'none' &&
        shadow.querySelector('.draw-category-select').getBoundingClientRect().width > 0,
      onlyLedger: shadow.querySelector('.content').children.length === 1 &&
        shadow.querySelector('.content').firstElementChild.classList.contains('draw-ledger'),
    };
  })()`);
  console.log(JSON.stringify({ drawPanel: { hasLedger: drawPanel.hasLedger, page: drawPanel.page } }));
  check(drawPanel.hasLedger, "抽卡记录页签未挂载", "390×720", "draws");
  check(drawPanel.inside, "抽卡记录页签超出视口", "390×720", "draws");
  check(drawPanel.mobileNav, "窄屏下拉入口不可用", "390×720", "draws");
  check(drawPanel.drawCategoriesHidden, "抽卡记录窄屏未切换为类别下拉", "390×720", "draws");
  check(
    drawPanel.onlyLedger && !drawPanel.text.includes("未上线候选"),
    "抽卡记录页签与旧内容混在一起",
    "390×720",
    "draws",
  );
  check(
    drawPanel.text.includes("回归测试纳贤") &&
      drawPanel.text.includes("共记录 10 抽") &&
      drawPanel.text.includes("第 1–10 抽") &&
      drawPanel.text.includes("本池保底参考：120 抽") &&
      drawPanel.text.includes("保底参考 10/120 抽") &&
      drawPanel.text.includes("关键道具设置") &&
      !drawPanel.text.includes("转换将符"),
    "抽卡记录未显示纳贤主推或关键道具统计",
    "390×720",
    "draws",
  );
  check(
    drawPanel.status.includes("正在记录") || drawPanel.status.includes("等待"),
    "抽卡记录状态文案异常",
    "390×720",
    "draws",
  );
  check(
    drawPanel.page === "抽卡记录（仅存本机）",
    "抽卡记录页签标题未更新",
    "390×720",
    "draws",
  );
  const shareInitiallyHidden = await evaluate(`(() => {
    const shadow = document.querySelector('#yjcm-stargazer-root').shadowRoot;
    const overlay = shadow.querySelector('.draw-share-overlay');
    return !overlay || getComputedStyle(overlay).display === 'none';
  })()`);
  await waitFor(() => evaluate(`(() => {
    const s=document.querySelector('#yjcm-stargazer-root').shadowRoot;
    return !!s.querySelector('.draw-pool img')?.naturalWidth &&
      !!s.querySelector('.draw-splash img')?.naturalWidth &&
      !!s.querySelector('.draw-hit img')?.naturalWidth &&
      !!s.querySelector('.draw-items [data-art-id="2"][data-letter="缺"]') &&
      !s.querySelector('.draw-items [data-art-id="2"] img');
  })()`), "配置图鉴与缺图徽章", 15000);
  await evaluate("document.querySelector('#yjcm-stargazer-root').shadowRoot.querySelector('.draw-hero [data-art-preview]').click()");
  await waitFor(() => evaluate("!!document.querySelector('#yjcm-stargazer-root').shadowRoot.querySelector('.draw-art-dialog img')?.naturalWidth"), "完整立绘弹层");
  await evaluate("document.querySelector('#yjcm-stargazer-root').shadowRoot.querySelector('.draw-art-dialog button').click()");
  if (previewDir) await writeFile(join(previewDir, "mobile-ledger.png"), Buffer.from((await send("Page.captureScreenshot", {format:"png"})).data, "base64"));
  check(shareInitiallyHidden, "未点击分享时弹窗遮罩已显示", "390×720", "draws-share");
  await evaluate(`(() => {
    const shadow = document.querySelector('#yjcm-stargazer-root').shadowRoot;
    shadow.querySelector('[data-draw="share"]').click();
  })()`);
  await waitFor(
    () =>
      evaluate(`(() => {
        const shadow = document.querySelector('#yjcm-stargazer-root').shadowRoot;
        const overlay = shadow.querySelector('.draw-share-overlay');
        return overlay && !overlay.hidden &&
          shadow.querySelector('.draw-share-status')?.textContent.includes('预览已生成');
      })()`),
    "抽卡非欧分享弹窗",
    15000,
  );
  const sharePanel = await evaluate(`(() => {
    const shadow = document.querySelector('#yjcm-stargazer-root').shadowRoot;
    const modal = shadow.querySelector('.draw-share-modal');
    const rect = modal.getBoundingClientRect();
    return {
      text: modal.textContent,
      theme: shadow.querySelector('[data-share-theme]').value,
      pack: shadow.querySelector('[data-share-pack]').value,
      packDisabled: shadow.querySelector('[data-share-pack]').disabled,
      mode: shadow.querySelector('[data-share-mode="single"]').getAttribute('aria-pressed'),
      nameMax: shadow.querySelector('[data-share-name]').getAttribute('maxlength'),
      canvasBytes: shadow.querySelector('.draw-share-preview canvas').toDataURL('image/png').length,
      inside: rect.left >= 0 && rect.right <= innerWidth + 1,
      width: rect.width,
    };
  })()`);
  console.log(JSON.stringify({ sharePanel }));
  check(
    sharePanel.theme === "light" &&
      sharePanel.mode === "true" &&
      sharePanel.packDisabled === false &&
      sharePanel.nameMax === "32" &&
      sharePanel.canvasBytes > 1000 &&
      !/纯本机离线|不自动读取游戏账号/.test(sharePanel.text) &&
      sharePanel.inside &&
      sharePanel.width > 0,
    "抽卡分享默认浅色 / 单池预览 / 窄屏布局异常",
    "390×720",
    "draws-share",
  );
  if (previewDir) {
    const image = await evaluate("document.querySelector('#yjcm-stargazer-root').shadowRoot.querySelector('.draw-share-preview canvas').toDataURL('image/png')");
    await writeFile(join(previewDir, "single-paper.png"), Buffer.from(image.split(",")[1], "base64"));
    await writeFile(join(previewDir, "mobile-studio.png"), Buffer.from((await send("Page.captureScreenshot", {format:"png"})).data, "base64"));
  }
  await evaluate(`(() => {
    const shadow = document.querySelector('#yjcm-stargazer-root').shadowRoot;
    const input = shadow.querySelector('[data-share-name]');
    input.value = '测试玩家';
    input.dispatchEvent(new Event('change', { bubbles: true }));
    const pack = shadow.querySelector('[data-share-pack]');
    pack.value = 'empire';
    pack.dispatchEvent(new Event('change', { bubbles: true }));
  })()`);
  await delay(300);
  const shareEmpire = await evaluate(`(() => {
    const shadow = document.querySelector('#yjcm-stargazer-root').shadowRoot;
    return {
      pack: shadow.querySelector('[data-share-pack]').value,
      text: shadow.querySelector('.draw-share-status').textContent,
      canvasBytes: shadow.querySelector('.draw-share-preview canvas').toDataURL('image/png').length,
    };
  })()`);
  check(
    shareEmpire.pack === "empire" &&
      shareEmpire.canvasBytes > 1000 &&
      !/error/i.test(shareEmpire.text),
    "玩梗称号或自定义署名生图失败",
    "390×720",
    "draws-share",
  );
  await evaluate(
    "document.querySelector('#yjcm-stargazer-root').shadowRoot.querySelector('[data-share-close]').click()",
  );
  await evaluate(
    "document.querySelector('#yjcm-stargazer-root').shadowRoot.querySelector('[data-draw=\"summary\"]').click()",
  );
  await waitFor(
    () =>
      evaluate(`(() => {
        const shadow = document.querySelector('#yjcm-stargazer-root').shadowRoot;
        const overlay = shadow.querySelector('.draw-share-overlay');
        return overlay && !overlay.hidden &&
          shadow.querySelector('[data-share-mode="period"]')?.getAttribute('aria-pressed') === 'true' &&
          shadow.querySelector('[data-share-period]')?.options.length > 0;
      })()`),
    "本期活动抽卡总结弹窗",
    15000,
  );
  const shareSummary = await evaluate(`(() => {
    const shadow = document.querySelector('#yjcm-stargazer-root').shadowRoot;
    return {
      options: shadow.querySelector('[data-share-period]').options.length,
      keys: [...shadow.querySelectorAll('[data-share-pick]')].map(input=>input.dataset.sharePick),
      selected: [...shadow.querySelectorAll('[data-share-pick]:checked')].map(input=>input.dataset.sharePick),
      inside: shadow.querySelector('.draw-share-modal').scrollWidth <= shadow.querySelector('.draw-share-modal').clientWidth+1,
      clean: !shadow.querySelector('[data-share-basis]') && !shadow.querySelector('.draw-share-modal').textContent.includes("概率"),
      status: shadow.querySelector('.draw-share-status').textContent,
      canvasBytes: shadow.querySelector('.draw-share-preview canvas').toDataURL('image/png').length,
    };
  })()`);
  check(
    shareSummary.options > 0 && shareSummary.clean && shareSummary.inside &&
      shareSummary.canvasBytes > 1000 &&
      !/error/i.test(shareSummary.status),
    "本期抽卡总结未生成或周期为空",
    "390×720",
    "draws-summary",
  );
  if (previewDir) {
    const image = await evaluate("document.querySelector('#yjcm-stargazer-root').shadowRoot.querySelector('.draw-share-preview canvas').toDataURL('image/png')");
    await writeFile(join(previewDir, "period-paper.png"), Buffer.from(image.split(",")[1], "base64"));
  }
  const shadowExpr = "document.querySelector('#yjcm-stargazer-root').shadowRoot";
  const snapLedger = async name => {
    if (!previewDir) return;
    await delay(160);
    await writeFile(join(previewDir,name+".png"),Buffer.from((await send("Page.captureScreenshot",{format:"png"})).data,"base64"));
  };

  // Populate the isolated test origin only after the capture/replay assertions.
  await evaluate(`new Promise((resolve,reject)=>{
    const req=indexedDB.open("yjcm-stargazer-rank-ledger-v1");
    req.onerror=()=>reject(req.error);
    req.onsuccess=()=>{
      const db=req.result, tx=db.transaction(["periods","profiles","samples"],"readwrite");
      const profiles=tx.objectStore("profiles"), samples=tx.objectStore("samples");
      const day=86400000, now=Date.now(), origin=now-3*day;
      samples.getAll().onsuccess=({target})=>{
        const [a,b]=target.result;
        profiles.get(b.profileId).onsuccess=({target})=>profiles.put({...target.result,name:"主号"});
        profiles.get(a.profileId).onsuccess=({target})=>profiles.put({...target.result,name:"小号"});
        profiles.put({id:"mock-third",name:"军八号",pending:false});
        samples.put({...a,score:9420,at:now-1,lastAt:now-1});
        samples.add({profileId:"mock-third",sessionId:"mock",score:14180,at:now-1,lastAt:now-1,breakdown:{}});
        const startScores=[18220,17640,17380,17420];
        for(const [i,title] of ["元旦盛典","冬至祈福","盛典纳贤","小雪活动"].entries()){
          const start=Math.floor((origin-i*7*day)/1000)*1000,end=start+7*day-1000;
          tx.objectStore("periods").put({start,end,key:"period:"+start+":"+end,title,sourceUrl:"https://x.sanguosha.com/news/20261220_8888_123"+i+".html",fetchedAt:new Date(now).toISOString()});
          const series=i?[startScores[i],startScores[i-1]]:[18220,18340,18520,18640];
          series.forEach((score,n)=>{
            const at=n===series.length-1?(i?end:now-1):start+60000+n*day;
            const row={profileId:b.profileId,sessionId:"mock",at,lastAt:at,score,breakdown:{1:500+(n>=2?180:0),6:300+(n?80:0),7:150+(n>=3?120:0),10:70+(n?40:0)}};
            if(!i && n===0)samples.put({...row,id:b.id});else samples.add(row);
          });
        }
      };
      tx.onabort=()=>reject(tx.error);
      tx.oncomplete=()=>{db.close();resolve(true)};
    };
  })`);
  async function checkRank(width) {
    const ok=await evaluate(`(() => {
      const s=${shadowExpr};
      const select=s.querySelector('.draw-category-select');
      if (innerWidth < 500) {select.value="rank";select.dispatchEvent(new Event("change"));}
      else s.querySelector('[data-draw-category="rank"]').click();
      const node=s.querySelector('.draw-rank');
      s.querySelector('.content').scrollTop=0;
      return !node.hidden && node.clientWidth>0 && node.scrollWidth<=node.clientWidth+1 &&
        s.querySelector('.draw-body').hidden && getComputedStyle(s.querySelector('.draw-body')).display==="none" &&
        s.querySelector('[data-draw="clear"]').hidden && select.value==="rank";
    })()`);
    assert.ok(ok,"帅点独立模块布局 "+width);
    // The seeded history becomes visible after the tab's asynchronous refresh.
    await waitFor(()=>evaluate(`${shadowExpr}.querySelectorAll('.rk-line').length>=4 && ${shadowExpr}.querySelector('.rk-total')?.textContent.includes("元旦盛典")`),"帅点模拟期次与明细加载");
    const layout=await evaluate(`(() => {
      const s=${shadowExpr};
      const el=s.querySelector('.draw-rank');
      return {overflow: el.scrollWidth-el.clientWidth,cols:getComputedStyle(s.querySelector('.rk-page')).gridTemplateColumns.split(' ').length,detail:s.querySelector('.rk-total').innerText};
    })()`);
    console.log("帅点双栏",width,layout);
    assert.ok(layout.overflow<=1 && layout.cols===(width>700?2:1) && layout.detail.includes("+420"));
    await snapLedger("rank-"+width);
    assert.ok(await evaluate(`(() => {
      const s=${shadowExpr}, info=s.querySelector('.rk-main'), tab=s.querySelector('.draw-rank');
      return !s.querySelector('[data-rank-badge]').hidden && info.scrollWidth<=info.clientWidth+1 && tab.scrollWidth<=tab.clientWidth+1;
    })()`));
    const scrollRank=async selector=>evaluate(`(() => {
      const s=${shadowExpr}, content=s.querySelector('.content'), el=s.querySelector(${JSON.stringify(selector)});
      content.scrollTop+=el.getBoundingClientRect().top-content.getBoundingClientRect().top-8;
      return el.scrollWidth<=el.clientWidth+1 && content.scrollWidth<=content.clientWidth+1;
    })()`);
    assert.ok(await scrollRank(".rk-main"));
    await evaluate(shadowExpr+".querySelector('[data-rank-filter=all]').click()");
    assert.equal(await evaluate(shadowExpr+".querySelectorAll('.rk-bar').length"),10);
    await evaluate(shadowExpr+".querySelector('[data-rank-filter=changed]').click()");
    await snapLedger("rank-sources-"+width);
    assert.ok(await scrollRank(".rk-list"));
    await snapLedger("rank-history-"+width);
    await evaluate(shadowExpr+".querySelector('.content').scrollTop=0");
    await evaluate(`${shadowExpr}.querySelector('[data-rank-manage]').click()`);
    await snapLedger("rank-manage-"+width);
    assert.ok(await evaluate(`(() => {
      const box=${shadowExpr}.querySelector('.rk-manage');
      return box.open && box.scrollWidth<=box.clientWidth+1 && box.getBoundingClientRect().right<=innerWidth;
    })()`));
    await send("Input.dispatchKeyEvent",{type:"keyDown",key:"Escape",code:"Escape",windowsVirtualKeyCode:27});
    await send("Input.dispatchKeyEvent",{type:"keyUp",key:"Escape",code:"Escape",windowsVirtualKeyCode:27});
    assert.ok(await evaluate(`!${shadowExpr}.querySelector('.rk-manage') && ${shadowExpr}.querySelector('.draw-rank').offsetWidth>0`));
    if(width>700){
      await evaluate(`${shadowExpr}.host.dataset.theme="dark"`);
      await snapLedger("rank-dark");
      await scrollRank(".rk-box .rk-bars");
      await snapLedger("rank-dark-detail");
      await evaluate(shadowExpr+".querySelector('.content').scrollTop=0");
      await evaluate(`${shadowExpr}.host.dataset.theme="light"`);
    }
    if(width===390){
      await evaluate(`(() => {
        const s=${shadowExpr}, chip=s.querySelector('[data-rank-profile][aria-pressed=true] span');
        chip.textContent='长备注'.repeat(10)+'甲乙';
        s.querySelector('[data-rank-manage]').click();
        s.querySelector('[data-rank-name]').value=chip.textContent;
        return true;
      })()`);
      assert.ok(await evaluate(`['.rk-accounts','.rk-manage','.draw-rank'].every(x=>{
        const e=${shadowExpr}.querySelector(x);
        return e.scrollWidth<=e.clientWidth+1;
      })`));
      await snapLedger("rank-long-390");
      await evaluate(shadowExpr+".querySelector('.rk-manage button').click()");
      await snapLedger("rank-remark-390");
    }
    await evaluate(shadowExpr+".querySelector('[data-draw-category=recruit]').click()");
    await waitFor(()=>evaluate("!!"+shadowExpr+".querySelector('[data-draw=share]')"),"恢复抽卡页");
  }
  await evaluate(shadowExpr+".querySelector('[data-share-close]').click()");
  await send("Emulation.setDeviceMetricsOverride",{width:390,height:720,deviceScaleFactor:1,mobile:false});
  await checkRank(390);
  await send("Emulation.setDeviceMetricsOverride", {
    width: 1440,
    height: 720,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await checkRank(1440);
  if (previewDir) {
    await evaluate("document.querySelector('#yjcm-stargazer-root').shadowRoot.querySelector('.content').scrollTop=0");
    await delay(200);
    await writeFile(join(previewDir, "desktop-ledger.png"), Buffer.from((await send("Page.captureScreenshot", {format:"png"})).data, "base64"));
  }
  const oldTone = await evaluate(`(() => {
    const host = document.querySelector('#yjcm-stargazer-root');
    const previous = host.dataset.theme;
    host.dataset.theme = "dark";
    return previous;
  })()`);
  await delay(100);
  assert.equal(await evaluate("getComputedStyle(document.querySelector('#yjcm-stargazer-root').shadowRoot.querySelector('.draw-ledger')).backgroundColor"), "rgb(26, 21, 16)");
  if (previewDir) await writeFile(join(previewDir, "desktop-ledger-dark.png"), Buffer.from((await send("Page.captureScreenshot", {format:"png"})).data, "base64"));
  await evaluate(`document.querySelector('#yjcm-stargazer-root').dataset.theme = ${JSON.stringify(oldTone)}`);
  await evaluate(
    "document.querySelector('#yjcm-stargazer-root').shadowRoot.querySelector('[data-draw=\"share\"]').click()",
  );
  await waitFor(
    () =>
      evaluate(
        "(() => { const s=document.querySelector('#yjcm-stargazer-root').shadowRoot; const o=s.querySelector('.draw-share-overlay'); return o && !o.hidden && s.querySelector('.draw-share-status')?.textContent.includes('预览已生成'); })()",
      ),
    "1440 桌面抽卡分享弹窗",
    15000,
  );
  const desktopShare = await evaluate(`(() => {
    const shadow = document.querySelector('#yjcm-stargazer-root').shadowRoot;
    const modal = shadow.querySelector('.draw-share-modal');
    const rect = modal.getBoundingClientRect();
    return { width: rect.width, inside: rect.left >= 0 && rect.right <= innerWidth + 1, canvas: shadow.querySelector('.draw-share-preview canvas').width };
  })()`);
  console.log(JSON.stringify({desktopShare}));
  if (previewDir) {
    await writeFile(join(previewDir, "desktop-studio.png"), Buffer.from((await send("Page.captureScreenshot", {format:"png"})).data, "base64"));
    const image = await evaluate("document.querySelector('#yjcm-stargazer-root').shadowRoot.querySelector('.draw-share-preview canvas').toDataURL('image/png')");
    await writeFile(join(previewDir, "single-empire.png"), Buffer.from(image.split(",")[1], "base64"));
  }
  check(
    desktopShare.inside && desktopShare.width >= 600 && desktopShare.canvas >= 1520,
    "1440 桌面分享弹窗布局异常",
    "1440×720",
    "draws-share",
  );
  await evaluate(`(() => {
    const s=document.querySelector('#yjcm-stargazer-root').shadowRoot;
    s.querySelector('[data-theme-choice="dark"]').click();
  })()`);
  await waitFor(() => evaluate(`(() => {
    const s=document.querySelector('#yjcm-stargazer-root').shadowRoot;
    return s.querySelector('.draw-share-modal').dataset.tone === "dark" &&
      s.querySelector('.draw-share-status').textContent.includes('预览已生成') &&
      s.querySelector('canvas[aria-label="战绩图预览"]').toDataURL().length > 1000;
  })()`), "暗金分享可出图");
  assert.ok(await evaluate(`new Promise(resolve => document.querySelector('#yjcm-stargazer-root').shadowRoot.querySelector('.draw-share-preview canvas').toBlob(blob => resolve(blob?.size > 1000), 'image/png'))`), "带图鉴的暗金图可导出 PNG");
  if (previewDir) {
    const image = await evaluate("document.querySelector('#yjcm-stargazer-root').shadowRoot.querySelector('.draw-share-preview canvas').toDataURL('image/png')");
    await writeFile(join(previewDir, "single-dark.png"), Buffer.from(image.split(",")[1], "base64"));
  }
  await evaluate(
    "document.querySelector('#yjcm-stargazer-root').shadowRoot.querySelector('[data-share-close]').click()",
  );
  await send("Emulation.setDeviceMetricsOverride", {
    width: 390,
    height: 720,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await evaluate("ui.navigate('audio')");
  await waitFor(
    () =>
      evaluate(
        "!!document.querySelector('#yjcm-stargazer-root').shadowRoot.querySelector('.audio-panel')",
      ),
    "对局音效页签",
    15000,
  );
  const audioSettings = await evaluate(`(() => {
    const shadow = document.querySelector('#yjcm-stargazer-root').shadowRoot;
    const panel = shadow.querySelector('.audio-panel');
    const rect = panel.getBoundingClientRect();
    return {
      text: panel.textContent,
      volumes: [...shadow.querySelectorAll('[data-audio-volume]')].map((node) => node.value),
      names: [...shadow.querySelectorAll('[data-audio-name]')].map((node) => node.textContent),
      presets: [...shadow.querySelectorAll('[data-audio-preset]')].map((node) => node.value),
      enabled: shadow.querySelector('[data-audio-enabled]').checked,
      tab: shadow.querySelector('.scope-tabs [data-scope="audio"]').getAttribute('aria-pressed'),
      inTools: !!panel.closest('.tools'),
      inContent: !!panel.closest('.content'),
      inside: rect.left >= 0 && rect.right <= innerWidth + 1,
    };
  })()`);
  console.log(
    JSON.stringify({
      audioSettings: {
        volumes: audioSettings.volumes,
        presets: audioSettings.presets,
        tab: audioSettings.tab,
      },
    }),
  );
  check(
    /五条悟/.test(audioSettings.text) &&
      /宿傩/.test(audioSettings.text) &&
      /雨爱/.test(audioSettings.text) &&
      !/五条吾|宿挪/.test(audioSettings.text) &&
      audioSettings.volumes.length === 3 &&
      audioSettings.volumes.every((value) => value === "50") &&
      audioSettings.enabled === true,
    "对局音效设置默认项缺失",
    "390×720",
    "match-audio",
  );
  check(
    audioSettings.tab === "true" &&
      audioSettings.inContent &&
      !audioSettings.inTools &&
      audioSettings.inside,
    "对局音效未成为顶栏独立页签",
    "390×720",
    "match-audio",
  );
  await evaluate(`(() => {
    const shadow = document.querySelector('#yjcm-stargazer-root').shadowRoot;
    const rows = [...shadow.querySelectorAll('.audio-row')];
    const friendly = rows.find((row) => row.dataset.slot === 'friendly');
    const enemy = rows.find((row) => row.dataset.slot === 'enemy');
    friendly.querySelector('[data-audio-preset]').value = 'sukuna';
    friendly.querySelector('[data-audio-preset]').dispatchEvent(new Event('change', { bubbles: true }));
    enemy.querySelector('[data-audio-preset]').value = 'gojo';
    enemy.querySelector('[data-audio-preset]').dispatchEvent(new Event('change', { bubbles: true }));
    const friendlyVolume = friendly.querySelector('[data-audio-volume]');
    friendlyVolume.value = '70';
    friendlyVolume.dispatchEvent(new Event('input'));
    friendlyVolume.dispatchEvent(new Event('change'));
    const enemyVolume = enemy.querySelector('[data-audio-volume]');
    enemyVolume.value = '40';
    enemyVolume.dispatchEvent(new Event('input'));
    enemyVolume.dispatchEvent(new Event('change'));
  })()`);
  await delay(250);
  const audioSwapped = await evaluate(`(() => {
    const shadow = document.querySelector('#yjcm-stargazer-root').shadowRoot;
    const rows = [...shadow.querySelectorAll('.audio-row')];
    const get = (slot) => rows.find((row) => row.dataset.slot === slot);
    return {
      friendlyPreset: get('friendly').querySelector('[data-audio-preset]').value,
      enemyPreset: get('enemy').querySelector('[data-audio-preset]').value,
      friendlyVolume: get('friendly').querySelector('[data-audio-output]').textContent,
      enemyVolume: get('enemy').querySelector('[data-audio-output]').textContent,
      loopVolume: get('loop').querySelector('[data-audio-output]').textContent,
    };
  })()`);
  const compressedAudio = Object.fromEntries(await Promise.all(
    ["friendly", "enemy", "loop"].map(async (slot) => [
      slot, (await readFile(new URL("../assets/match-audio/" + slot + ".ogg", import.meta.url))).toString("base64"),
    ]),
  ));
  const decodedAudio = await evaluate(`(async () => {
    const context = new AudioContext();
    try {
      return await Promise.all(Object.values(${JSON.stringify(compressedAudio)}).map(async (base64) => {
        const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
        const audio = await context.decodeAudioData(bytes.buffer);
        return { seconds: audio.duration, channels: audio.numberOfChannels };
      }));
    } finally {
      await context.close();
    }
  })()`);
  assert.ok(decodedAudio[0].seconds > 5 && decodedAudio[1].seconds > 5 &&
    decodedAudio[2].seconds > 197 && decodedAudio.every(({ channels }) => channels === 1));
  console.log(JSON.stringify({ decodedAudio }));
  console.log(JSON.stringify({ audioSwapped }));
  check(
    audioSwapped.friendlyPreset === "sukuna" &&
      audioSwapped.enemyPreset === "gojo" &&
      audioSwapped.friendlyVolume === "70%" &&
      audioSwapped.enemyVolume === "40%" &&
      audioSwapped.loopVolume === "50%",
    "对局音效预设互换或独立音量失效",
    "390×720",
    "match-audio",
  );
  const updatePanel = await evaluate(`(() => {
    const shadow = document.querySelector('#yjcm-stargazer-root').shadowRoot;
    const tools = shadow.querySelector('.tools');
    tools.open = true;
    const panel = shadow.querySelector('.update-panel');
    if (!panel) return null;
    const rect = panel.getBoundingClientRect();
    const text = panel.textContent;
    const auto = panel.querySelector('[data-update-auto]');
    const button = panel.querySelector('[data-update-check]');
    return {
      text,
      version: text.includes('当前版本'),
      auto: auto?.checked,
      button: button?.textContent,
      inside: rect.left >= 0 && rect.right <= innerWidth + 1,
      width: rect.width,
    };
  })()`);
  console.log(JSON.stringify({ updatePanel }));
  check(
    updatePanel &&
      updatePanel.version &&
      updatePanel.auto === true &&
      updatePanel.button === "立即检查更新" &&
      updatePanel.inside &&
      updatePanel.width > 0,
    "插件更新设置默认项缺失或超出视口",
    "390×720",
    "updates",
  );
  await evaluate("ui.click('[data-update-check]')");
  await waitFor(() => evaluate(`document.getElementById('yjcm-stargazer-root').shadowRoot
    .querySelector('.update-status').textContent.includes('最新版')`), "signed update check");
  console.log("更新：已通过内置公钥验证本地提供的旧版签名清单");
  for (const [id, host] of [["baidu","pan.baidu.com"],["quark","pan.quark.cn"],["github",null]]) {
    await evaluate(`(() => {
      const select = document.querySelector('#yjcm-stargazer-root').shadowRoot.querySelector('[data-update-channel]');
      select.value = '${id}';
      select.dispatchEvent(new Event('change'));
    })()`);
    await waitFor(async () => evaluate(`(() => {
      const panel = document.querySelector('#yjcm-stargazer-root').shadowRoot.querySelector('.update-panel');
      const select = panel.querySelector('select'), drive = panel.querySelector('.update-drive');
      return !select.disabled && select.value === '${id}' && panel.scrollWidth <= panel.clientWidth+1 &&
        (drive.hidden ? null : drive.querySelector('a').hostname) === ${JSON.stringify(host)} &&
        panel.querySelector('.update-online').hidden === ${Boolean(host)};
    })()`), "窄屏切换更新渠道 " + id);
  }
  await evaluate(
    "document.querySelector('#yjcm-stargazer-root').shadowRoot.querySelector('.tools').open = false",
  );
  await evaluate("ui.navigate('draws')");
  await waitFor(
    () =>
      evaluate(
        "!!document.querySelector('#yjcm-stargazer-root').shadowRoot.querySelector('.draw-category-select')",
      ),
    "返回抽卡记录",
    15000,
  );  await evaluate(`new Promise((resolve, reject) => {
    const opening = indexedDB.open("yjcm-stargazer-draw-ledger-v1");
    opening.onerror = () => reject(opening.error);
    opening.onsuccess = () => {
      const db = opening.result;
      const now = Date.now();
      const tx = db.transaction(["pools", "batches"], "readwrite");
      tx.onerror = () => reject(tx.error);
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.objectStore("pools").put({
        key: "jade-browser-test",
        family: "jade-box",
        activityId: 69,
        configId: 202137,
        name: "冥赵云礼盒",
        periodStart: now - 86400000,
        periodEnd: now + 86400000,
        pendingDay: null,
        totalDraws: 51,
        batchCount: 2,
        firstAt: now - 1000,
        lastAt: now,
        keyRules: { prizes: [760770, 202137, 761550] },
      });
      tx.objectStore("pools").put({
        key: "pray-browser-test",
        family: "pray",
        activityId: 69,
        configId: 7001,
        name: "祈福·门槛测试",
        periodStart: now - 86400000,
        periodEnd: now + 86400000,
        pendingDay: null,
        totalDraws: 10,
        batchCount: 1,
        firstAt: now,
        lastAt: now,
        keyRules: { prizes: [502], loveKnotId: 501 },
      });
      tx.objectStore("pools").put({
        key: "resource-browser-test",
        family: "resource-box",
        activityId: 69,
        configId: 310088,
        name: "三国资源宝箱",
        periodStart: now - 86400000,
        periodEnd: now + 86400000,
        pendingDay: null,
        month: new Date(now + 8 * 3600000).toISOString().slice(0, 7),
        totalDraws: 10,
        batchCount: 2,
        firstAt: now - 1000,
        lastAt: now,
      });
      tx.objectStore("pools").put({
        key: "general-recruit-browser-test",
        family: "general-ticket",
        activityId: 69,
        configId: 200007,
        name: "武将招募·测试",
        periodStart: now - 86400000,
        periodEnd: now + 86400000,
        pendingDay: null,
        month: new Date(now + 8 * 3600000).toISOString().slice(0, 7),
        totalDraws: 10,
        batchCount: 1,
        firstAt: now,
        lastAt: now,
      });
      const batches = tx.objectStore("batches");
      const shallowKey="tiny-summary";
      tx.objectStore("pools").put({key:shallowKey,family:"recruit",name:"浅尝测试池",
        activityId:991,configId:991,periodStart:now-86400000,periodEnd:now+86400000,
        totalDraws:3,batchCount:1,firstAt:now-86400000,lastAt:now-86400000,keyRules:{prizes:[1]}});
      batches.put({id:shallowKey,poolKey:shallowKey,at:now-86400000,count:3,firstDraw:1,lastDraw:3,
        items:[{id:2,name:"普通道具",quantity:3,defaultKey:false}]});
      for (const pity of [100, 120]) {
        const key = "pity-test-" + pity;
        tx.objectStore("pools").put({ key, family: "recruit", activityId: pity, configId: pity,
          name: pity + "档测试池", periodStart: now - 86400000, periodEnd: now + 86400000,
          totalDraws: 100, batchCount: 1, firstAt: now, lastAt: now,
          pityThreshold: pity, keyRules: { prizes: [1] } });
        batches.put({ id:key, poolKey:key, at:now, count:1, firstDraw:100,lastDraw:100,
          items:[{id:1,name:"测试武将",quantity:1,defaultKey:true}] });
      }
      batches.put({
        id: "jade-browser-test-1",
        poolKey: "jade-browser-test",
        at: now - 1000,
        count: 1,
        firstDraw: 1,
        lastDraw: 1,
        items: [{ id: 760770, name: "传世宝玉", quantity: 1, defaultKey: true }],
      });
      batches.put({
        id: "jade-browser-test-2",
        poolKey: "jade-browser-test",
        at: now,
        count: 50,
        firstDraw: 2,
        lastDraw: 51,
        items: [{ id: 202137, name: "冥赵云", quantity: 1, defaultKey: true }],
      });
      batches.put({
        id: "pray-browser-test-1",
        poolKey: "pray-browser-test",
        at: now,
        count: 10,
        firstDraw: 1,
        lastDraw: 10,
        items: [
          { id: 501, name: "同心结", quantity: 99, defaultKey: false },
          { id: 501, name: "同心结", quantity: 100, defaultKey: true, replacedId: 502, replacedName: "祈福武将", replacedQuantity: 1, replacedDefaultKey: true },
        ],
      });
      batches.put({
        id: "resource-browser-test-1",
        poolKey: "resource-browser-test",
        at: now - 1000,
        count: 4,
        firstDraw: 1,
        lastDraw: 4,
        items: [{ id: 1, name: "银两", quantity: 200, resourceUnit: 50 }],
      });
      batches.put({
        id: "resource-browser-test-2",
        poolKey: "resource-browser-test",
        at: now,
        count: 6,
        firstDraw: 5,
        lastDraw: 10,
        items: [
          { id: 1, name: "银两", quantity: 300, resourceUnit: 50 },
          { id: 2, name: "功勋", quantity: 6, resourceUnit: 1 },
        ],
      });
      batches.put({
        id: "general-recruit-browser-test-1",
        poolKey: "general-recruit-browser-test",
        at: now,
        count: 10,
        firstDraw: 1,
        lastDraw: 10,
        items: [{
          id: 790004,
          name: "将符",
          quantity: 12,
          replacedId: 999,
          replacedName: "重复武将",
          replacedQuantity: 1,
        }],
      });
    };
  })`);
  await evaluate("ui.navigate('ongoing')");
  await evaluate("ui.navigate('draws')");
  const selectDrawCategory = (key) =>
    evaluate(`(() => {
      const select = document.querySelector('#yjcm-stargazer-root').shadowRoot.querySelector('.draw-category-select');
      select.value = ${JSON.stringify(key)};
      select.dispatchEvent(new Event('change', { bubbles: true }));
      return select.value;
    })()`);
  await waitFor(
    () =>
      evaluate(
        "!!document.querySelector('#yjcm-stargazer-root').shadowRoot.querySelector('.draw-category-select')",
      ),
    "抽卡记录分类入口",
    15000,
  );
  await waitFor(()=>evaluate(shadowExpr+".querySelector('.draw-pools').textContent.includes('档测试池')"),"测试池加载");
  await evaluate(shadowExpr+".querySelector('[data-draw=summary]').click()");
  await waitFor(() => evaluate(`(() => {
    const s=${shadowExpr};
    const sel=s.querySelector('[data-share-period]');
    if(!sel || !s.querySelectorAll('[data-share-pick]').length)return false;
    const target=Array.from(sel.options).find(o=>o.value.startsWith('period:') && Number(o.value.split(':')[1])>Date.now()-3*86400000);
    if(target && sel.value!==target.value){sel.value=target.value;sel.dispatchEvent(new Event('change'));return false;}
    return !!s.querySelector('[data-share-pick="tiny-summary"]') && !s.querySelector('[data-share-save]').disabled;
  })()`), "测试活动期勾选列表",15000);
  const checkedShare = await evaluate(`(() => {
    const shadow = document.querySelector('#yjcm-stargazer-root').shadowRoot;
    return {
      options: shadow.querySelector('[data-share-period]').options.length,
      keys: [...shadow.querySelectorAll('[data-share-pick]')].map(input=>input.dataset.sharePick),
      selected: [...shadow.querySelectorAll('[data-share-pick]:checked')].map(input=>input.dataset.sharePick),
      inside: shadow.querySelector('.draw-share-modal').scrollWidth <= shadow.querySelector('.draw-share-modal').clientWidth+1,
      clean: !shadow.querySelector('[data-share-basis]') && !shadow.querySelector('.draw-share-modal').textContent.includes("概率"),
      status: shadow.querySelector('.draw-share-status').textContent,
      canvasBytes: shadow.querySelector('.draw-share-preview canvas').toDataURL('image/png').length,
    };
  })()`);

  assert.ok(checkedShare.inside && checkedShare.clean);
  assert.ok(!checkedShare.keys.some(k=>k==="resource-browser-test"||k==="general-recruit-browser-test"));
  assert.ok(!checkedShare.selected.includes("tiny-summary") && checkedShare.selected.includes("pray-browser-test"));
  console.log("分享默认勾选",checkedShare.selected);
  await snapLedger("period-mobile");
  const toggleTiny = async () => {
    const old = await evaluate(`(() => {
      const s=${shadowExpr};
      const bytes=s.querySelector('.draw-share-preview canvas').toDataURL().length;
      s.querySelector('[data-share-pick="tiny-summary"]').click();
      return bytes;
    })()`);
    await waitFor(()=>evaluate(`(() => {
      const s=${shadowExpr};
      return !s.querySelector('[data-share-save]').disabled && s.querySelector('.draw-share-preview canvas').toDataURL().length!==${old};
    })()`),"勾选刷新战绩图",12000);
  };
  await toggleTiny();

  await snapLedger("period-checked");
  if (previewDir) {
    const png = await evaluate(shadowExpr+".querySelector('.draw-share-preview canvas').toDataURL('image/png')");
    await writeFile(join(previewDir,"period-checked-card.png"),Buffer.from(png.split(",")[1],"base64"));
  }
  await toggleTiny();
  await send("Emulation.setDeviceMetricsOverride",{width:1440,height:720,deviceScaleFactor:1,mobile:false});
  await evaluate(shadowExpr+".querySelector('[data-theme-choice=dark]').click()");
  await waitFor(()=>evaluate(`(() => {
    const s=${shadowExpr}, m=s.querySelector('.draw-share-modal');
    return !s.querySelector('[data-share-save]').disabled && m.scrollWidth<=m.clientWidth+1 && s.querySelector('[data-share-picks]').offsetWidth>0;
  })()`),"桌面暗金分享",12000);
  await snapLedger("period-desktop-dark");
  if(previewDir){
    const png=await evaluate(shadowExpr+".querySelector('.draw-share-preview canvas').toDataURL()");
    await writeFile(join(previewDir,"period-dark.png"),Buffer.from(png.split(",")[1],"base64"));
  }
  await send("Emulation.setDeviceMetricsOverride",{width:390,height:720,deviceScaleFactor:1,mobile:false});
  await evaluate(shadowExpr+".querySelector('[data-share-close]').click()");
  await selectDrawCategory("jade-box");
  await waitFor(
    () =>
      evaluate(
        "document.querySelector('#yjcm-stargazer-root').shadowRoot.querySelector('.draw-pools').textContent.includes('冥赵云礼盒')",
      ),
    "抽卡记录读取宝玉盒子",
    15000,
  );
  const clickPool = (name) =>
    evaluate(`(() => {
      const pools = document.querySelector('#yjcm-stargazer-root').shadowRoot.querySelectorAll('.draw-pool');
      const button = [...pools].find((node) => node.textContent.includes(${JSON.stringify(name)}));
      button?.click();
      return !!button;
    })()`);
  await selectDrawCategory("recruit");
  for (const pity of [100,120]) {
    assert.ok(await clickPool(pity+"档测试池"));
    await waitFor(() => evaluate(`(() => {
      const main = document.querySelector('#yjcm-stargazer-root').shadowRoot.querySelector('.draw-main');
      return main.textContent.includes('保底参考 100/${pity} 抽') &&
        main.textContent.includes('${pity===100?"保底战神":"稳健发挥"}');
    })()`), pity+"档纳贤保底");
  }
  console.log("纳贤：同为第100抽出货，100池D档、120池C档，进度条分母正确");
  await selectDrawCategory("jade-box");
  await waitFor(() => evaluate("document.querySelector('#yjcm-stargazer-root').shadowRoot.querySelector('.draw-pools').textContent.includes('冥赵云礼盒')"), "返回宝玉盒子池");
  assert.ok(await clickPool("冥赵云礼盒"), "找不到宝玉盒子池");
  await waitFor(
    () =>
      evaluate(
        "document.querySelector('#yjcm-stargazer-root').shadowRoot.querySelector('.draw-main').textContent.includes('开盒流水')",
      ),
    "宝玉盒子按盒显示",
    15000,
  );
  const jadePanel = await evaluate(
    "document.querySelector('#yjcm-stargazer-root').shadowRoot.querySelector('.draw-main').textContent",
  );
  check(
    jadePanel.includes("共开盒数") &&
      jadePanel.includes("第 2–51 盒（本次连开内）") &&
      jadePanel.includes("开盒流水") &&
      !jadePanel.includes("第 2–51 抽"),
    "宝玉盒子仍按抽显示",
    "390×720",
    "draws-jade",
  );
  await selectDrawCategory("pray");
  await waitFor(
    () =>
      evaluate(
        "document.querySelector('#yjcm-stargazer-root').shadowRoot.querySelector('.draw-pools').textContent.includes('祈福·门槛测试')",
      ),
    "抽卡记录读取祈福类别",
    15000,
  );
  assert.ok(await clickPool("祈福·门槛测试"), "找不到祈福门槛池");
  await waitFor(
    () =>
      evaluate(
        "document.querySelector('#yjcm-stargazer-root').shadowRoot.querySelector('.draw-main').textContent.includes('默认：单条 ≥100 个')",
      ),
    "同心结门槛显示",
    15000,
  );
  const threshold = await evaluate(`(() => {
    const main = document.querySelector('#yjcm-stargazer-root').shadowRoot.querySelector('.draw-main');
    const spans = [...main.querySelectorAll('.draw-items > span')];
    const nineties = spans.filter((node) => node.textContent.includes('同心结 × 99'));
    const hundreds = spans.filter((node) => node.textContent.includes('同心结 × 100'));
    return {
      text: main.textContent,
      ninetyKey: nineties[0]?.classList.contains('key') ?? null,
      hundredKey: hundreds[0]?.classList.contains('key') ?? null,
    };
  })()`);
  console.log(JSON.stringify({ drawThreshold: threshold }));
  check(
    threshold.ninetyKey === false && threshold.hundredKey === true,
    "99/100 同心结高亮不正确",
    "390×720",
    "draws-threshold",
  );
  check(
    threshold.text.includes("其中 100 个来自返还"),
    "同心结返还数量未显示",
    "390×720",
    "draws-threshold",
  );
  await selectDrawCategory("resource-box");
  await waitFor(
    () =>
      evaluate(
        "document.querySelector('#yjcm-stargazer-root').shadowRoot.querySelector('.draw-pools').textContent.includes('三国资源宝箱')",
      ),
    "抽卡记录读取资源宝箱",
    15000,
  );
  assert.ok(await clickPool("三国资源宝箱"), "找不到三国资源宝箱池");
  await waitFor(
    () =>
      evaluate(
        "document.querySelector('#yjcm-stargazer-root').shadowRoot.querySelector('.draw-main').textContent.includes('各物品开出情况')",
      ),
    "资源宝箱概率列表",
    15000,
  );
  const resourcePanel = await evaluate(
    "document.querySelector('#yjcm-stargazer-root').shadowRoot.querySelector('.draw-main').textContent",
  );
  check(
    resourcePanel.includes("总开箱数") &&
      resourcePanel.includes("有效样本箱数") &&
      resourcePanel.includes("银两") &&
      resourcePanel.includes("100.0%") &&
      resourcePanel.includes("样本不足") &&
      resourcePanel.includes("开箱流水") &&
      (await evaluate(
        "document.querySelector('#yjcm-stargazer-root').shadowRoot.querySelector('.draw-pools').textContent.includes('按月 ·')",
      )),
    "资源宝箱统计、概率或按月标题显示不完整",
    "390×720",
    "draws-resource",
  );
  await selectDrawCategory("general-recruit");
  await waitFor(
    () =>
      evaluate(
        "document.querySelector('#yjcm-stargazer-root').shadowRoot.querySelector('.draw-pools').textContent.includes('武将招募·测试')",
      ),
    "抽卡记录读取武将招募",
    15000,
  );
  assert.ok(await clickPool("武将招募·测试"), "找不到武将招募池");
  await waitFor(
    () =>
      evaluate(
        "document.querySelector('#yjcm-stargazer-root').shadowRoot.querySelector('.draw-main').textContent.includes('平均每抽将符')",
      ),
    "武将招募平均将符",
    15000,
  );
  const generalRecruitPanel = await evaluate(
    "document.querySelector('#yjcm-stargazer-root').shadowRoot.querySelector('.draw-main').textContent",
  );
  check(
    generalRecruitPanel.includes("转换将符") &&
      generalRecruitPanel.includes("平均每抽将符") &&
      generalRecruitPanel.includes("1.2") &&
      generalRecruitPanel.includes("招募流水") &&
      (await evaluate(
        "document.querySelector('#yjcm-stargazer-root').shadowRoot.querySelector('.draw-pools').textContent.includes('按月 ·')",
      )),
    "武将招募未显示平均每抽将符或按月标题",
    "390×720",
    "draws-general-recruit",
  );
  check(
    (await evaluate(
      "document.querySelector('#yjcm-stargazer-root').shadowRoot.querySelectorAll('.draw-main [data-draw=\"share\"]').length",
    )) === 0,
    "不可分享池仍显示分享按钮",
    "390×720",
    "draws-share",
  );
  await evaluate("ui.navigate('ongoing')");
  // 2v2 浮窗：从打开的主面板手动打开。
  const openFromPanel = await clickShadow(
    "#yjcm-stargazer-root",
    '[data-act="open-2v2"]',
  );
  check(openFromPanel, "主面板的 2v2 组阵按钮不可点击", "390×720", "2v2");
  await waitFor(
    () =>
      evaluate(
        "(() => { const host=document.querySelector('#yjcm-stargazer-2v2-root'); return !!host && !host.hidden; })()",
      ),
    "主面板打开 2v2 浮窗",
    10000,
  );
  const panelCollapsed = await evaluate(
    'document.querySelector("#yjcm-stargazer-root").shadowRoot.querySelector(".panel").hidden',
  );
  check(panelCollapsed, "打开 2v2 浮窗后主面板未收起", "390×720", "2v2");
  const floatButtonHit = await evaluate(`(() => {
    const root = document.querySelector("#yjcm-stargazer-2v2-root").shadowRoot;
    const button = root.querySelector('[data-act="sample"]');
    const rect = button.getBoundingClientRect();
    const hit = root.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
    return button === hit || button.contains(hit);
  })()`);
  check(floatButtonHit, "主面板打开后浮窗按钮不可点击", "390×720", "2v2");
  await send("Emulation.setDeviceMetricsOverride", {
    width: 1440,
    height: 720,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await evaluate(`(() => {
    const root = document.createElement("div");
    root.setAttribute("data-2v2-selection", "");
    root.setAttribute("data-mode-id", "8");
    root.setAttribute("data-phase", "selecting");
    root.setAttribute("data-self-seat", "1");
    root.style.cssText = "position:fixed;left:8px;top:8px;width:240px;height:320px;z-index:1";
    root.innerHTML = '<div data-seat="1" style="width:120px;height:180px"><b data-general-id="${sampleGeneralId}" style="display:block;width:80px;height:100px">x</b></div>';
    document.body.append(root);
  })()`);
  await waitFor(
    () =>
      evaluate(
        "(() => { const host=document.querySelector('#yjcm-stargazer-2v2-root'); return !!host && !host.hidden; })()",
      ),
    "2v2 浮窗",
    15000,
  );
  for (const [width, height] of [
    [1440, 720],
    [390, 720],
  ]) {
    const dimension = width + "×" + height;
    await send("Emulation.setDeviceMetricsOverride", {
      width,
      height,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await delay(120);
    const info = await evaluate(`(() => {
      const host = document.querySelector("#yjcm-stargazer-2v2-root");
      const shadow = host.shadowRoot;
      const box = (node) => {
        const rect = node.getBoundingClientRect();
        return { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom, width: rect.width, height: rect.height };
      };
      const sample = shadow.querySelector('[data-act="sample"]');
      const sampleBox = box(sample);
      const hit = shadow.elementFromPoint(sampleBox.left + sampleBox.width / 2, sampleBox.top + sampleBox.height / 2);
      return {
        host: box(host),
        window: box(shadow.querySelector(".window")),
        selectionText: shadow.querySelector(".selection").textContent,
        manualOpen: shadow.querySelector(".manual").open,
        options: shadow.querySelectorAll("[data-manual-odd] option").length,
        sampleHit: hit === sample || sample.contains(hit),
        foldText: shadow.querySelector('[data-act="fold"]').textContent,
      };
    })()`);
    console.log(JSON.stringify({ dimension, twoVTwo: info }));
    const inViewport = (box) =>
      box.width > 0 &&
      box.height > 0 &&
      box.left >= -1 &&
      box.top >= -1 &&
      box.right <= width + 1 &&
      box.bottom <= height + 1;
    check(inViewport(info.host), "2v2 浮窗超出视口", dimension, "2v2");
    check(inViewport(info.window), "2v2 浮窗内容被裁切", dimension, "2v2");
    check(info.manualOpen, "缺少手动补选入口", dimension, "2v2");
    check(info.options > 2, "手动武将下拉为空", dimension, "2v2");
    check(info.sampleHit, "采样按钮不可点击", dimension, "2v2");
    check(
      info.selectionText.includes("先后手未确认"),
      "未提示待补选状态",
      dimension,
      "2v2",
    );
  }
  const foldedClick = await clickShadow(
    "#yjcm-stargazer-2v2-root",
    '[data-act="fold"]',
  );
  check(foldedClick, "收起按钮不可点击", "390×720", "2v2");
  const folded = await evaluate(`(() => {
    const shadow = document.querySelector("#yjcm-stargazer-2v2-root").shadowRoot;
    return {
      body: shadow.querySelector(".body").clientHeight,
      text: shadow.querySelector('[data-act="fold"]').textContent,
    };
  })()`);
  check(
    folded.body === 0 && folded.text === "展开",
    "折叠后仍占用高度",
    "390×720",
    "2v2",
  );
  const expandedClick = await clickShadow(
    "#yjcm-stargazer-2v2-root",
    '[data-act="fold"]',
  );
  check(expandedClick, "展开按钮不可点击", "390×720", "2v2");
  const closedClick = await clickShadow(
    "#yjcm-stargazer-2v2-root",
    '[data-act="close"]',
  );
  check(closedClick, "关闭按钮不可点击", "390×720", "2v2");
  const closed = await evaluate(
    "document.querySelector('#yjcm-stargazer-2v2-root').hidden",
  );
  check(closed, "关闭后浮窗仍显示", "390×720", "2v2");
  await evaluate("document.querySelector('[data-2v2-selection]')?.remove()");
  // 完整选将：注入月表中真实存在的一对武将，验证浮窗自动走真实内联 Worker 并显示胜率。
  await send("Emulation.setDeviceMetricsOverride", {
    width: 1440,
    height: 720,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await delay(100);
  await evaluate(`(() => {
    const root = document.createElement("div");
    root.setAttribute("data-2v2-selection", "");
    root.setAttribute("data-mode-id", "8");
    root.setAttribute("data-phase", "selecting");
    root.setAttribute("data-team-order", ${JSON.stringify(autoRow[0] ? "second" : "first")});
    root.setAttribute("data-self-seat", "1");
    root.setAttribute("data-teammate-seat", "4");
    root.style.cssText = "position:fixed;left:8px;top:8px;width:260px;height:360px;z-index:1";
    root.innerHTML = '<div data-seat="1" style="width:120px;height:180px"><b data-general-id="${autoOddId}" style="display:block;width:80px;height:100px">x</b></div><div data-seat="4" style="width:120px;height:180px"><b data-general-id="${autoEvenId}" style="display:block;width:80px;height:100px">y</b></div>';
    document.body.append(root);
  })()`);
  await delay(300);
  const autoStayedHidden = await evaluate(
    "(() => { const h=document.querySelector('#yjcm-stargazer-2v2-root'); return !h || h.hidden; })()",
  );
  check(autoStayedHidden, "选将时角落浮窗仍会自动弹出", "1440×720", "2v2-auto");
  // 角落浮窗改为手动兜底：从主面板打开后仍应正常推荐。
  await evaluate("ui.click('.launch')");
  const manualFloatOpen = await clickShadow(
    "#yjcm-stargazer-root",
    '[data-act="open-2v2"]',
  );
  check(manualFloatOpen, "手动打开 2v2 浮窗失败", "1440×720", "2v2-auto");
  await waitFor(
    () =>
      evaluate(
        "(() => { const h=document.querySelector('#yjcm-stargazer-2v2-root'); return !!h && !h.hidden; })()",
      ),
    "2v2 手动浮窗",
    10000,
  );
  await waitFor(
    () =>
      evaluate(
        "(() => { const s=document.querySelector('#yjcm-stargazer-2v2-root').shadowRoot; return !!s.querySelector('.results .row'); })()",
      ),
    "2v2 自动推荐结果",
    20000,
  );
  const auto = await evaluate(`(() => {
    const shadow = document.querySelector("#yjcm-stargazer-2v2-root").shadowRoot;
    return {
      rows: shadow.querySelectorAll(".results .row").length,
      text: shadow.querySelector(".results").textContent,
      meta: shadow.querySelector(".results .meta").textContent,
      selection: shadow.querySelector(".selection").textContent,
    };
  })()`);
  console.log(JSON.stringify({ dimension: "1440×720", twoVTwoAuto: auto }));
  check(auto.rows > 0, "自动推荐没有结果行", "1440×720", "2v2-auto");
  check(
    /\d+\.\d%/.test(auto.text),
    "自动推荐未显示胜率",
    "1440×720",
    "2v2-auto",
  );
  check(
    auto.text.includes("奇数位") && auto.text.includes("偶数位"),
    "自动推荐未标注奇偶位",
    "1440×720",
    "2v2-auto",
  );
  check(
    auto.meta.includes("组搭配"),
    "自动推荐缺少样本统计",
    "1440×720",
    "2v2-auto",
  );
  check(
    auto.selection.includes("先手") || auto.selection.includes("后手"),
    "自动推荐未显示先后手",
    "1440×720",
    "2v2-auto",
  );
  await evaluate("document.querySelector('[data-2v2-selection]')?.remove()");
  assert.ok(manifest.runtimeCharacters[autoOddId]);
  assert.ok(manifest.runtimeCharacters[autoEvenId]);
  await delay(600);
  await evaluate(`(() => {
    const stage = { numChildren: 1, getChildAt: () => view };
    const view = {
      name: 'NSHappySelectGeneralWindow', parent: stage,
      selfSeatUI: { SeatID: 0, seatNumTxt: { text: ${JSON.stringify(autoRow[0] ? "3号位" : "1号位")} } },
      partnerSeatUI: { SeatID: 1, seatNumTxt: { text: ${JSON.stringify(autoRow[0] ? "2号位" : "4号位")} } },
      panel: { CurDrawRenderers: [{ GeneralID: ${autoOddId} }] },
      partnerpanel: { CurDrawRenderers: [{ Card: { CardId: ${autoEvenId} } }] },
    };
    window.Laya = { stage };
  })()`);
  await waitFor(
    () =>
      evaluate(`(() => {
      const h = document.querySelector('#yjcm-stargazer-2v2-root');
      return h && !h.hidden && !!h.shadowRoot.querySelector('.results .row');
    })()`),
    "Laya 画布夹具自动推荐",
    10000,
  );
  const layaAuto = await evaluate(`(() => {
    const s = document.querySelector('#yjcm-stargazer-2v2-root').shadowRoot;
    return { result: s.querySelector('.results .row').textContent, selection: s.querySelector('.selection').textContent };
  })()`);
  console.log(JSON.stringify({ dimension: "1440×720", twoVTwoLaya: layaAuto }));
  assert.ok(layaAuto.selection.includes(autoRow[0] ? "后手" : "先手"));
  assert.ok(layaAuto.result.includes(`${autoRow[3]} / ${autoRow[4]} 场`));
  await send("Page.setDownloadBehavior", {
    behavior: "allow",
    downloadPath: profile,
  });
  assert.ok(
    await clickShadow("#yjcm-stargazer-2v2-root", '[data-act="sample"]'),
  );
  const samplePath = join(profile, "观星问计-2v2选将采样.json");
  await waitFor(() => existsSync(samplePath), "2v2 采样下载落盘");
  const sample = JSON.parse(await readFile(samplePath, "utf8"));
  assert.equal(sample.status, "selection-matched");
  assert.equal(sample.structure.selectionControls, 0);
  assert.equal(sample.structure.runtime.window, "NSHappySelectGeneralWindow");
  assert.deepEqual(
    sample.selection.self.map(({ id }) => id),
    [autoOddId],
  );
  assert.deepEqual(
    sample.selection.teammate.map(({ id }) => id),
    [autoEvenId],
  );
  console.log(
    JSON.stringify({
      twoVTwoSample: sample.status,
      engine: sample.structure.runtime.engine,
    }),
  );
  await clickShadow("#yjcm-stargazer-2v2-root", '[data-act="close"]');
  await evaluate("delete window.Laya");
  await delay(600);
  // 头像旁覆盖层：用带主画布坐标的 Laya 夹具验证 B 标签、悬停、穿透和窄屏。
  await send("Emulation.setDeviceMetricsOverride", {
    width: 1440,
    height: 720,
    deviceScaleFactor: 1,
    mobile: false,
  });
  const selfSeat = autoRow[0] ? 3 : 4;
  const teammateSeat = 5 - selfSeat;
  const selfPairId = selfSeat % 2 ? autoOddId : autoEvenId;
  const teammatePairId = selfSeat % 2 ? autoEvenId : autoOddId;
  await evaluate(`(() => {
    const canvas = document.createElement("canvas");
    canvas.id = "layaCanvas";
    canvas.width = 1600;
    canvas.height = 1000;
    canvas.style.cssText = "position:fixed;left:0;top:0;width:100vw;height:100vh;z-index:0;display:block";
    document.body.append(canvas);
    class Point { constructor(x, y) { this.x = x; this.y = y; } }
    const avatar = (gx, gy) => ({
      width: 90, height: 90, visible: true,
      localToGlobal(point) { return new Point(gx + point.x, gy + point.y); },
    });
    const card = (id, gx, gy) => ({
      GeneralID: id,
      generalUI: { optImg: avatar(gx, gy) },
    });
    const view = {
      name: "NSHappySelectGeneralWindow",
      selfSeatUI: { SeatID: 0, seatNumTxt: { text: ${JSON.stringify(selfSeat + "号位")} } },
      partnerSeatUI: { SeatID: 3, seatNumTxt: { text: ${JSON.stringify(teammateSeat + "号位")} } },
      panel: { CurDrawRenderers: [card(${selfPairId}, 200, 300), card(${extraIds[0]}, 320, 300)] },
      partnerpanel: { CurDrawRenderers: [card(${teammatePairId}, 1000, 300), card(${extraIds[1]}, 1120, 300)] },
      countDownUI: avatar(500, 900),
    };
    const stage = {
      numChildren: 1,
      getChildAt: () => view,
      transform: { a: 1, b: 0, c: 0, d: 1, tx: 0, ty: 0 },
    };
    view.parent = stage;
    window.Laya = { stage, Point, Render: { canvas } };
  })()`);
  await waitFor(
    () =>
      evaluate(`(() => {
        const host = document.querySelector("#yjcm-stargazer-2v2-avatars");
        return !!host && !host.hidden && !!host.shadowRoot.querySelector(".label");
      })()`),
    "头像旁覆盖层标签",
    15000,
  );
  const avatarOverlay = await evaluate(`(() => {
    const host = document.querySelector("#yjcm-stargazer-2v2-avatars");
    const shadow = host.shadowRoot;
    const inViewport = (rect) => rect.left >= 0 && rect.top >= 0 && rect.right <= innerWidth + 1 && rect.bottom <= innerHeight + 1;
    const card = shadow.querySelector(".top5");
    const rows = [...card.querySelectorAll("li")];
    return {
      pointer: getComputedStyle(host).pointerEvents,
      css: shadow.querySelector("style").textContent,
      labels: [...shadow.querySelectorAll(".label")].map((node) => ({
        text: node.textContent,
        inViewport: inViewport(node.getBoundingClientRect()),
        clipped: node.scrollHeight > node.clientHeight + 1 || node.scrollWidth > node.clientWidth + 1,
      })),
      top5: {
        hidden: card.hidden,
        pointer: getComputedStyle(card).pointerEvents,
        rect: card.getBoundingClientRect().toJSON(),
        rows: rows.length,
        text: card.textContent,
        clipped: !card.hidden && (card.scrollHeight > card.clientHeight + 1 || card.scrollWidth > card.clientWidth + 1),
        rowRects: rows.map((row) => row.getBoundingClientRect().toJSON()),
      },
    };
  })()`);
  console.log(
    JSON.stringify({
      dimension: "1440×720",
      avatarOverlay: avatarOverlay.labels,
      top5: avatarOverlay.top5,
    }),
  );
  check(
    avatarOverlay.top5.hidden === false &&
      avatarOverlay.top5.rows >= 1 &&
      avatarOverlay.top5.rect.left >= 0 &&
      avatarOverlay.top5.rect.top >= 0 &&
      avatarOverlay.top5.rect.right <= 1440 &&
      avatarOverlay.top5.rect.bottom <= 720,
    "中间 Top 5 未在视口内显示",
    "1440×720",
    "2v2-top5",
  );
  check(
    !avatarOverlay.top5.clipped &&
      /%/.test(avatarOverlay.top5.text) &&
      /\/\d+/.test(avatarOverlay.top5.text),
    "中间 Top 5 文字裁切或缺少胜率/场次",
    "1440×720",
    "2v2-top5",
  );
  check(
    !avatarOverlay.top5.hidden && avatarOverlay.top5.rows <= 5,
    "中间 Top 5 超过五组或未显示",
    "1440×720",
    "2v2-top5",
  );
  check(
    avatarOverlay.top5.pointer === "none",
    "中间 Top 5 未设置鼠标穿透",
    "1440×720",
    "2v2-top5",
  );
  if (!avatarOverlay.top5.hidden && avatarOverlay.top5.rowRects.length) {
    const row = avatarOverlay.top5.rowRects[0];
    await send("Input.dispatchMouseEvent", {
      type: "mouseMoved",
      x: row.left + row.width / 2,
      y: row.top + row.height / 2,
      button: "none",
    });
    await waitFor(
      () =>
        evaluate(`(() => {
          const shadow = document.querySelector("#yjcm-stargazer-2v2-avatars").shadowRoot;
          return !shadow.querySelector(".highlight:not(.second)").hidden &&
            !shadow.querySelector(".highlight.second").hidden &&
            !!shadow.querySelector(".top5 li.active");
        })()`),
      "Top 5 行悬停双高亮",
      5000,
    );
    const top5Hover = await evaluate(`(() => {
      const shadow = document.querySelector("#yjcm-stargazer-2v2-avatars").shadowRoot;
      return {
        first: shadow.querySelector(".highlight:not(.second)").getBoundingClientRect().toJSON(),
        second: shadow.querySelector(".highlight.second").getBoundingClientRect().toJSON(),
        active: shadow.querySelector(".top5 li.active").textContent,
      };
    })()`);
    console.log(JSON.stringify({ twoVTwoTop5Hover: top5Hover }));
    check(
      top5Hover.first.width > 0 && top5Hover.second.width > 0,
      "Top 5 行悬停未同时高亮双侧",
      "1440×720",
      "2v2-top5",
    );
    const hit = (a, b) =>
      !(
        a.right <= b.left ||
        b.right <= a.left ||
        a.bottom <= b.top ||
        b.bottom <= a.top
      );
    check(
      !hit(avatarOverlay.top5.rect, top5Hover.first) &&
        !hit(avatarOverlay.top5.rect, top5Hover.second),
      "中间 Top 5 与头像重叠",
      "1440×720",
      "2v2-top5",
    );
  }
  check(
    avatarOverlay.pointer === "none",
    "覆盖层未设置鼠标穿透",
    "1440×720",
    "2v2-avatars",
  );
  check(
    avatarOverlay.labels.length >= 2 &&
      avatarOverlay.labels.every((label) => label.inViewport),
    "头像标签缺失或超出视口",
    "1440×720",
    "2v2-avatars",
  );
  check(
    avatarOverlay.labels.every((label) => !label.clipped),
    "头像标签文字被裁切",
    "1440×720",
    "2v2-avatars",
  );
  const floatWhileAvatars = await evaluate(
    "(() => { const h=document.querySelector('#yjcm-stargazer-2v2-root'); return !h || h.hidden; })()",
  );
  check(
    floatWhileAvatars,
    "头像覆盖层出现时角落浮窗仍遮挡",
    "1440×720",
    "2v2-avatars",
  );
  check(
    avatarOverlay.labels.some((label) => /%/.test(label.text)),
    "头像标签未显示胜率",
    "1440×720",
    "2v2-avatars",
  );
  check(
    avatarOverlay.css.includes("#c8a45a") &&
      !/green|#22c55e|#4caf50/i.test(avatarOverlay.css),
    "覆盖层配色仍含绿色或缺少鎏金",
    "1440×720",
    "2v2-avatars",
  );
  // 悬停原头像区域，显示场次详情与对侧描边。
  await send("Input.dispatchMouseEvent", {
    type: "mouseMoved",
    x: 220.5,
    y: 248.4,
    button: "none",
  });
  await waitFor(
    () =>
      evaluate(`(() => {
        const shadow = document.querySelector("#yjcm-stargazer-2v2-avatars").shadowRoot;
        const detail = shadow.querySelector(".detail");
        return !detail.hidden && !shadow.querySelector(".highlight").hidden;
      })()`),
    "头像悬停详情",
    5000,
  );
  const hoverDetail = await evaluate(
    'document.querySelector("#yjcm-stargazer-2v2-avatars").shadowRoot.querySelector(".detail").textContent',
  );
  console.log(JSON.stringify({ twoVTwoAvatarHover: hoverDetail }));
  check(
    hoverDetail.includes(`${autoRow[3]} / ${autoRow[4]} 场`),
    "头像悬停详情缺少胜场/总场",
    "1440×720",
    "2v2-avatars",
  );
  // 覆盖层全穿透：在同坐标放一个按钮，真实鼠标点击应命中按钮。
  await evaluate(`(() => {
    const button = document.createElement("button");
    button.id = "avatar-hit-probe";
    button.textContent = "probe";
    button.style.cssText = "position:fixed;left:206px;top:234px;width:30px;height:30px;z-index:5";
    window.__avatarClicks = 0;
    button.onclick = () => window.__avatarClicks++;
    document.body.append(button);
  })()`);
  for (const [type, buttons] of [
    ["mousePressed", 1],
    ["mouseReleased", 0],
  ])
    await send("Input.dispatchMouseEvent", {
      type,
      x: 220.5,
      y: 248.4,
      button: "left",
      buttons,
      clickCount: 1,
    });
  const avatarClicks = await evaluate("window.__avatarClicks");
  check(avatarClicks === 1, "覆盖层阻挡了底层点击", "1440×720", "2v2-avatars");
  await evaluate('document.getElementById("avatar-hit-probe")?.remove()');
  // 窄窗口：头像标签跟随主画布缩放，仍应在视口内。
  await send("Emulation.setDeviceMetricsOverride", {
    width: 390,
    height: 720,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await delay(300);
  const narrowLabels = await evaluate(`(() => {
    const shadow = document.querySelector("#yjcm-stargazer-2v2-avatars").shadowRoot;
    return [...shadow.querySelectorAll(".label")].map((node) => {
      const rect = node.getBoundingClientRect();
      return {
        text: node.textContent,
        inside: rect.left >= 0 && rect.top >= 0 && rect.right <= innerWidth + 1 && rect.bottom <= innerHeight + 1,
        clipped: node.scrollHeight > node.clientHeight + 1 || node.scrollWidth > node.clientWidth + 1,
      };
    });
  })()`);
  console.log(
    JSON.stringify({ dimension: "390×720", avatarOverlay: narrowLabels }),
  );
  check(
    narrowLabels.length >= 2 && narrowLabels.every((label) => label.inside),
    "窄屏头像标签缺失或超出视口",
    "390×720",
    "2v2-avatars",
  );
  check(
    narrowLabels.every((label) => !label.clipped),
    "窄屏头像标签文字被裁切",
    "390×720",
    "2v2-avatars",
  );
  const narrowTop5 = await evaluate(`(() => {
    const card = document.querySelector("#yjcm-stargazer-2v2-avatars").shadowRoot.querySelector(".top5");
    const rect = card.getBoundingClientRect();
    return {
      hidden: card.hidden,
      inside: rect.left >= 0 && rect.top >= 0 && rect.right <= innerWidth + 1 && rect.bottom <= innerHeight + 1,
      clipped: !card.hidden && (card.scrollHeight > card.clientHeight + 1 || card.scrollWidth > card.clientWidth + 1),
      rect: rect.toJSON(),
    };
  })()`);
  console.log(JSON.stringify({ dimension: "390×720", top5: narrowTop5 }));
  check(
    narrowTop5.hidden || (narrowTop5.inside && !narrowTop5.clipped),
    "窄屏中间 Top 5 超出视口或文字裁切",
    "390×720",
    "2v2-top5",
  );
  await evaluate("delete window.Laya");
  await evaluate('document.getElementById("layaCanvas")?.remove()');
  await delay(600);
  const overlayCleared = await evaluate(`(() => {
    const host = document.querySelector("#yjcm-stargazer-2v2-avatars");
    return !host || (host.hidden && getComputedStyle(host).display === "none");
  })()`);
  check(overlayCleared, "离开选将后头像覆盖层未清理", "390×720", "2v2-avatars");
  // 1280px 实机比例 + 五行长将名：榜单内部名字必须完整，不能只测外框。
  await send("Emulation.setDeviceMetricsOverride", {
    width: 1280,
    height: 720,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await evaluate(`(() => {
    const canvas = document.createElement("canvas");
    canvas.id = "layaCanvas";
    canvas.width = 1600;
    canvas.height = 1000;
    canvas.style.cssText = "position:fixed;left:0;top:0;width:100vw;height:100vh;z-index:0;display:block";
    document.body.append(canvas);
    class Point { constructor(x, y) { this.x = x; this.y = y; } }
    const avatar = (gx, gy, width = 90, height = 90) => ({
      width, height, visible: true,
      localToGlobal(point) { return new Point(gx + point.x, gy + point.y); },
    });
    const card = (id, gx, gy, badge) => ({
      GeneralID: id,
      generalUI: {
        optImg: avatar(gx, gy),
        ...(badge ? { recommendTex: avatar(gx + 12, gy - 14, 58, 14) } : {}),
      },
    });
    const teammates = [1330, 2400, 1505, 957, 2224];
    const selfCards = [60, 150, 240, 330, 420, 510, 600].map((x) => card(1107, x, 400, x === 420));
    const partnerCards = [
      ...teammates.map((id, index) => card(id, 912 + index * 90, 400, index < 2)),
      card(1330, 1362, 400),
      card(2400, 1452, 400),
    ];
    const view = {
      name: "NSHappySelectGeneralWindow",
      selfSeatUI: { SeatID: 0, seatNumTxt: { text: "1号位" }, generalUI: avatar(300, 60, 200, 240) },
      partnerSeatUI: { SeatID: 3, seatNumTxt: { text: "4号位" }, generalUI: avatar(1100, 60, 200, 240) },
      panel: { CurDrawRenderers: selfCards },
      partnerpanel: { CurDrawRenderers: partnerCards },
      countDownUI: avatar(500, 900, 800, 40),
    };
    const stage = { numChildren: 1, getChildAt: () => view, transform: { a: 1, b: 0, c: 0, d: 1, tx: 0, ty: 0 } };
    view.parent = stage;
    window.Laya = { stage, Point, Render: { canvas } };
    window.__splitView = view;
  })()`);
  await waitFor(
    () =>
      evaluate(`(() => {
        const shadow = document.querySelector("#yjcm-stargazer-2v2-avatars")?.shadowRoot;
        return !!shadow && !shadow.querySelector(".top5").hidden && shadow.querySelectorAll(".top5 li").length === 5;
      })()`),
    "1280 长名 Top 5 五行",
    15000,
  );
  const longTop5 = await evaluate(`(() => {
    const shadow = document.querySelector("#yjcm-stargazer-2v2-avatars").shadowRoot;
    const card = shadow.querySelector(".top5");
    const rows = [...card.querySelectorAll("li")];
    const rect = card.getBoundingClientRect();
    const avatars = [
      { left: 240, top: 43.2, right: 400, bottom: 216 },
      { left: 880, top: 43.2, right: 1040, bottom: 216 },
      ...[60, 150, 240, 330, 420, 510, 600].map((stageX) => {
        const left = stageX * 0.8, top = 400 * 0.72;
        return { left, top, right: left + 90 * 0.8, bottom: top + 90 * 0.72 };
      }),
      ...[912, 1002, 1092, 1182, 1272, 1362, 1452].map((stageX) => {
        const left = stageX * 0.8, top = 400 * 0.72;
        return { left, top, right: left + 90 * 0.8, bottom: top + 90 * 0.72 };
      }),
    ];
    const hit = (a, b) => !(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top);
    return {
      rect: rect.toJSON(),
      rows: rows.map((row) => {
        const names = row.querySelector(".names");
        return {
          text: names.textContent,
          clipped: names.scrollWidth > names.clientWidth + 1 || names.scrollHeight > names.clientHeight + 1,
          namesRect: names.getBoundingClientRect().toJSON(),
        };
      }),
      clipped: card.scrollHeight > card.clientHeight + 1 || card.scrollWidth > card.clientWidth + 1,
      overlapsAvatar: avatars.some((avatar) => hit(rect, avatar)),
      insideBigGap: rect.left >= 399 && rect.right <= 881 && rect.top < 216,
      inside: rect.left >= 0 && rect.top >= 0 && rect.right <= innerWidth + 1 && rect.bottom <= innerHeight + 1,
      labels: [...shadow.querySelectorAll(".label")].map((label) => {
        const bounds = label.getBoundingClientRect();
        return {
          text: label.textContent,
          wrapped: label.classList.contains("wrapped"),
          clipped: label.scrollWidth > label.clientWidth + 1 || label.scrollHeight > label.clientHeight + 1,
          parts: [...label.querySelectorAll("b, .rate, small")].map((part) => ({
            text: part.textContent,
            clipped: part.scrollWidth > part.clientWidth + 1 || part.scrollHeight > part.clientHeight + 1,
          })),
          overlapsCard: hit(rect, bounds),
        };
      }),
      rowRects: rows.map((row) => row.getBoundingClientRect().toJSON()),
    };
  })()`);
  console.log(JSON.stringify({ dimension: "1280×720", longTop5 }));
  check(
    longTop5.rows.length === 5 &&
      longTop5.rows.some((row) => row.text.includes("甘夫人糜夫人")) &&
      longTop5.rows.some((row) => row.text.includes("乐蔡文姬")),
    "1280 长名 Top 5 行数或名字缺失",
    "1280×720",
    "2v2-top5-long",
  );
  check(
    longTop5.rows.every((row) => !row.clipped) && !longTop5.clipped,
    "1280 长名 Top 5 名字仍被截断",
    "1280×720",
    "2v2-top5-long",
  );
  check(
    longTop5.inside && !longTop5.overlapsAvatar,
    "1280 长名 Top 5 超出视口或压住头像",
    "1280×720",
    "2v2-top5-long",
  );
  check(
    longTop5.insideBigGap,
    "1280 双层夹具未把 Top 5 放进双大卡空隙",
    "1280×720",
    "2v2-top5-long",
  );
  check(
    longTop5.labels.every(
      (label) => !label.clipped && label.parts.every((part) => !part.clipped),
    ),
    "1280 长名头像标签仍被截断",
    "1280×720",
    "2v2-top5-long",
  );
  check(
    longTop5.labels.some((label) => label.wrapped),
    "1280 长名头像标签未触发换行",
    "1280×720",
    "2v2-top5-long",
  );
  check(
    longTop5.labels.every((label) => !label.overlapsCard),
    "1280 长名头像标签与 Top 5 重叠",
    "1280×720",
    "2v2-top5-long",
  );
  const firstLongRow = longTop5.rowRects[0];
  await send("Input.dispatchMouseEvent", {
    type: "mouseMoved",
    x: firstLongRow.left + firstLongRow.width / 2,
    y: firstLongRow.top + firstLongRow.height / 2,
    button: "none",
  });
  await waitFor(
    () =>
      evaluate(`(() => {
        const shadow = document.querySelector("#yjcm-stargazer-2v2-avatars").shadowRoot;
        return !shadow.querySelector(".highlight:not(.second)").hidden &&
          !shadow.querySelector(".highlight.second").hidden &&
          !!shadow.querySelector(".top5 li.active");
      })()`),
    "1280 长名 Top 5 行悬停",
    5000,
  );
  const longCardCenter = {
    x: longTop5.rect.left + longTop5.rect.width / 2,
    y: longTop5.rect.top + longTop5.rect.height / 2,
  };
  await evaluate(`(() => {
    const button = document.createElement("button");
    button.id = "top5-hit-probe";
    button.textContent = "probe";
    button.style.cssText = ${JSON.stringify(`position:fixed;left:${longCardCenter.x}px;top:${longCardCenter.y}px;width:24px;height:24px;z-index:5;transform:translate(-50%,-50%)`)};
    window.__top5Clicks = 0;
    button.onclick = () => window.__top5Clicks++;
    document.body.append(button);
  })()`);
  for (const [type, buttons] of [
    ["mousePressed", 1],
    ["mouseReleased", 0],
  ])
    await send("Input.dispatchMouseEvent", {
      type,
      x: longCardCenter.x,
      y: longCardCenter.y,
      button: "left",
      buttons,
      clickCount: 1,
    });
  const top5Clicks = await evaluate("window.__top5Clicks");
  check(
    top5Clicks === 1,
    "中间 Top 5 阻挡了底层点击",
    "1280×720",
    "2v2-top5-long",
  );
  await evaluate('document.getElementById("top5-hit-probe")?.remove()');
  const splitBefore = await evaluate(`(() => {
    const card = document.querySelector('#yjcm-stargazer-2v2-avatars').shadowRoot.querySelector('.top5');
    const rect = card.getBoundingClientRect();
    return { left: rect.left, top: rect.top, mid: rect.left + rect.width / 2 };
  })()`);
  await evaluate(`(() => {
    const view = window.__splitView;
    view.countDownUI = {
      width: 800, height: 120, visible: true,
      localToGlobal(point) { return { x: 500 + point.x, y: 50 + point.y }; },
    };
  })()`);
  await waitFor(
    () =>
      evaluate(`(() => {
        const card = document.querySelector('#yjcm-stargazer-2v2-avatars')?.shadowRoot.querySelector('.top5');
        return card && !card.hidden && card.getBoundingClientRect().top > ${splitBefore.top + 10};
      })()`),
    "分框顶部倒计时遮挡后下移",
    10000,
  );
  const splitShifted = await evaluate(`(() => {
    const card = document.querySelector('#yjcm-stargazer-2v2-avatars').shadowRoot.querySelector('.top5');
    const rect = card.getBoundingClientRect();
    return { left: rect.left, top: rect.top, mid: rect.left + rect.width / 2, rows: card.querySelectorAll('li').length };
  })()`);
  console.log(JSON.stringify({ splitBefore, splitShifted }));
  check(
    splitShifted.rows === 5 &&
      splitShifted.top >= 170 * 0.72 + 1.9 &&
      Math.abs(splitBefore.mid - 640.8) < 0.1 &&
      Math.abs(splitShifted.mid - splitBefore.mid) < 0.1 &&
      Math.abs(splitShifted.left - splitBefore.left) < 1,
    "分框顶部倒计时遮挡后未保持同一中线下移",
    "1280×720",
    "2v2-split-countdown",
  );
  // 巅峰赛底排只有 80px 缝，顶部仍有空间，必须沿同一中线显示完整五行。
  await evaluate(`(() => {
    const view = window.__splitView;
    view.name = "PeakSelectGeneralWindow";
    view.partnerPanel = view.partnerpanel;
    delete view.partnerpanel;
    view.panel.CurDrawRenderers.at(-1).generalUI.optImg.width = 212;
    view.countDownUI.height = 65;
    window.dispatchEvent(new Event("resize"));
  })()`);
  await waitFor(() => evaluate(`(() => {
    const root = document.querySelector('#yjcm-stargazer-2v2-avatars').shadowRoot;
    const card = root.querySelector('.top5');
    return root.querySelector('.mode').textContent.includes('巅峰赛') &&
      !card.hidden && card.querySelectorAll('li').length === 5;
  })()`), "巅峰赛窄底排中线上方榜单");
  const peak = await evaluate(`(() => {
    const card = document.querySelector('#yjcm-stargazer-2v2-avatars').shadowRoot.querySelector('.top5');
    const r = card.getBoundingClientRect();
    return { mid: r.left + r.width / 2, top: r.top, bottom: r.bottom, width: r.width };
  })()`);
  console.log(JSON.stringify({ peak }));
  check(Math.abs(peak.mid - 689.6) < 0.1 && peak.top > 115 * 0.72 &&
    peak.bottom < 386 * 0.72 && peak.width >= 120,
    "巅峰赛窄缝未沿中线避让", "1280×720", "2v2-peak");
  // 分框截图比例。下排中间仅 110px，排行榜仍应在两幅大卡的正中。
  await evaluate(`(() => {
    const view = window.__splitView;
    const sprite = (x,y,width,height) => ({ width, height,
      localToGlobal: p => ({x:x+p.x, y:y+p.y}) });
    view.name = "NSHappySelectGeneralWindow";
    view.partnerpanel = view.partnerPanel;
    delete view.partnerPanel;
    view.selfSeatUI.bg = sprite(420,60,200,255);
    view.partnerSeatUI.bg = sprite(990,60,200,255);
    view.brotherDesc = sprite(400,50,800,340);
    view.panel.CurDrawRenderers = [1250,801,1642,1110,1504,1098,1782].map((GeneralID,i)=>({
      GeneralID, ...sprite(115+i%4*172,460+Math.floor(i/4)*180,114,114) }));
    view.partnerpanel.CurDrawRenderers = [1248,1682,218,903,1681,332,1238].map((GeneralID,i)=>({
      GeneralID, ...sprite(855+i%4*172,460+Math.floor(i/4)*180,114,114) }));
    view.countDownUI = sprite(500,824,600,14);
    document.querySelector("#layaCanvas").height = 900;
    window.dispatchEvent(new Event("resize"));
  })()`);
  const raised = await waitFor(async () => evaluate(`(() => {
    const root = document.querySelector('#yjcm-stargazer-2v2-avatars').shadowRoot;
    const el = root.querySelector('.top5'), r = el.getBoundingClientRect();
    return !el.hidden && !root.querySelector('.mode').textContent.includes('巅峰赛') &&
      Math.abs(r.left+r.width/2-640)<.1 && {top:r.top,bottom:r.bottom,mid:r.top+r.height/2,rows:el.querySelectorAll("li").length};
  })()`), "分框双立绘间榜单");
  console.log(JSON.stringify({ raised }));
  assert.ok(raised.rows===5 && Math.abs(raised.mid-148.8)<1 && raised.bottom < 315*.8);
  // 复现两张标注图的画布偏移和 125% 缩放。断言按截图中的物理像素计算。
  const redCircle = async (shared, shortList = false) => {
    await send("Emulation.setDeviceMetricsOverride", {
      width: 1304, height: 768, deviceScaleFactor: 1.25, mobile: false,
    });
    await evaluate(`(() => {
      const canvas = document.querySelector("#layaCanvas");
      canvas.width=1630; canvas.height=1032;
      canvas.style.height="825.6px"; canvas.style.top="${shared ? -3.2 : -46.4}px";
      Object.assign(window.Laya.stage.transform,{tx:15,ty:66});
      window.dispatchEvent(new Event("resize"));
    })()`);
    await delay(750);
    const box = await evaluate(`(() => {
      const root=document.querySelector('#yjcm-stargazer-2v2-avatars').shadowRoot;
      const card=root.querySelector('.top5'), r=card.getBoundingClientRect();
      const labels=[...root.querySelectorAll('.label')];
      return { left:r.left*1.25, top:r.top*1.25, right:r.right*1.25, bottom:r.bottom*1.25,
        rows:card.querySelectorAll("li").length, strip:card.classList.contains("strip"),
        labels:labels.length, baseline:[...new Set(labels.map(n=>n.offsetTop))],
        ordered:labels.sort((a,b)=>a.offsetTop-b.offsetTop || a.offsetLeft-b.offsetLeft).map(n=>n.textContent),
        stats:[...card.querySelectorAll('.games')].map(n=>n.textContent),
        clipped:[...card.querySelectorAll('li,.names,.metrics')].some(n=>n.scrollWidth>n.clientWidth+1) };
    })()`);
    console.log(JSON.stringify({redCircle:shared?"shared":"split",box}));
    assert.ok(!box.strip && !box.clipped && box.rows === (shortList ? 4 : 5));
    if (shared) {
      assert.ok(box.left >= 1200 && box.right <= 1455 && box.top >= 125 && box.bottom <= 390);
      assert.ok(box.labels === 10 && box.baseline.length === 1 && box.baseline[0]*1.25 > 708);
      if (shortList) {
        assert.equal(box.ordered[3], "样本不足", "正式版谋胡车儿已对应月表");
        assert.equal(box.ordered.at(-1), "样本不足", "谋胡烈已按编号 1741 查询己方方向");
        assert.deepEqual(box.stats, ["54/98","75/150","37/80","214/498"]);
      }
    } else {
      assert.deepEqual(box.stats, ["76/135","54/103","49/104","58/124","41/95"]);
      assert.equal(box.ordered[11], "样本不足", "正式版谋程昱已对应月表");
      assert.ok(box.left >= 680 && box.right <= 924 && box.top >= 100 && box.bottom <= 290);
    }
    await send("Emulation.setDeviceMetricsOverride", {
      width:1280, height:720, deviceScaleFactor:1, mobile:false,
    });
    await evaluate(`(() => {
      const canvas = document.querySelector("#layaCanvas");
      canvas.width=1600; canvas.height=900;
      canvas.style.height="100vh"; canvas.style.top="0px";
      Object.assign(window.Laya.stage.transform,{tx:0,ty:0});
      window.dispatchEvent(new Event("resize"));
    })()`);
  };
  await redCircle(false);
  // 共用将框：一排 10 卡、模式/座次/先后手、单卡标签、Top 5 双高亮和锁定收窄。
  await evaluate(`(() => {
    const canvas = document.querySelector('#layaCanvas');
    class Point { constructor(x, y) { this.x = x; this.y = y; } }
    const sprite = (gx, gy, width, height) => ({
      width, height, visible: true,
      localToGlobal(point) { return new Point(gx + point.x, gy + point.y); },
    });
    const ids = [509, 222, 1110, 2202, 1693, 1036, 1245, 1095, 1415, 1123];
    canvas.height = 900;
    const cards = ids.map((id, index) => ({
      GeneralID: id,
      ...sprite(120 + index * 139, 544, 103, 103),
    }));
    const view = {
      name: 'HappyTeamSelectGeneralWindow',
      tipTxt: { visible: true, _innerHTML: "请等待队友选择" },
      selfSeatUI: {
        GeneralID: 1095, isConfirm: false,
        generalUI: { generalSkinAvatar: {
          ...sprite(454, 60, 370, 305), contentSp: sprite(510, 95, 196, 250),
        } },
        nameBg: sprite(458, 349, 300, 30),
        nameLabel: { ...sprite(470, 350, 276, 24), textWidth: 350, align: 'center' },
        officialTag: sprite(540, 417, 125, 26),
        confirmBtn: sprite(555, 255, 106, 45),
      },
      partnerSeatUI: {
        GeneralID: 1245, isConfirm: false,
        ...sprite(760, 72, 390, 315),
        bg: { ...sprite(893, 95, 196, 250), visible: false },
        generalUI: { generalSkinAvatar: {
          ...sprite(817, 40, 330, 304), contentSp: sprite(893, 95, 196, 250),
        } },
        nameBg: sprite(841, 349, 300, 30),
        nameLabel: sprite(853, 350, 276, 24),
        officialTag: sprite(924, 417, 125, 26),
      },
      selfSelectGeneralID: 1095,
      partnerSelectGeneralID: 1245,
      panel: { CurDrawRenderers: cards },
      countDownUI: sprite(500, 824, 600, 14),
    };
    const table = new (class TableGameScene {})();
    table.seatContainer = { seatUIs: [
      { seatAvatar: sprite(145, 232, 75, 76) },
      { seatAvatar: sprite(1352, 232, 75, 76) },
    ] };
    const stage = { numChildren: 2, getChildAt: i => [view, table][i], transform: { a: 1, b: 0, c: 0, d: 1, tx: 0, ty: 0 } };
    view.parent = stage;
    window.__sharedView = view;
    window.Laya = { stage, Point, Render: { canvas } };
  })()`);
  await waitFor(
    () =>
      evaluate(
        "document.querySelector('#yjcm-stargazer-2v2-avatars')?.shadowRoot.querySelector('.mode')?.textContent.includes('还没读到座位')",
      ),
    "共用将框缺座次模式牌",
    15000,
  );
  const sharedFallback = await evaluate(`(() => {
    const shadow = document.querySelector('#yjcm-stargazer-2v2-avatars').shadowRoot;
    const host = document.querySelector('#yjcm-stargazer-2v2-avatars');
    return {
      hostHidden: host.hidden,
      mode: shadow.querySelector('.mode').textContent,
      labels: shadow.querySelectorAll('.label').length,
      top5Hidden: shadow.querySelector('.top5').hidden,
    };
  })()`);
  console.log(JSON.stringify({ sharedFallback }));
  check(
    !sharedFallback.hostHidden &&
      sharedFallback.labels === 0 &&
      sharedFallback.top5Hidden &&
      /2v2 组队共用将框/.test(sharedFallback.mode) &&
      /还没读到座位/.test(sharedFallback.mode),
    "共用将框缺座次时整片消失",
    "1280×720",
    "2v2-shared-fallback",
  );
  await evaluate(`(() => {
    window.__sharedView.tipTxt._innerHTML = "你是<font style='color:#E76D01'>第一个</font>行动，请选择你的武将";
  })()`);
  await waitFor(
    () =>
      evaluate(`(() => {
        const shadow = document.querySelector('#yjcm-stargazer-2v2-avatars')?.shadowRoot;
        return !!shadow && shadow.querySelector('.mode')?.textContent.includes('组队共用将框') &&
          shadow.querySelectorAll('.label').length >= 8;
      })()`),
    "共用将框覆盖层",
    15000,
  );
  const sharedPanel = await evaluate(`(() => {
    const shadow = document.querySelector('#yjcm-stargazer-2v2-avatars').shadowRoot;
    const mode = shadow.querySelector('.mode');
    const labels = [...shadow.querySelectorAll('.label')];
    const card = shadow.querySelector('.top5');
    const rect = card.getBoundingClientRect();
    const identity = [
      { left: 433 * .8, top: 349 * .8, right: 783 * .8, bottom: 379 * .8 },
      { left: 841 * .8, top: 349 * .8, right: 1141 * .8, bottom: 379 * .8 },
    ];
    return {
      mode: mode.textContent,
      labels: labels.length,
      rowsClipped: [...card.querySelectorAll('li, .names, .metrics')].some(node =>
        node.scrollWidth > node.clientWidth + 1 || node.scrollHeight > node.clientHeight + 1),
      width: rect.width,
      height: rect.height,
      left: rect.left,
      right: rect.right,
      top: rect.top,
      identityOverlap: identity.some((box) =>
        !(rect.right <= box.left || box.right <= rect.left || rect.bottom <= box.top || box.bottom <= rect.top),
      ),
      uniqueLabels: new Set(labels.map((node) => node.style.left + "," + node.style.top)).size,
      clipped: labels.some((node) => node.scrollWidth > node.clientWidth + 1 || node.scrollHeight > node.clientHeight + 1),
      innerClipped: labels.some((node) =>
        [...node.querySelectorAll("b, .rate, small")].some(
          (part) => part.scrollWidth > part.clientWidth + 1 || part.scrollHeight > part.clientHeight + 1,
        ),
      ),
      inViewport: labels.every((node) => {
        const box = node.getBoundingClientRect();
        return box.left >= 0 && box.top >= 0 && box.right <= innerWidth + 1 && box.bottom <= innerHeight + 1;
      }),
      top5: !card.hidden && rect.left >= 0 && rect.top >= 0 && rect.right <= innerWidth + 1 && rect.bottom <= innerHeight + 1,
      pointer: getComputedStyle(card).pointerEvents,
      rows: card.querySelectorAll('li').length,
    };
  })()`);
  console.log(JSON.stringify({ sharedPanel }));
  check(
    /2v2 组队共用将框/.test(sharedPanel.mode) &&
      /己方 1 号位/.test(sharedPanel.mode) &&
      /队友 4 号位/.test(sharedPanel.mode) &&
      /先手/.test(sharedPanel.mode),
    "共用将框模式或座次显示错误",
    "1280×720",
    "2v2-shared",
  );
  check(
    sharedPanel.labels === 10 &&
      sharedPanel.uniqueLabels === sharedPanel.labels &&
      sharedPanel.inViewport &&
      !sharedPanel.clipped &&
      !sharedPanel.innerClipped,
    "共用将框标签重复、越界或裁切",
    "1280×720",
    "2v2-shared",
  );
  check(
    sharedPanel.top5 && sharedPanel.rows === 5 && !sharedPanel.rowsClipped && sharedPanel.pointer === "none",
    "共用将框 Top 5 缺失或未穿透",
    "1280×720",
    "2v2-shared",
  );
  check(
    !sharedPanel.identityOverlap &&
      sharedPanel.left > 1089 * 0.8 &&
      sharedPanel.right < 1280 &&
      sharedPanel.top + sharedPanel.height <= 544 * 0.8,
    "共用将框 Top 5 未放在右侧空白或压住玩家名字",
    "1280×720",
    "2v2-shared",
  );
  await waitFor(
    () =>
      evaluate(
        "!!document.querySelector('#yjcm-stargazer-2v2-avatars').shadowRoot.querySelector('.top5 li')",
      ),
    "共用将框 Top 5 行",
    10000,
  );
  const sharedRow = await evaluate(`(() => {
    const card = document.querySelector('#yjcm-stargazer-2v2-avatars').shadowRoot.querySelector('.top5');
    const row = card.querySelector('li');
    return row ? row.getBoundingClientRect().toJSON() : null;
  })()`);
  await send("Input.dispatchMouseEvent", {
    type: "mouseMoved",
    x: sharedRow.left + sharedRow.width / 2,
    y: sharedRow.top + sharedRow.height / 2,
    button: "none",
  });
  await waitFor(
    () =>
      evaluate(`(() => {
        const shadow = document.querySelector('#yjcm-stargazer-2v2-avatars').shadowRoot;
        return !shadow.querySelector('.highlight').hidden && !shadow.querySelector('.highlight.second').hidden;
      })()`),
    "共用将框 Top 5 双高亮",
    5000,
  );
  const sharedHighlights = await evaluate(`(() => {
    const shadow = document.querySelector('#yjcm-stargazer-2v2-avatars').shadowRoot;
    const first = shadow.querySelector('.highlight:not(.second)');
    const second = shadow.querySelector('.highlight.second');
    return { first: first.style.left, second: second.style.left };
  })()`);
  check(
    sharedHighlights.first !== sharedHighlights.second,
    "共用将框 Top 5 没有高亮两张不同卡",
    "1280×720",
    "2v2-shared",
  );
  const sharedCardCenter = await evaluate(`(() => {
    const rect = document.querySelector('#yjcm-stargazer-2v2-avatars').shadowRoot.querySelector('.top5').getBoundingClientRect();
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
  })()`);
  await evaluate(`(() => {
    const button = document.createElement('button');
    button.id = 'shared-top5-probe';
    button.style.cssText = ${JSON.stringify(`position:fixed;left:${sharedCardCenter.x}px;top:${sharedCardCenter.y}px;width:24px;height:24px;z-index:5;transform:translate(-50%,-50%)`)};
    window.__sharedClicks = 0;
    button.onclick = () => window.__sharedClicks++;
    document.body.append(button);
  })()`);
  for (const [type, buttons] of [
    ["mousePressed", 1],
    ["mouseReleased", 0],
  ])
    await send("Input.dispatchMouseEvent", {
      type,
      x: sharedCardCenter.x,
      y: sharedCardCenter.y,
      button: "left",
      buttons,
      clickCount: 1,
    });
  check(
    (await evaluate("window.__sharedClicks")) === 1,
    "共用将框 Top 5 挡住了点击",
    "1280×720",
    "2v2-shared",
  );
  await evaluate(`(() => {
    const view = window.__sharedView;
    view.partnerSeatUI.GeneralID = view.partnerSelectGeneralID = 509;
    view.partnerSeatUI.generalUI.generalSkinAvatar.width = 530;
    view.partnerSeatUI.effect = {
      width: 300, height: 220, visible: true,
      localToGlobal(point) { return { x: 500 + point.x, y: 60 + point.y }; },
      getBounds() { return { x: 500, y: 60, width: 300, height: 220 }; },
    };
  })()`);
  await delay(1200);
  const stableTop5 = await evaluate(`(() => {
    const card = document.querySelector('#yjcm-stargazer-2v2-avatars').shadowRoot.querySelector('.top5');
    const rect = card.getBoundingClientRect();
    return { hidden: card.hidden, width: rect.width, left: rect.left, top: rect.top, rows: card.querySelectorAll('li').length };
  })()`);
  console.log(JSON.stringify({ stableTop5 }));
  check(
    !stableTop5.hidden &&
      stableTop5.rows === 5 &&
      Math.abs(stableTop5.width - sharedPanel.width) < 1 &&
      Math.abs(stableTop5.left - sharedPanel.left) < 1 &&
      Math.abs(stableTop5.top - sharedPanel.top) < 1,
    "外扩特效变化时 Top 5 没有保持居中稳定",
    "1280×720",
    "2v2-shared-stable",
  );
  await evaluate('document.getElementById("shared-top5-probe")?.remove()');
  // Replay the sampled ten-card row with both large seats unmeasurable.
  // Only the shared cards' graphics bounds are available during this frame.
  await evaluate(`(() => {
    const view = window.__sharedView;
    window.__restoreShared = { selfSeatUI: view.selfSeatUI, partnerSeatUI: view.partnerSeatUI, panel: view.panel };
    view.selfSeatUI = { confirmBtn: view.selfSeatUI.confirmBtn };
    view.partnerSeatUI = { visible: false };
    view.panel = { CurDrawRenderers: view.panel.CurDrawRenderers.map(({GeneralID}, i) => ({
      GeneralID, width: 0, height: 0,
      getSelfBounds: () => ({ x: 0, y: 0, width: 106, height: 106 }),
      localToGlobal: p => ({ x: 135 + i * 141 + p.x, y: 607 + p.y }),
    })) };
    const canvas = document.querySelector('#layaCanvas');
    canvas.width = 1630;
    canvas.height = 1032;
    window.dispatchEvent(new Event("resize"));
  })()`);
  const readSharedRank = `(() => {
    const root = document.querySelector('#yjcm-stargazer-2v2-avatars').shadowRoot;
    const card = root.querySelector('.top5');
    const r = card.getBoundingClientRect();
    return { visible: !card.hidden && r.width > 0, count: card.querySelectorAll('li').length,
      labels: root.querySelectorAll('.label').length, mid: r.left + r.width / 2,
      top: r.top, bottom: r.bottom, width: r.width, strip: card.classList.contains('strip'),
      badgeBottom: root.querySelector('.mode').getBoundingClientRect().bottom,
      clipped: [card, ...card.querySelectorAll('li,.names,.metrics')].some(n =>
        n.scrollWidth > n.clientWidth + 1 || n.scrollHeight > n.clientHeight + 1) };
  })()`;
  const rowOnly = await waitFor(async () => {
    const rank = await evaluate(readSharedRank);
    return rank.visible && rank.count === 5 && rank.labels === 10 &&
      rank.mid > 960 && rank.top > 100 && rank;
  }, "共用框仅底排十卡有尺寸时榜单仍显示");
  console.log(JSON.stringify({ rowOnly }));
  assert.ok(!rowOnly.clipped && rowOnly.bottom < 607 * 720 / 1032);
  await evaluate(`(() => {
    const view = window.__sharedView;
    view.brotherDesc = { width: 945, height: 495,
      localToGlobal: p => ({x: 685 + p.x, y: 105 + p.y}) };
    window.dispatchEvent(new Event('resize'));
  })()`);
  await delay(650);
  const sharedSide = await evaluate(readSharedRank);
  console.log(JSON.stringify({ sharedSide }));
  assert.ok(sharedSide.visible && !sharedSide.strip && sharedSide.count === 5 &&
    !sharedSide.clipped && Math.abs(sharedSide.mid - rowOnly.mid) < 0.1 &&
    sharedSide.top === rowOnly.top, "宽提示容器不能把右侧榜单顶到顶部");
  await evaluate(`(() => {
    Object.assign(window.__sharedView, window.__restoreShared);
    delete window.__sharedView.brotherDesc;
    delete window.__restoreShared;
    const canvas = document.querySelector('#layaCanvas');
    canvas.width = 1600;
    canvas.height = 900;
  })()`);
  await send("Emulation.setDeviceMetricsOverride", {
    width: 1600, height: 900, deviceScaleFactor: 1, mobile: false,
  });
  await waitFor(() => evaluate(`(() => {
    const card = document.querySelector('#yjcm-stargazer-2v2-avatars').shadowRoot.querySelector('.top5');
    const r = card.getBoundingClientRect();
    return !card.hidden && r.left > 1090 && r.right <= 1600 &&
      card.querySelectorAll('li').length === 5;
  })()`), "1600×900 无显式座框尺寸的共用框右侧榜单");
  const fullSize = await evaluate(`(() => {
    const card = document.querySelector('#yjcm-stargazer-2v2-avatars').shadowRoot.querySelector('.top5');
    const r = card.getBoundingClientRect();
    return { left: r.left, top: r.top, width: r.width, bottom: r.bottom,
      clipped: [...card.querySelectorAll('li, .names, .metrics')].some(el =>
        el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1) };
  })()`);
  console.log(JSON.stringify({ fullSize }));
  check(!fullSize.clipped && fullSize.left > 1089 && fullSize.left + fullSize.width < 1600 &&
      fullSize.top >= 60 && fullSize.bottom < 544,
    "共用框原比例裁切或遮挡", "1600×900", "2v2-shared");
  await send("Emulation.setDeviceMetricsOverride", {
    width: 1280, height: 720, deviceScaleFactor: 1, mobile: false,
  });
  await evaluate(`(() => {
    window.__sharedView.selfSeatUI.isConfirm = true;
    window.__sharedView.selfSelectGeneralID = 1095;
  })()`);
  await waitFor(
    () =>
      evaluate(
        "document.querySelector('#yjcm-stargazer-2v2-avatars').shadowRoot.querySelectorAll('.label').length === 9",
      ),
    "共用将框己方锁定收窄",
    15000,
  );
  await evaluate(`(() => {
    window.__sharedView.partnerSeatUI.isConfirm = true;
    window.__sharedView.partnerSelectGeneralID = 1245;
  })()`);
  await waitFor(
    () =>
      evaluate(
        "document.querySelector('#yjcm-stargazer-2v2-avatars').shadowRoot.querySelectorAll('.label').length === 1",
      ),
    "共用将框双方锁定",
    15000,
  );
  const sharedLocked = await evaluate(`(() => {
    const shadow = document.querySelector('#yjcm-stargazer-2v2-avatars').shadowRoot;
    const card = shadow.querySelector('.top5');
    const r = card.getBoundingClientRect();
    return { text: shadow.querySelector('.label')?.textContent || '', mode: shadow.querySelector('.mode')?.textContent || '',
      hidden: card.hidden, rows: card.querySelectorAll('li').length, left: r.left, top: r.top, width: r.width };
  })()`);
  console.log(JSON.stringify({ sharedLocked }));
  check(
    sharedLocked.text.includes("钟毓") && sharedLocked.text.includes("柏灵筠") &&
      !sharedLocked.hidden && sharedLocked.rows === 1 &&
      ["left", "top", "width"].every(key => sharedLocked[key] === sharedPanel[key]),
    "共用将框双锁实际组合未显示",
    "1280×720",
    "2v2-shared",
  );
  // 4/1 先手，最右威刘备同时有「推荐」和「队友选择」，搭档为四字名。
  await evaluate(`(() => {
    const old = window.__sharedView;
    const sprite = (x, y, width, height) => ({
      width, height, visible: true, localToGlobal: p => ({x:x+p.x, y:y+p.y}),
    });
    const ids = [1691,1209,509,561,1602,1850,1501,1095,2238,2224];
    const cards = ids.map((GeneralID, i) => ({
      GeneralID, ...sprite(120 + i*141, 542, 105, 105),
    }));
    cards[9].clientRecommendTag = sprite(1387, 506, 112, 25);
    cards[9].CanSelect = false;
    cards[9].brotherTag = sprite(1389, 621, 105, 62);
    const view = {
      ...old, tipTxt: {visible: true, _innerHTML:"你是第四个行动，请选择你的武将"},
      orderTip:sprite(70,60,184,154),
      selfSeatUI: {GeneralID:509}, partnerSeatUI:{GeneralID:2224},
      selfSelectGeneralID:509, partnerSelectGeneralID:2224,
      panel: {CurDrawRenderers:cards},
    };
    const stage = window.Laya.stage, table = stage.getChildAt(1);
    stage.getChildAt = i => [view,table][i];
    window.__sharedView = view;
    window.dispatchEvent(new Event('resize'));
  })()`);
  const rightLabel = await waitFor(async () => evaluate(`(() => {
    const root = document.querySelector('#yjcm-stargazer-2v2-avatars').shadowRoot;
    const labels = [...root.querySelectorAll('.label')].sort((a,b)=>a.offsetLeft-b.offsetLeft);
    if (!root.querySelector('.mode').textContent.includes("己方 4 号位") || labels.length !== 10) return false;
    const last = labels.at(-1), box = last.getBoundingClientRect();
    const mode = root.querySelector(".mode").getBoundingClientRect();
    const rank = root.querySelector(".top5").getBoundingClientRect();
    return { text:last.textContent, top:box.top, bottom:box.bottom, width:box.width,
      modeX:mode.left+mode.width/2,modeTop:mode.top,rankX:rank.left,rankBottom:rank.bottom,
      clipped:[last,...last.children].some(n=>n.scrollWidth>n.clientWidth+1 || n.scrollHeight>n.clientHeight+1),
      clear:labels.every(n=>Math.abs(n.getBoundingClientRect().top - box.top) < .1),
      rows:root.querySelector('.top5:not([hidden])')?.querySelectorAll('li').length };
  })()`), "共用框 4 号位末卡搭档标签");
  console.log(JSON.stringify({ rightLabel }));
  assert.ok(rightLabel.text === "威张星彩65.5%" && rightLabel.clear && rightLabel.rows === 5 &&
    rightLabel.top >= 683*.8+1 && rightLabel.bottom < 824*.8 && !rightLabel.clipped &&
    Math.abs(rightLabel.modeX-162*.8)<1 && rightLabel.modeTop > 214*.8 &&
    rightLabel.rankX > 1100*.8 && rightLabel.rankBottom < 506*.8,
    "末卡推荐压住头像、队友选择角标或被截断");
  // 1600×900 游戏区域在 1630×1032 画布内，页面上沿被裁去 30 像素。
  await send("Emulation.setDeviceMetricsOverride", {
    width: 1630, height: 945, deviceScaleFactor: 1, mobile: false,
  });
  await evaluate(`(() => {
    const canvas = document.querySelector("#layaCanvas");
    canvas.width = 1630; canvas.height = 1032;
    canvas.style.height = "1032px"; canvas.style.top = "-30px";
    Object.assign(window.Laya.stage.transform, {tx:15, ty:66});
    const view = window.__sharedView;
    delete view.orderTip;
    view.panel.CurDrawRenderers[9].brotherTag.height = 26;
    window.Laya.stage.getChildAt(1).seatContainer.seatUIs = [];
    window.dispatchEvent(new Event("resize"));
  })()`);
  const letterbox = await waitFor(async () => evaluate(`(() => {
    const root = document.querySelector('#yjcm-stargazer-2v2-avatars').shadowRoot;
    const mode = root.querySelector('.mode').getBoundingClientRect();
    const rank = root.querySelector('.top5').getBoundingClientRect();
    const labels = [...root.querySelectorAll('.label')].sort((a,b)=>a.offsetLeft-b.offsetLeft);
    return labels.length===10 && mode.top>250 && {modeX:mode.left+mode.width/2,modeTop:mode.top,
      rankX:rank.left,rankY:rank.top,rankRight:rank.right,rankBottom:rank.bottom,
      allBelow:labels.every(n=>n.offsetTop===685), last:labels.at(-1).textContent};
  })()`), "带留边的共用框桌面布局");
  console.log(JSON.stringify({letterbox}));
  assert.ok(letterbox.last==="威张星彩65.5%" && letterbox.allBelow &&
    Math.abs(letterbox.modeX-177)<1 && letterbox.modeTop === 258 &&
    letterbox.rankX > 1115 && letterbox.rankRight < 1615 &&
    letterbox.rankY > 95 && letterbox.rankBottom < 513);
  await redCircle(true);
  await evaluate(`(() => {
    const view=window.__sharedView;
    view.tipTxt._innerHTML="你是第一个行动，请选择你的武将";
    view.selfSeatUI={}; view.partnerSeatUI={};
    delete view.selfSelectGeneralID; delete view.partnerSelectGeneralID;
    const ids=[509,1640,1912,1663,1248,1850,44,80,332,1741];
    view.panel.CurDrawRenderers.forEach((card,i)=>{
      card.GeneralID=ids[i]; card.CanSelect=true; delete card.brotherTag;
    });
    view.brotherDesc={width:1050,height:720,localToGlobal:p=>({x:550+p.x,y:p.y})};
    window.dispatchEvent(new Event('resize'));
  })()`);
  await redCircle(true, true);
  await evaluate("delete window.Laya");
  await evaluate('document.getElementById("layaCanvas")?.remove()');
  await delay(600);
  const sharedCleared = await evaluate(`(() => {
    const host = document.querySelector('#yjcm-stargazer-2v2-avatars');
    return !host || (host.hidden && getComputedStyle(host).display === "none");
  })()`);
  check(sharedCleared, "离开共用将框后覆盖层未清理", "1280×720", "2v2-shared");
  // 外壳页：用于验证外层挂载与 top layer。

  await evaluate(`(() => {
    const frame = document.createElement('iframe');
    frame.id = 'embedded-game';
    frame.src = ${JSON.stringify(gameFrameURL)};
    frame.style.cssText = 'position:fixed;top:60px;left:30px;width:600px;height:380px';
    document.body.append(frame);
  })()`);
  await waitFor(
    () =>
      evaluate(`(() => {
    const game = document.querySelector('#embedded-game').contentWindow;
    return game.location.href === ${JSON.stringify(gameFrameURL)} && game.document.readyState === 'complete' &&
      game.document.documentElement.hasAttribute('data-yjcm-stargazer-active') &&
      !!document.querySelector('#yjcm-stargazer-root');
  })()`),
    "只向外层注入时也能启动游戏框服务",
  );
  await evaluate(`(() => {
    const game = document.querySelector('#embedded-game').contentWindow;
    game.document.body.innerHTML = '<main data-2v2-selection data-mode-id="8" data-phase="selecting" data-team-order="first" data-self-seat="1" data-teammate-seat="4" style="height:40px"></main>';
    const host = document.querySelector('#yjcm-stargazer-root');
    const ui = host.shadowRoot;
    ui.querySelector('.launch').click();
    ui.querySelector('[data-act=open-2v2]').click();
  })()`);
  await waitFor(() => evaluate(`document.querySelector('#yjcm-stargazer-2v2-root')?.shadowRoot
    .querySelector('.selection').textContent.includes('己方 1 号位')`), "仅外层注入也能读取内层选将");
  await evaluate(`(() => {
    const game = document.querySelector('#embedded-game').contentWindow;
    document.querySelector('#yjcm-stargazer-2v2-root').shadowRoot.querySelector('[data-act=close]').click();
    const ui = document.querySelector('#yjcm-stargazer-root').shadowRoot;
    if (!ui.querySelector('.panel').hidden) ui.querySelector('[data-act=close]').click();
    game.eval(${JSON.stringify(bundle)});
    const blocker = document.createElement('div');
    blocker.id = 'late-overlay';
    blocker.style.cssText = 'position:fixed;inset:0;z-index:2147483647;background:#0002';
    document.body.append(blocker);
  })()`);
  await waitFor(
    () =>
      evaluate(`!!document.querySelector('#yjcm-stargazer-root:popover-open')`),
    "外层观星按钮进入网页顶层",
  );
  assert.ok(
    await evaluate(`(() => {
    const frame = document.querySelector('#embedded-game');
    const host = document.querySelector('#yjcm-stargazer-root');
    return document.querySelectorAll('#yjcm-stargazer-root').length === 1 &&
      !frame.contentDocument.getElementById(host.id) &&
      host.getBoundingClientRect().left > frame.getBoundingClientRect().right;
  })()`),
    "按钮位于游戏框外且只挂载一次",
  );
  const launcherCenter = `(() => {
    const launcher = document.querySelector('#yjcm-stargazer-root').shadowRoot.querySelector('.launch');
    const { x, y, width, height } = launcher.getBoundingClientRect();
    return { x: x + width / 2, y: y + height / 2 };
  })()`;
  const start = await evaluate(launcherCenter);
  const end = { x: 940, y: 320 };
  for (const [type, point, buttons] of [
    ["mousePressed", start, 1],
    ["mouseMoved", end, 1],
    ["mouseReleased", end, 0],
  ])
    await send("Input.dispatchMouseEvent", {
      type,
      ...point,
      button: "left",
      buttons,
      clickCount: 1,
    });
  const moved = await evaluate(launcherCenter);
  assert.ok(
    Math.abs(moved.x - end.x) < 1 && Math.abs(moved.y - end.y) < 1,
    "按钮可拖过外层面板",
  );
  assert.ok(
    await clickShadow("#yjcm-stargazer-root", ".launch"),
    "后出现的满层网页面板盖不住观星按钮",
  );
  assert.ok(
    await clickShadow("#yjcm-stargazer-root", '[data-act="open-2v2"]'),
    "主面板可在模拟小抄上方点击",
  );
  assert.ok(
    await evaluate(`(() => {
    const host = document.querySelector('#yjcm-stargazer-2v2-root:popover-open');
    return host?.shadowRoot.querySelector('.selection').textContent.includes('己方 1 号位');
  })()`),
    "外层手动窗显示内层 2v2 座次",
  );
  assert.ok(
    await clickShadow("#yjcm-stargazer-2v2-root", '[data-act="close"]'),
    "手动窗可在模拟小抄上方点击关闭",
  );
  // The frame owns the write transaction. Check persistence separately before
  // discarding its document, then verify the new shell reads the saved value.
  await waitFor(() => evaluate(`new Promise((resolve,reject) => {
    const open = indexedDB.open("yjcm-stargazer-v1");
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const read = db.transaction("state").objectStore("state").get("launcher-position");
      read.onerror = () => reject(read.error);
      read.onsuccess = () => {
        const rect = document.querySelector("#yjcm-stargazer-root").shadowRoot.querySelector(".launch").getBoundingClientRect();
        resolve(Math.abs(read.result?.x-rect.left)<1 && Math.abs(read.result?.y-rect.top)<1);
      };
      db.close();
    };
  })`), "拖动位置已写入数据库");
  await evaluate(`(() => {
    window.oldShellRoot = document.querySelector('#yjcm-stargazer-root');
    document.querySelector('#embedded-game').remove();
    document.querySelector('#late-overlay').remove();
  })()`);
  await waitFor(
    () =>
      evaluate(`(() => {
    const host = document.querySelector('#yjcm-stargazer-root:popover-open');
    return host && !window.oldShellRoot.isConnected && !document.querySelector('#yjcm-stargazer-2v2-root');
  })()`),
    "移除游戏框后回收外层旧控件并恢复单个入口",
  );
  await waitFor(async () => {
    const restored = await evaluate(launcherCenter);
    return Math.abs(restored.x - end.x) < 1 && Math.abs(restored.y - end.y) < 1;
  }, "外层按钮恢复已保存的拖动位置");
  // 缩小窗口后按钮应被夹回视口内，并且还能继续拖回来。
  await send("Emulation.setDeviceMetricsOverride", {
    width: 640,
    height: 480,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await delay(150);
  const shrunk = await evaluate(`(() => {
    const launcher = document.querySelector('#yjcm-stargazer-root').shadowRoot.querySelector('.launch');
    const rect = launcher.getBoundingClientRect();
    return {
      rect: rect.toJSON(),
      inside: rect.left >= 0 && rect.top >= 0 && rect.right <= innerWidth + 1 && rect.bottom <= innerHeight + 1,
      center: { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 },
    };
  })()`);
  console.log(JSON.stringify({ shrinkLauncher: shrunk }));
  check(
    shrunk.inside,
    "缩小窗口后按钮被挤出视口",
    "640×480",
    "shell",
  );
  const pullBack = { x: 150, y: 140 };
  for (const [type, point, buttons] of [
    ["mousePressed", shrunk.center, 1],
    ["mouseMoved", pullBack, 1],
    ["mouseReleased", pullBack, 0],
  ])
    await send("Input.dispatchMouseEvent", {
      type,
      ...point,
      button: "left",
      buttons,
      clickCount: 1,
    });
  const pulled = await evaluate(launcherCenter);
  check(
    Math.abs(pulled.x - pullBack.x) < 1 && Math.abs(pulled.y - pullBack.y) < 1,
    "缩小窗口后按钮无法拖回",
    "640×480",
    "shell",
  );
  await send("Emulation.setDeviceMetricsOverride", {
    width: 1440,
    height: 720,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await delay(150);
  const grew = await evaluate(launcherCenter);
  check(
    Math.abs(grew.x - pullBack.x) < 1 && Math.abs(grew.y - pullBack.y) < 1,
    "恢复窗口后按钮位置被异常重置",
    "1440×720",
    "shell",
  );
  console.log(
    JSON.stringify({
      shrinkDrag: {
        inside: shrunk.inside,
        pulled: { x: pulled.x, y: pulled.y },
        grew: { x: grew.x, y: grew.y },
      },
    }),
  );
  console.log(
    JSON.stringify({
      shellFrame: "one outer launcher",
      topLayer: "wins over later page overlay",
      gameData: "read in iframe",
    }),
  );
  await send("Emulation.clearDeviceMetricsOverride");
  await send("Page.bringToFront");
  async function enterFullscreen(target) {
    await evaluate(`(() => {
      const trigger = document.body.appendChild(document.createElement('button'));
      trigger.style.cssText = 'position:fixed;inset:0;width:30px;height:30px;z-index:2147483647';
      trigger.onclick = () => {
        trigger.remove();
        window.goFull = document.querySelector('${target}').requestFullscreen();
      };
    })()`);
    for (const type of ["mousePressed", "mouseReleased"])
      await send("Input.dispatchMouseEvent", { type, x: 12, y: 12, button: "left", clickCount: 1 });
    assert.ok(await evaluate("window.goFull?.then(() => !!document.fullscreenElement)"));
  }
  await evaluate(`(() => {
    const game = document.createElement("iframe");
    game.src = ${JSON.stringify(gameFrameURL)};
    game.style.border = "0";
    document.body.append(game);
  })()`);
  await waitFor(() => evaluate("document.querySelector('iframe[src]').contentDocument.documentElement.hasAttribute('data-yjcm-stargazer-active')"), "second game frame");
  await enterFullscreen("iframe[src]");
  await waitFor(() => evaluate("!document.querySelector('#yjcm-stargazer-root') && !!document.fullscreenElement?.contentDocument.querySelector('#yjcm-stargazer-root:popover-open')"), "fullscreen iframe launcher");
  const point = await evaluate(`(() => {
    const frame = document.fullscreenElement;
    const pos = frame.getBoundingClientRect();
    const button = frame.contentDocument.querySelector('#yjcm-stargazer-root').shadowRoot.querySelector('.launch').getBoundingClientRect();
    return { x: pos.left + button.left + button.width/2, y: pos.top + button.top + button.height/2 };
  })()`);
  for (const type of ["mousePressed", "mouseReleased"])
    await send("Input.dispatchMouseEvent", { type, ...point, button: "left", clickCount: 1 });
  assert.ok(await evaluate("document.fullscreenElement.contentDocument.querySelector('#yjcm-stargazer-root').shadowRoot.querySelector('.panel').offsetWidth"));
  await evaluate("document.exitFullscreen()");
  await waitFor(() => evaluate("!document.querySelector('iframe[src]').contentDocument.getElementById('yjcm-stargazer-root') && !!document.querySelector('body > #yjcm-stargazer-root:popover-open')"), "restore shell");
  assert.ok(await clickShadow("#yjcm-stargazer-root", ".launch"));
  console.log("同源游戏内页全屏期间和退出后可点击唯一入口");
  await send("Page.navigate", { url: channelURL });
  await waitFor(() => evaluate("document.readyState === 'complete' && location.href === " +
    JSON.stringify(channelURL)), "isolated 4399 game page");
  const { executionContextId } = await send("Page.createIsolatedWorld", {
    frameId: (await send("Page.getFrameTree")).frameTree.frame.id,
    worldName: "userscript-test",
  });
  await evaluate(`Uint8Array.fromBase64 = undefined;
    window.atob = () => { throw new TypeError("Illegal invocation"); };
    const wrapped = new Proxy(window,{get(t,k) {
      if (k === "location" || k === "addEventListener") throw new TypeError("Illegal invocation");
      return t[k];
    }});`, executionContextId);
  await evaluate("(function(window){" + bundle + "\n})(wrapped)", executionContextId);
  await evaluate("(" + pageDriver.toString() + ")()");
  await evaluate("ui.click('.launch')");
  await waitFor(() => evaluate("ui.status().includes('立即检测')"), "isolated UI ready");
  assert.ok(await evaluate("document.getElementById('yjcm-stargazer-root').shadowRoot.querySelector('.panel').offsetWidth"));
  console.log("4399 渠道路径，独立脚本环境，无原生 Base64，受限窗口代理：主面板正常");
  await evaluate("ui.click('[data-act=close]')");
  await evaluate("document.body.append(document.createElement('canvas'))");
  await enterFullscreen("canvas");
  await waitFor(() => evaluate("document.fullscreenElement?.contains(document.getElementById('yjcm-stargazer-root'))"), "launcher in fullscreen subtree");
  await evaluate("window.gameClicks=0; document.fullscreenElement.onclick=()=>gameClicks++");
  assert.ok(await clickShadow("#yjcm-stargazer-root", ".launch"));
  assert.equal(await evaluate("gameClicks"), 0);
  assert.ok(await evaluate("document.getElementById('yjcm-stargazer-root').shadowRoot.querySelector('.panel').offsetWidth"));
  await evaluate("ui.click('[data-act=close]'); document.exitFullscreen()");
  await waitFor(() => evaluate("!document.fullscreenElement && !!document.querySelector('body > #yjcm-stargazer-root:popover-open')"), "leave fullscreen");
  console.log("画布全屏后入口可点击、面板可打开，退出全屏后入口保留");
  await evaluate("document.getElementById('yjcm-stargazer-root').hidePopover()");
  await waitFor(() => evaluate(`!document.getElementById('yjcm-stargazer-root').hasAttribute('popover')`),
    "页面意外关闭顶层后入口恢复");
  assert.ok(await clickShadow("#yjcm-stargazer-root", ".launch"));
  assert.ok(await evaluate("document.getElementById('yjcm-stargazer-root').shadowRoot.querySelector('.panel').offsetWidth"));
  console.log("原生浮层关闭后仍有可点击入口");
  // Restricted browser profile. Exercise the installed bundle, not the services in isolation.
  await send("Page.reload", { ignoreCache: true });
  await waitFor(() => evaluate("document.readyState === 'complete' && !window.ui"), "fresh game page");
  await evaluate(`(() => {
    window.faults = [];
    addEventListener('error', e => faults.push(e.message));
    addEventListener('unhandledrejection', e => faults.push(String(e.reason)));
    function deny() { throw new DOMException('Denied by fixture', 'SecurityError'); }
    for (const key of ['indexedDB','localStorage','BroadcastChannel','MutationObserver','unsafeWindow','matchMedia','DecompressionStream','WebAssembly'])
      Object.defineProperty(window, key, {get: deny});
    Object.defineProperty(navigator, 'locks', {get: deny});
    Object.defineProperty(crypto, 'subtle', {get: deny});
    const matches = Element.prototype.matches;
    Element.prototype.matches = function(selector) {
      if (selector === ':popover-open') deny();
      return matches.call(this, selector);
    };
  })()`);
  await evaluate(bundle);
  await evaluate("(" + pageDriver.toString() + ")()");
  await evaluate("ui.click('.launch')");
  await waitFor(() => evaluate("ui.status().includes('存储受限')"), "storage warning");
  assert.equal(await evaluate(`(() => {
    const host = document.getElementById('yjcm-stargazer-root');
    const ui = host.shadowRoot;
    return !host.hasAttribute('popover') && ui.querySelector('.panel').offsetWidth > 0 &&
      !!ui.querySelector('.update-manual a');
  })()`), true);
  await evaluate("ui.click('[data-act=scan]')");
  await waitFor(() => evaluate("ui.status().includes('检测完成')"), "temporary scan");
  await evaluate("ui.navigate('draws')");
  await waitFor(() => evaluate(`document.querySelector('#yjcm-stargazer-root').shadowRoot
    .querySelector('.content').textContent.includes('读取抽卡记录失败')`), "blocked ledger");
  await evaluate("ui.navigate('ongoing'); window.Worker = class {constructor(){throw new DOMException('Worker blocked','SecurityError')}}; ui.click('[data-act=scan]')");
  await waitFor(() => evaluate("ui.status().includes('后台处理失败')"), "blocked Worker");
  await evaluate("ui.click('[data-act=close]'); ui.click('.launch')");
  assert.deepEqual(await evaluate("window.faults"), []);
  console.log("受限环境：入口、临时检测、手动更新提示、抽卡存储报错与 Worker 拒绝降级通过");
  assert.equal(failures.length, 0, failures.join("\n"));
}
try {
  await runBrowserChecks();
} catch (error) {
  if (stderr && browser.exitCode != null) console.error(stderr);
  throw error;
} finally {
  socket?.close();
  browser.kill();
}
