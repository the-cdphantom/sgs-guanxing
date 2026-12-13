import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { mountUpdateSettings } from "../src/ui/update-settings.mjs";

function fakeService() {
  const listeners = new Set();
  const calls = { auto: [], check: [], install: 0 };
  let failAuto = false;
  let installLink = null;
  let state = {
    currentVersion: "0.1.1",
    auto: true,
    checkedAt: null,
    candidate: null,
    links: [],
    manualLinks: [
      { id: "github", label: "GitHub 发布页", url: "https://example.test/releases" },
    ],
    status: "idle",
  };
  const emit = () => {
    for (const fn of listeners) fn(state);
  };
  return {
    calls,
    async setChannel(channel) {
      state = { ...state, channel };
      emit();
    },
    getState: () => state,
    subscribe(fn) {
      listeners.add(fn);
      fn(state);
      return () => listeners.delete(fn);
    },
    async setAuto(value) {
      calls.auto.push(value);
      if (failAuto) throw new Error("storage");
      state = { ...state, auto: value };
      emit();
    },
    async check(options) {
      calls.check.push(options);
      state = { ...state, status: "checking" };
      emit();
      state = { ...state, status: "current", checkedAt: Date.now() };
      emit();
    },
    getInstallLink(id) {
      calls.install++;
      return installLink === null ? null : installLink;
    },
    setState(next) {
      state = { ...state, ...next };
      emit();
    },
    failAuto(value) {
      failAuto = value;
    },
    setInstallLink(value) {
      installLink = value;
    },
  };
}

test("手动渠道点击前不打开链接，不用缓存拼接下载地址", async (t) => {
  const { dom, service, host, view, opened } = mount();
  t.after(() => { view.destroy(); dom.window.close(); });
  const select = host.querySelector("[data-update-channel]");
  const change = async id => {
    select.value = id;
    select.dispatchEvent(new dom.window.Event("change"));
    await Promise.resolve();
  };
  assert.equal(select.value, "github");
  for (const [id, url] of [
    ["baidu", "https://pan.baidu.com/s/1LGDyKzEU2cPie4QM62hJ7g?pwd=guhp"],
    ["quark", "https://pan.quark.cn/s/7c1c4c7bf4c8?pwd=nkFa"],
  ]) {
    await change(id);
    const link = host.querySelector(".update-drive a");
    assert.equal(link.href, url);
    assert.equal(link.rel, "noopener noreferrer");
    assert.equal(link.target, "_blank");
    assert.equal(link.parentNode.hidden, false);
    assert.equal(host.querySelector(".update-online").hidden, true);
    assert.equal(opened.length, 0);
  }
  service.setChannel = async () => { throw new Error("store"); };
  await change("github");
  assert.equal(select.value, "quark");
  assert.match(host.textContent, /没保存成功/);
});

function mount() {
  const dom = new JSDOM("<!doctype html><body><div id=host></div></body>", {
    runScripts: "outside-only",
    pretendToBeVisual: true,
  });
  const opened = [];
  dom.window.open = (...args) => {
    opened.push(args);
    return null;
  };
  const service = fakeService();
  const host = dom.window.document.querySelector("#host");
  const view = mountUpdateSettings({
    document: dom.window.document,
    container: host,
    service,
  });
  return { dom, service, host, view, opened };
}

test("插件更新显示版本、手动检查与自动开关", async () => {
  const { dom, service, host, view } = mount();
  try {
    assert.match(host.textContent, /当前版本 0\.1\.1/);
    assert.match(host.textContent, /还没检查过/);
    assert.match(host.textContent, /还没检查更新/);
    const auto = host.querySelector("[data-update-auto]");
    assert.equal(auto.checked, true);
    auto.checked = false;
    auto.dispatchEvent(new dom.window.Event("change"));
    await new Promise((resolve) => setTimeout(resolve, 10));
    assert.deepEqual(service.calls.auto, [false]);
    assert.equal(auto.checked, false);
    host.querySelector("[data-update-check]").click();
    await new Promise((resolve) => setTimeout(resolve, 10));
    assert.deepEqual(service.calls.check, [{ manual: true }]);
    assert.match(host.textContent, /你用的已经是最新版/);
    assert.match(host.textContent, /上次检查/);
  } finally {
    view.destroy();
    dom.window.close();
  }
});

test("自动检查保存失败时恢复原开关并提示", async () => {
  const { dom, service, host, view } = mount();
  try {
    service.failAuto(true);
    const auto = host.querySelector("[data-update-auto]");
    auto.checked = false;
    auto.dispatchEvent(new dom.window.Event("change"));
    await new Promise((resolve) => setTimeout(resolve, 10));
    assert.equal(auto.checked, true);
    assert.match(host.textContent, /没保存成功/);
  } finally {
    view.destroy();
    dom.window.close();
  }
});

test("有新版本时只由玩家点击安装渠道链接", async () => {
  const { dom, service, host, view, opened } = mount();
  try {
    service.setState({
      status: "available",
      candidate: "0.1.2",
      links: [
        { id: "github", label: "GitHub", url: "https://example.test/0.1.2.js" },
      ],
    });
    const button = host.querySelector(".update-links button");
    assert.ok(button);
    assert.match(host.textContent, /发现新版 0\.1\.2/);
    service.setInstallLink("https://example.test/install-0.1.2.user.js");
    button.click();
    assert.equal(opened.length, 1);
    assert.equal(opened[0][0], "https://example.test/install-0.1.2.user.js");
    assert.match(opened[0][2], /noopener/);
    service.setInstallLink(null);
    button.click();
    assert.equal(opened.length, 1);
    assert.match(host.textContent, /更新信息已过期/);
    service.setState({ status: "checking" });
    assert.doesNotMatch(host.textContent, /更新信息已过期/);
    assert.match(host.textContent, /正在检查更新/);
  } finally {
    view.destroy();
    dom.window.close();
  }
});

test("新版链接过期时提示重新检查并提供发布页", async () => {
  const { dom, service, host, view } = mount();
  try {
    service.setState({
      status: "available",
      candidate: "0.1.2",
      links: [],
    });
    assert.match(host.textContent, /上次检查已超过 24 小时/);
    assert.match(host.textContent, /请点「立即检查更新」/);
    assert.equal(host.querySelectorAll(".update-links button").length, 0);
    const manual = host.querySelector(".update-manual a");
    assert.ok(manual);
    assert.equal(manual.textContent, "GitHub 发布页");
  } finally {
    view.destroy();
    dom.window.close();
  }
});

test("无法验签时显示官方发布页，且不自动打开", async () => {
  const { dom, service, host, view, opened } = mount();
  try {
    service.setState({ status: "insecure" });
    const link = host.querySelector(".update-manual a");
    assert.ok(link);
    assert.equal(link.getAttribute("target"), "_blank");
    assert.equal(link.getAttribute("rel"), "noopener noreferrer");
    assert.equal(opened.length, 0);
  } finally {
    view.destroy();
    dom.window.close();
  }
});

test("没有更新服务时不渲染", () => {
  assert.equal(
    mountUpdateSettings({
      document: { defaultView: {}, createElement() {} },
      container: null,
      service: null,
    }),
    null,
  );
});
