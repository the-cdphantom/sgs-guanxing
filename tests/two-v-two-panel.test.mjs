import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { mount } from "../src/ui/panel.mjs";
import { WINDOW_ID } from "../src/ui/two-v-two-window.mjs";
import { AVATAR_OVERLAY_ID } from "../src/ui/two-v-two-avatars.mjs";

function createServices() {
  const sample = { status: "structure-only", released: 0 };
  let layoutListener = null;
  const layout = {
    round: 2,
    revision: 4,
    canvas: {
      width: 1024,
      height: 768,
      rect: { x: 0, y: 0, width: 1024, height: 768 },
    },
    self: [{ id: 1, rect: { x: 100, y: 100, width: 90, height: 90 } }],
    teammate: [{ id: 2, rect: { x: 500, y: 100, width: 90, height: 90 } }],
    reserved: [],
  };
  const avatarResult = {
    month: "2026-11",
    round: 2,
    revision: 4,
    mode: "both-open",
    self: [
      {
        id: 1,
        status: "ready",
        best: false,
        options: [
          {
            selfId: 1,
            teammateId: 2,
            odd: "威孙权",
            even: "张琪瑛",
            wins: 379,
            total: 656,
            rate: 379 / 656,
            lowerBound: 0.55,
            lowSample: false,
          },
        ],
      },
    ],
    teammate: [
      {
        id: 2,
        status: "ready",
        best: false,
        options: [
          {
            selfId: 1,
            teammateId: 2,
            odd: "威孙权",
            even: "张琪瑛",
            wins: 379,
            total: 656,
            rate: 379 / 656,
            lowerBound: 0.55,
            lowSample: false,
          },
        ],
      },
    ],
  };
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
    sample,
    pushLayout() {
      layoutListener?.(layout);
    },
    services: {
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
      twoVTwo: {
        month: "2026-11",
        catalog: ["甲", "乙"],
        getSelection: () => ({
          active: false,
          modeId: null,
          phase: null,
          order: null,
          selfSeat: null,
          teammateSeat: null,
          self: [],
          teammate: [],
          revision: 1,
        }),
        subscribeSelection(listener) {
          listener(this.getSelection());
          return () => {};
        },
        subscribeAvatarLayout(listener) {
          layoutListener = listener;
          listener(null);
          return () => {
            layoutListener = null;
          };
        },
        recommendAvatars: async () => avatarResult,
        recommend: async () => ({
          month: "2026-11",
          revision: 1,
          order: "first",
          entries: [],
          eligibleCount: 0,
          lowSampleCount: 0,
          missingPairs: 0,
          unknownOdd: 0,
          unknownEven: 0,
        }),
        downloadSample: () => sample.status,
        release() {
          sample.released++;
        },
      },
    },
  };
}

test("主面板可打开 2v2 浮窗，并显示两种采样结果提示", async () => {
  const dom = new JSDOM("<!doctype html><body></body>", {
    url: "https://web.sanguosha.com/10/pc/index.html",
    runScripts: "outside-only",
    pretendToBeVisual: true,
  });
  const { services, sample, pushLayout } = createServices();
  const panel = mount({ document: dom.window.document, services });
  try {
    panel.show();
    const ui = dom.window.document.querySelector("#yjcm-stargazer-root").shadowRoot;
    assert.ok(ui.querySelector('[data-act="open-2v2"]'));
    assert.ok(ui.querySelector('[data-act="sample-2v2"]'));
    ui.querySelector(".tools").open = true;
    ui.querySelector('[data-act="sample-2v2"]').click();
    assert.match(
      ui.querySelector(".status").textContent,
      /2v2 排查文件已保存，反馈问题时请附一张选将截图/,
    );
    sample.status = "selection-matched";
    ui.querySelector('[data-act="sample-2v2"]').click();
    assert.match(ui.querySelector(".status").textContent, /已读到选将信息/);
    ui.querySelector('[data-act="open-2v2"]').click();
    const host = dom.window.document.getElementById(WINDOW_ID);
    assert.ok(host);
    assert.equal(host.hidden, false);
    assert.equal(ui.querySelector(".panel").hidden, true);
    const float = host.shadowRoot;
    assert.equal(float.querySelector(".manual").open, true);
    assert.match(float.querySelector(".selection").textContent, /未检测到 2v2 选将/);
    // 主面板切换配色后，已打开的浮窗跟随刷新。
    const theme = ui.querySelector(".theme");
    theme.value = "dark";
    theme.dispatchEvent(new dom.window.Event("change", { bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.equal(host.dataset.theme, "dark");
    // 头像旁覆盖层由面板挂载，出现标签后仍可独立于浮窗工作。
    pushLayout();
    await new Promise((resolve) => setTimeout(resolve, 0));
    const avatarHost = dom.window.document.getElementById(AVATAR_OVERLAY_ID);
    assert.ok(avatarHost);
    assert.equal(avatarHost.hidden, false);
    assert.match(avatarHost.shadowRoot.textContent, /57\.8%/);
    assert.match(avatarHost.shadowRoot.textContent, /威孙权/);
    assert.match(avatarHost.shadowRoot.textContent, /张琪瑛/);
  } finally {
    panel.destroy();
    assert.equal(dom.window.document.getElementById(WINDOW_ID), null);
    assert.equal(dom.window.document.getElementById(AVATAR_OVERLAY_ID), null);
    assert.ok(sample.released >= 1);
    dom.window.close();
  }
});
