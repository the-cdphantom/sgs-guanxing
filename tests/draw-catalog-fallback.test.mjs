import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { gzipSync } from "node:zlib";
import { build } from "esbuild";
import { IDBFactory } from "fake-indexeddb";
import { zipSync, strToU8 } from "fflate";
import { JSDOM } from "jsdom";
import { Store, pack } from "../src/storage.mjs";
import { installWorker } from "./worker-harness.mjs";

const origin = "https://web.sanguosha.com";
const [primary, backup, alternate] = ["channel", "10/pc", "x/pc"].map(
  path => origin + "/" + path + "/res/config/Config.sgs",
);
function tables(name, day = "01") {
  return {
    "GameGeneralConfig.sgs": { GeneralConf: [{ GeneralID: 1 }] },
    "Skills.sgs": { SpellDesc: [{ SpellId: 1 }] },
    "GameItemConfig.sgs": { ItemConf: [{ ItemID: 1, ItemName: name, ItemType: 5 }] },
    "TaskConfig.sgs": { TaskActivityTimeConf: [{
      ActivityTaskTimeType: 4, Param: 2, ConfID: 11,
      StartTimeStr: "2026-12-" + day + " 00:00:00", EndTimeStr: "2026-12-31 23:59:59",
    }] },
    "SkinDrawActivityConfig.sgs": { SkinDrawActivityConf: [{
      SkinDrawActivityID: 11, ConfID: 12, SkinName: name, SkinItemID: 1, BigPrizeItemID: 1,
    }] },
  };
}
const zip = data => zipSync(Object.fromEntries(
  Object.entries(data).map(([k,v]) => [k, strToU8(JSON.stringify(v))]),
));

// Use the production controller and the same compressed worker as the installer.
const worker = gzipSync(await readFile(new URL("../dist/compute.worker.js", import.meta.url))).toString("base64");
const { outputFiles } = await build({
  entryPoints: ["src/app/controller.mjs"], bundle: true, write: false,
  format: "iife", globalName: "controller",
  alias: { "stargazer-worker": "data:text/javascript,export default " + JSON.stringify(worker) },
});

async function setup(t, manual = "") {
  const { window: win } = new JSDOM("", {
    url: origin + "/10/pc/index.php", runScripts: "outside-only",
  });
  Object.assign(win, { TextDecoder, TextEncoder, Response, AbortController, Uint8Array });
  const workers = installWorker(win);
  const store = new Store(new IDBFactory());
  await store.set("settings", { url: manual });
  const calls = [], replies = new Map();
  win.configCustomUrl = primary;
  win.fetch = async address => {
    const url = new URL(address);
    const key = url.origin + url.pathname;
    calls.push(key);
    if (!replies.has(key)) throw new TypeError("Failed to fetch");
    return new Response(replies.get(key));
  };
  const app = win.eval(outputFiles[0].text + "\ncontroller").createApp({ win, store });
  t.after(() => { app.destroy(); workers.dispose(); win.close(); });
  await app.ready;
  return { app, store, calls, replies, win };
}

test("抽卡目录复用保底快照，强制刷新从主源开始，保底成功不改活动基线", async t => {
  const { app, store, calls, replies } = await setup(t);
  const hint = { primary, key: backup };
  await store.set("lastConfig", hint);
  for (const [key, name] of [[primary, "过期主源"], [backup, "保底缓存"]])
    await store.set("source:" + key, { snapshot: pack({ tables: tables(name) }), revision: 7 });
  const cached = await app.loadDrawCatalog();
  assert.equal(cached.items[1][0], "保底缓存");
  assert.equal(cached.pools["skin:11:12"][0].start, Date.parse("2026-12-01T00:00:00+08:00"));
  assert.deepEqual(calls, []);

  replies.set(backup, zip(tables("最新保底", "05")));
  const fresh = await app.loadDrawCatalog({ fresh: true });
  assert.deepEqual(calls, [primary, backup]);
  assert.equal(fresh.items[1][0], "最新保底");
  const pool = fresh.pools["skin:11:12"][0];
  assert.equal(pool.start, Date.parse("2026-12-05T00:00:00+08:00"));
  assert.deepEqual(pool.keyRules.prizes, [1]);
  calls.length = 0;
  replies.set(primary, zip(tables("主源恢复")));
  assert.equal((await app.loadDrawCatalog({ fresh: true })).items[1][0], "主源恢复");
  assert.deepEqual(calls, [primary]);
  assert.deepEqual(await store.get("lastConfig"), hint);
  for (const key of [primary, backup]) assert.equal((await store.read(key)).revision, 7);
});

test("损坏缓存、网页响应、坏 ZIP 和无道具名的目录顺序切源，Worker 故障不换源", async t => {
  const { app, store, calls, replies, win } = await setup(t);
  await store.set("source:" + primary, { snapshot: new Uint8Array([1, 2]) });
  replies.set(primary, "<html>error</html>");
  replies.set(alternate, zip(tables("第二保底")));
  for (const invalid of ["PKbroken", zip(tables(""))]) {
    calls.length = 0;
    replies.set(backup, invalid);
    assert.equal((await app.loadDrawCatalog()).items[1][0], "第二保底");
    assert.deepEqual(calls, [primary, backup, alternate]);
  }
  calls.length = 0;
  replies.set(primary, zip(tables("有效主源")));
  win.Worker = class { constructor() { throw new Error("Worker blocked"); } };
  await assert.rejects(app.loadDrawCatalog({ fresh: true }), /后台处理失败/);
  assert.deepEqual(calls, [primary]);
});

test("抽卡目录手填地址不借用其他来源快照，失败不换源", async t => {
  const { app, store, calls, replies } = await setup(t, primary);
  await store.set("lastConfig", { primary, key: backup });
  await store.set("source:" + backup, { snapshot: pack({ tables: tables("备用") }) });
  replies.set(backup, zip(tables("备用")));
  await assert.rejects(app.loadDrawCatalog(), /抽卡目录未能读取/);
  assert.deepEqual(calls, [primary]);
});
