import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { mount } from "../src/ui/panel.mjs";

function makeUpdates() {
  let state = {
    currentVersion: "0.1.4",
    auto: true,
    channel: "github",
    checkedAt: Date.now(),
    candidate: "0.1.5",
    links: [],
    manualLinks: [{ id: "github", label: "GitHub", url: "https://example.test/" }],
    status: "available",
  };
  const listeners = new Set();
  let unsubscribed = false;
  const emit = (patch) => {
    state = { ...state, ...patch };
    for (const listener of listeners) listener(state);
  };
  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      listener(state);
      return () => {
        listeners.delete(listener);
        unsubscribed = true;
      };
    },
    emit,
    setChannel: async (channel) => emit({ channel }),
    setAuto: async (auto) => emit({ auto }),
    check: async () => state,
    getInstallLink: () => null,
    destroy() {},
    get unsubscribed() {
      return unsubscribed;
    },
  };
}

function services(updates) {
  const view = {
    settings: { url: "", auto: false, scanOnOpen: false, minutes: 30 },
    busy: false,
    record: null,
    report: null,
    source: "",
    status: "已载入缓存",
    error: false,
  };
  return {
    getState: () => view,
    subscribe(listener) {
      listener(view);
      return () => {};
    },
    scan: async () => null,
    loadCached: async () => null,
    importSnapshot: async () => {},
    loadChanges: async () => null,
    diagnostics: () => ({}),
    preferences: { get: async () => null, set: async () => {} },
    updates,
  };
}

test("发现新版时悬浮按钮和更多显示红点，最新版/手动渠道隐藏，销毁时退订", () => {
  const dom = new JSDOM("<!doctype html><body></body>", {
    url: "https://web.sanguosha.com/x/pc/index.php?lf=0",
    runScripts: "outside-only",
    pretendToBeVisual: true,
  });
  const updates = makeUpdates();
  const api = mount({
    document: dom.window.document,
    services: services(updates),
  });
  try {
    const shadow = dom.window.document.querySelector("#yjcm-stargazer-root").shadowRoot;
    const launch = shadow.querySelector(".launch");
    const launchDot = shadow.querySelector('[data-update-dot="launch"]');
    const toolsDot = shadow.querySelector('[data-update-dot="tools"]');
    assert.equal(launchDot.hidden, false);
    assert.equal(toolsDot.hidden, false);
    assert.match(launch.title, /发现新版 v0\.1\.5/);
    assert.match(launch.getAttribute("aria-label"), /观星问计.*0\.1\.5/);

    updates.emit({ status: "current", candidate: null });
    assert.equal(launchDot.hidden, true);
    assert.equal(toolsDot.hidden, true);
    assert.equal(launch.getAttribute("aria-label"), "观星问计");
    assert.doesNotMatch(launch.title, /发现新版/);

    updates.emit({ status: "available", candidate: "0.1.5", channel: "baidu" });
    assert.equal(launchDot.hidden, true);
    assert.equal(toolsDot.hidden, true);

    updates.emit({ channel: "github" });
    assert.equal(launchDot.hidden, false);
    assert.equal(toolsDot.hidden, false);
  } finally {
    api.destroy();
    assert.equal(updates.unsubscribed, true);
    dom.window.close();
  }
});
