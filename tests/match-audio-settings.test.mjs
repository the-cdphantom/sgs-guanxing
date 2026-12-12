import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { mountMatchAudioSettings } from "../src/ui/match-audio-settings.mjs";

const names = { friendly: "五条悟", enemy: "宿傩", loop: "雨爱" };
const defaults = { friendly: "gojo", enemy: "sukuna", loop: "yuai" };
const options = {
  friendly: [
    { value: "gojo", label: "五条悟" },
    { value: "sukuna", label: "宿傩" },
    { value: "custom", label: "自定义" },
  ],
  enemy: [
    { value: "gojo", label: "五条悟" },
    { value: "sukuna", label: "宿傩" },
    { value: "custom", label: "自定义" },
  ],
  loop: [
    { value: "yuai", label: "雨爱" },
    { value: "custom", label: "自定义" },
  ],
};

function fakeService() {
  const listeners = new Set();
  const calls = {
    enabled: [],
    volume: [],
    preset: [],
    track: [],
    restore: [],
    preview: [],
    stop: 0,
  };
  let state = {
    enabled: true,
    phase: "idle",
    error: null,
    tracks: Object.fromEntries(
      ["friendly", "enemy", "loop"].map((slot) => [
        slot,
        {
          name: names[slot],
          volume: 0.5,
          preset: defaults[slot],
          options: options[slot],
          custom: false,
          customName: null,
        },
      ]),
    ),
  };
  const emit = () => {
    for (const fn of listeners) fn(state);
  };
  return {
    calls,
    getState: () => state,
    subscribe(fn) {
      listeners.add(fn);
      fn(state);
      return () => listeners.delete(fn);
    },
    async setEnabled(value) {
      calls.enabled.push(value);
      state = { ...state, enabled: value };
      emit();
    },
    async setVolume(slot, value, { persist = true } = {}) {
      calls.volume.push([slot, value, persist]);
      state = {
        ...state,
        tracks: {
          ...state.tracks,
          [slot]: { ...state.tracks[slot], volume: value },
        },
      };
      emit();
    },
    async setPreset(slot, preset) {
      calls.preset.push([slot, preset]);
      state = {
        ...state,
        tracks: {
          ...state.tracks,
          [slot]: {
            ...state.tracks[slot],
            preset,
            name: preset === "custom" ? "尚未选择文件" : names[preset],
            custom: preset === "custom",
          },
        },
      };
      emit();
    },
    async setTrack(slot, file) {
      calls.track.push([slot, file.name]);
      state = {
        ...state,
        tracks: {
          ...state.tracks,
          [slot]: {
            ...state.tracks[slot],
            name: file.name,
            custom: true,
            customName: file.name,
            preset: "custom",
          },
        },
      };
      emit();
    },
    async restoreTrack(slot) {
      calls.restore.push(slot);
      state = {
        ...state,
        tracks: {
          ...state.tracks,
          [slot]: {
            ...state.tracks[slot],
            name: names[slot],
            custom: false,
            customName: null,
            preset: defaults[slot],
          },
        },
      };
      emit();
    },
    preview(slot) {
      calls.preview.push(slot);
      state = { ...state, phase: "preview" };
      emit();
    },
    stopPreview() {
      calls.stop++;
      state = { ...state, phase: "idle" };
      emit();
    },
    setError(error, phase = "blocked") {
      state = { ...state, error, phase };
      emit();
    },
  };
}

test("对局音效三路独立音量、预设互换、替换与恢复默认", async () => {
  const dom = new JSDOM("<!doctype html><body><div id=host></div></body>", {
    runScripts: "outside-only",
    pretendToBeVisual: true,
  });
  const service = fakeService();
  const host = dom.window.document.querySelector("#host");
  const view = mountMatchAudioSettings({
    document: dom.window.document,
    container: host,
    service,
  });
  try {
    assert.match(host.textContent, /五条悟/);
    assert.match(host.textContent, /宿傩/);
    assert.match(host.textContent, /雨爱/);
    assert.doesNotMatch(host.textContent, /五条吾|宿挪/);
    const enabled = host.querySelector("[data-audio-enabled]");
    assert.equal(enabled.checked, true);
    assert.equal(host.querySelectorAll("[data-audio-volume]").length, 3);
    for (const slot of ["friendly", "enemy", "loop"]) {
      const row = host.querySelector(`[data-slot="${slot}"]`);
      assert.equal(row.querySelector("[data-audio-volume]").value, "50");
      assert.equal(row.querySelector("[data-audio-output]").textContent, "50%");
      assert.equal(row.querySelector("[data-audio-preset]").value, defaults[slot]);
    }
    enabled.checked = false;
    enabled.dispatchEvent(new dom.window.Event("change"));
    await new Promise((resolve) => setTimeout(resolve, 10));
    assert.deepEqual(service.calls.enabled, [false]);
    const friendly = host.querySelector('[data-slot="friendly"]');
    const friendlyVolume = friendly.querySelector("[data-audio-volume]");
    friendlyVolume.value = "70";
    friendlyVolume.dispatchEvent(new dom.window.Event("input"));
    assert.equal(friendly.querySelector("[data-audio-output]").textContent, "70%");
    friendlyVolume.dispatchEvent(new dom.window.Event("change"));
    await new Promise((resolve) => setTimeout(resolve, 10));
    assert.deepEqual(service.calls.volume.at(-1), ["friendly", 0.7, true]);
    const preset = friendly.querySelector("[data-audio-preset]");
    preset.value = "sukuna";
    preset.dispatchEvent(new dom.window.Event("change", { bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve, 10));
    assert.deepEqual(service.calls.preset, [["friendly", "sukuna"]]);
    assert.equal(friendly.querySelector("[data-audio-preset]").value, "sukuna");
    const file = friendly.querySelector('input[type="file"]');
    const selected = new dom.window.File(["audio"], "自定义.mp3", {
      type: "audio/mpeg",
    });
    Object.defineProperty(file, "files", {
      configurable: true,
      value: [selected],
    });
    file.dispatchEvent(new dom.window.Event("change"));
    await new Promise((resolve) => setTimeout(resolve, 10));
    assert.deepEqual(service.calls.track, [["friendly", "自定义.mp3"]]);
    assert.match(friendly.textContent, /自定义/);
    service.setTrack = async () => {
      throw new Error("坏文件");
    };
    const badFile = new dom.window.File(["bad"], "坏文件.mp3", {
      type: "audio/mpeg",
    });
    Object.defineProperty(file, "files", {
      configurable: true,
      value: [badFile],
    });
    file.dispatchEvent(new dom.window.Event("change"));
    await new Promise((resolve) => setTimeout(resolve, 10));
    assert.match(host.querySelector(".audio-status").textContent, /坏文件/);
    assert.equal(file.value, "");
    friendly.querySelector("[data-audio-preview]").click();
    await new Promise((resolve) => setTimeout(resolve, 10));
    assert.deepEqual(service.calls.preview, ["friendly"]);
    assert.match(host.querySelector(".audio-status").textContent, /三段音量各自保存/);
    host.querySelector("[data-audio-stop]").click();
    await new Promise((resolve) => setTimeout(resolve, 10));
    assert.equal(service.calls.stop, 1);
    friendly.querySelector("[data-audio-restore]").click();
    await new Promise((resolve) => setTimeout(resolve, 10));
    assert.deepEqual(service.calls.restore, ["friendly"]);
    service.setError("音效播放失败");
    await new Promise((resolve) => setTimeout(resolve, 10));
    assert.match(host.querySelector(".audio-status").textContent, /音效播放失败/);
  } finally {
    view.destroy();
    dom.window.close();
  }
});

test("对局音效没有服务时安全跳过", () => {
  assert.equal(
    mountMatchAudioSettings({
      document: { createElement() {} },
      container: null,
      service: null,
    }),
    null,
  );
});
