import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { installTheme } from "../src/theme.mjs";
import { discoverURL, trustedConfig, diagnostics } from "../src/platform.mjs";
import { configFetcher } from "../src/transport.mjs";
test("主题记忆、系统变化、手动覆盖与加载期间切换", async () => {
  const dom = new JSDOM(
    "<div></div><select><option>auto</option><option>light</option><option>dark</option></select>",
  );
  const host = dom.window.document.querySelector("div"),
    select = dom.window.document.querySelector("select");
  let notify, saved;
  const media = {
    matches: true,
    addEventListener(_, fn) {
      notify = fn;
    },
  };
  const theme = installTheme(host, select, {
    media,
    load: async () => "light",
    save: async (v) => {
      saved = v;
    },
  });
  await theme.ready;
  assert.equal(host.dataset.theme, "light");
  select.value = "auto";
  select.dispatchEvent(new dom.window.Event("change"));
  assert.equal(host.dataset.theme, "dark");
  media.matches = false;
  notify();
  assert.equal(host.dataset.theme, "light");
  select.value = "dark";
  select.dispatchEvent(new dom.window.Event("change"));
  notify();
  assert.equal(host.dataset.theme, "dark");
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(saved, "dark");
  let resolve;
  const second = installTheme(host, select, {
    media,
    load: () =>
      new Promise((r) => {
        resolve = r;
      }),
    save: async () => {},
  });
  await Promise.resolve();
  select.value = "light";
  select.dispatchEvent(new dom.window.Event("change"));
  resolve("dark");
  await second.ready;
  assert.equal(second.mode, "light");
  dom.window.close();
});
test("4399 和微端使用观测到的资源，未知渠道不冒用官网配置，诊断脱敏", () => {
  const w = {
    location: new URL("https://game.4399iw2.com/yxxsgs/?token=secret"),
    navigator: { userAgent: "Chrome/120.0 Electron/28.0" },
    performance: { getEntriesByType: () => [] },
  };
  assert.throws(() => discoverURL(w), /尚未识别/);
  w.staticRoot = "https://web.sanguosha.com/10/pc/";
  assert.equal(
    discoverURL(w),
    "https://web.sanguosha.com/10/pc/res/config/Config.sgs",
  );
  w.performance.getEntriesByType = () => [
    {
      name: "https://game.4399iw2.com/yxxsgs/res/config/Config.sgs?token=secret",
    },
  ];
  assert.match(discoverURL(w), /^https:\/\/game.4399iw2.com/);
  assert.ok(!JSON.stringify(diagnostics(w)).includes("secret"));
  assert.equal(
    trustedConfig("https://web.sanguosha.com.evil.test/res/config/Config.sgs"),
    null,
  );
  assert.equal(trustedConfig("file:///res/config/Config.sgs"), null);
  assert.throws(
    () => discoverURL({ location: new URL("https://game.4399iw2.com/yxxsgs/") }),
    /尚未识别/,
  );
});
test("渠道跨域配置请求匿名发送，HTTP失败和取消不产生快照", async () => {
  let options,
    aborted = false;
  const controller = new AbortController();
  const fetcher = configFetcher({
    origin: "https://game.4399iw2.com",
    fetcher: () => assert.fail("不应走普通跨域请求"),
    gm: (o) => {
      options = o;
      return {
        abort() {
          aborted = true;
        },
      };
    },
  });
  const url = "https://web.sanguosha.com/10/pc/res/config/Config.sgs";
  const first = fetcher(url);
  assert.equal(options.anonymous, true);
  options.onload({ status: 200, response: new Uint8Array([1, 2]).buffer });
  assert.deepEqual(
    [...new Uint8Array(await (await first).arrayBuffer())],
    [1, 2],
  );
  const second = fetcher(url);
  options.onload({ status: 403 });
  await assert.rejects(second, /403/);
  const third = fetcher(url, { signal: controller.signal });
  controller.abort();
  await assert.rejects(third, /取消/);
  assert.equal(aborted, true);
});
