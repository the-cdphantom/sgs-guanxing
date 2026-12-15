import assert from "node:assert/strict";
import { generateKeyPairSync, sign, webcrypto } from "node:crypto";
import test from "node:test";
import { compareVersions, validateConfig, verifyRelease } from "../src/updates/release.mjs";
import { createUpdates } from "../src/updates/service.mjs";
import { fetchRelease } from "../src/updates/transport.mjs";

const keys = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
const publicKeys = { fixture: keys.publicKey.export({ type: "spki", format: "der" }).toString("base64url") };
const config = validateConfig({
  publicKeys,
  channels: ["main", "mirror"].map((id) => ({
    id, label: id, manifestUrl: `https://${id}.example.com/release.json`,
    installUrlTemplate: `https://${id}.example.com/v/{version}/plugin.user.js`,
    releasePageUrl: `https://${id}.example.com/`,
  })),
});

function release(version, hash = "a", channels = ["main", "mirror"]) {
  const payload = Buffer.from(JSON.stringify({
    schema: 1, product: "yjcm-stargazer", track: "stable", version,
    size: 100, sha256: hash.repeat(64), publishedAt: "2026-12-12T00:00:00.000Z", channels,
  }));
  return JSON.stringify({
    keyId: "fixture", payload: payload.toString("base64url"),
    signature: sign("sha256", payload, { key: keys.privateKey, dsaEncoding: "ieee-p1363" }).toString("base64url"),
  });
}

function harness({ secure = true, values = new Map(), request, lock, clock, online = true } = {}) {
  const win = Object.assign(new EventTarget(), {
    document: new EventTarget(), isSecureContext: secure, crypto: webcrypto,
    navigator: { onLine: online, locks: { request: lock ?? ((_, __, run) => run()) } },
    setTimeout: (fn, delay) => setTimeout(fn, delay).unref(), clearTimeout,
  });
  const service = createUpdates({
    win, version: "0.1.0", config,
    store: { get: async (key) => values.get(key), set: async (key, value) => values.set(key, value) },
    request, now: clock, random: () => 0,
  });
  return { service, values, win };
}

test("浏览器拒绝 Web Locks 时跳过自动请求，手动检查仍需验签", async (t) => {
  let calls = 0;
  const { service } = harness({
    lock: async () => { throw new DOMException("Denied", "SecurityError"); },
    request: async () => { calls++; return release("0.1.2"); },
  });
  t.after(() => service.destroy());
  await service.check();
  assert.equal(calls, 0);
  assert.equal((await service.check({ manual: true })).candidate, "0.1.2");
  assert.equal(calls, 2);
});

test("网盘只保存渠道标识，跨页面暂停查版，切回后恢复原自动检查设置", async (t) => {
  const requests = [];
  const request = async url => { requests.push(url); return release("0.1.2"); };
  const { service, values } = harness({ request });
  t.after(() => service.destroy());
  await service.setAuto(false);
  await service.setChannel("baidu");
  assert.equal(values.get("updates:channel"), "baidu");
  await assert.rejects(service.setChannel("https://example.org/"));
  const other = harness({ request, values }).service;
  t.after(() => other.destroy());
  assert.equal((await other.check()).channel, "baidu");
  await other.setChannel("quark");
  await other.check({ manual: true });
  assert.deepEqual(requests, []);
  await other.setChannel("github");
  assert.equal(other.getState().auto, false);
  await other.check({ manual: true });
  assert.deepEqual(requests, config.channels.map(c => c.manifestUrl));
  assert.ok(other.getInstallLink("main"));
  await other.setChannel("baidu");
  assert.equal(other.getInstallLink("main"), null);
});

test("检查中切换网盘会取消在途请求，回到在线检查时不会卡在正在检查", async t => {
  let notify, calls = 0;
  const started = new Promise(resolve => { notify = resolve; });
  const { service, values } = harness({ request: async (_, { signal }) => {
    if (++calls > 1) return release("0.1.2");
    notify(signal);
    return new Promise((_, reject) => signal.addEventListener("abort", () => reject(new Error("abort"))));
  } });
  t.after(() => service.destroy());
  const pending = service.check({ manual: true });
  const signal = await started;
  await service.setChannel("quark");
  await pending;
  assert.ok(signal.aborted);
  assert.equal(calls, 1);
  assert.equal(values.has("updates:result"), false);
  await service.setChannel("github");
  assert.equal((await service.check({ manual: true })).status, "available");
});

test("版本按数字段比较，签名防篡改，构建拒绝非 HTTPS 和重复地址", async () => {
  assert.ok(compareVersions("0.1.10", "0.1.9") > 0);
  assert.throws(() => compareVersions("0.01.0", "0.1.0"));
  const valid = release("0.1.1");
  assert.equal((await verifyRelease(valid, publicKeys, webcrypto.subtle)).version, "0.1.1");
  const tampered = JSON.parse(valid);
  tampered.payload = Buffer.from(Buffer.from(tampered.payload, "base64url").toString().replace("0.1.1", "0.1.9")).toString("base64url");
  await assert.rejects(verifyRelease(JSON.stringify(tampered), publicKeys, webcrypto.subtle));
  assert.throws(() => validateConfig({ publicKeys, channels: [{
    ...config.channels[0], manifestUrl: "http://main.example.com/release.json",
  }] }));
  assert.throws(() => validateConfig({ publicKeys, channels: [
    config.channels[0], { ...config.channels[0], id: "mirror" },
  ] }));
  const native = {
    updateUrl: "https://main.example.com/plugin.meta.js",
    downloadUrl: "https://main.example.com/plugin.user.js",
  };
  const clean = validateConfig({
    publicKeys,
    native: { ...native, extra: "private-data" },
    channels: [{ ...config.channels[0], extra: "private-data" }],
    extra: "private-data",
  });
  assert.deepEqual(clean, { channels: [config.channels[0]], publicKeys, native });
});

test("主源不可用以后推荐镜像，下一次发现旧签名不会降级", async (t) => {
  let instant = 100000, online = false;
  const { service, values } = harness({
    clock: () => instant,
    request: async (url) => {
      if (online) return release("0.1.1");
      if (url.includes("main")) throw new Error("offline");
      return release("0.1.2");
    },
  });
  t.after(() => service.destroy());
  assert.equal(service.getState().auto, true);
  assert.equal((await service.check({ manual: true })).candidate, "0.1.2");
  assert.equal(service.getInstallLink("main"), null);
  assert.equal(service.getInstallLink("mirror"), "https://mirror.example.com/v/0.1.2/plugin.user.js");
  instant += 11000;
  online = true;
  assert.equal((await service.check({ manual: true })).status, "lagging");
  assert.equal(service.getInstallLink("mirror"), null);
  await service.setAuto(false);
  assert.equal(values.get("updates:auto"), false);
});

test("同版异哈希拦截，有更高版本后恢复；HTTP 降级时不发请求", async (t) => {
  let instant = 100000, fixed = false;
  const request = async (url) => fixed ? release("0.1.2") : release("0.1.1", url.includes("main") ? "a" : "b");
  const { service } = harness({ request, clock: () => instant });
  t.after(() => service.destroy());
  assert.equal((await service.check({ manual: true })).status, "conflict");
  assert.equal(service.getInstallLink("main"), null);
  instant += 11000;
  fixed = true;
  assert.equal((await service.check({ manual: true })).candidate, "0.1.2");
  const insecure = harness({ secure: false, request: () => assert.fail("HTTP 页面不能请求") });
  t.after(() => insecure.service.destroy());
  assert.equal((await insecure.service.check({ manual: true })).status, "insecure");
});

test("共享缓存避免多标签重复请求，连续失败写入 1/2/4/8/24 小时退避", async (t) => {
  const values = new Map();
  let tail = Promise.resolve(), ticks = 100000, calls = 0;
  const lock = (_name, _options, run) => (tail = tail.then(run));
  const options = {
    values, clock: () => ticks, lock,
    request: async () => { calls++; throw new Error("unreachable"); },
  };
  const a = harness(options).service, b = harness(options).service;
  t.after(() => { a.destroy(); b.destroy(); });
  await Promise.all([a.check({ manual: true }), b.check({ manual: true })]);
  assert.equal(calls, 2);
  assert.equal(values.get("updates:result").nextAt - ticks, 3600000);
  for (const hours of [2, 4, 8, 24, 24]) {
    ticks += 11000;
    await a.check({ manual: true });
    assert.equal(values.get("updates:result").nextAt - ticks, hours * 3600000);
  }
});

test("请求不带凭据，不跟随重定向，并限制解压后的响应大小", async () => {
  const url = config.channels[0].manifestUrl;
  const signal = new AbortController().signal;
  const win = {
    async fetch(address, options) {
      assert.equal(address, url);
      assert.equal(options.credentials, "omit");
      assert.equal(options.redirect, "error");
      assert.equal(options.referrerPolicy, "no-referrer");
      return { status: 200, url, body: new Response(new Uint8Array(16385)).body };
    },
  };
  await assert.rejects(fetchRelease(win, url, { signal }), /过大/);
  win.fetch = async () => ({ status: 200, url, redirected: true, body: new Response("ok").body });
  await assert.rejects(fetchRelease(win, url, { signal }), /没有返回/);
});
