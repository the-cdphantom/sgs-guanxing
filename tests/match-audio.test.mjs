import assert from "node:assert/strict";
import test from "node:test";
import { IDBFactory } from "fake-indexeddb";
import {
  MING_ZHAO_YUN,
  observeMatchAudio,
  readMatchCue,
} from "../src/match-audio/match.mjs";
import { createMatchAudio } from "../src/match-audio/service.mjs";
import { createMatchAudioStore } from "../src/match-audio/store.mjs";

function table(ids, figures = []) {
  const listeners = new Map();
  const seats = ids.map((GeneralId, index) => ({
    GeneralId,
    IsFull: true,
    FixedViewId: index + 1,
    Figure: figures[index],
    IsSelf: index === 0,
  }));
  return {
    get SelfSeat() {
      return seats[0];
    },
    Seats: seats,
    GameTurn: 1,
    GameStartPlay: false,
    on(event, caller, fn) {
      listeners.set(event, fn);
    },
    off(event, caller, fn) {
      if (listeners.get(event) === fn) listeners.delete(event);
    },
    emit(event) {
      listeners.get(event)?.();
    },
    listeners,
  };
}

test("exact hero ID, paired 2v2 seats, landlord camp, and identity mode default", () => {
  const target = MING_ZHAO_YUN;
  assert.equal(readMatchCue(table([1, 2, 3, 4])).side, null);
  assert.equal(readMatchCue(table([1, 2, 3, target])).side, "friendly");
  assert.equal(readMatchCue(table([1, target, 3, 4])).side, "enemy");
  assert.equal(readMatchCue(table([1, target, 3, target])).side, "friendly");
  assert.equal(readMatchCue(table([target, 2, 3, 4])).side, "friendly");
  assert.equal(readMatchCue(table([1, 2, target], [3, 1, 3])).side, "friendly");
  assert.equal(readMatchCue(table([1, 2, target], [3, 3, 1])).side, "enemy");
  assert.equal(readMatchCue(table([1, 2, target], [1, 3, 3])).side, "enemy");
  assert.equal(
    readMatchCue(table([1, 2, 3, 4, 5, 6, 7, target])).side,
    "friendly",
  );
  const otherHero = table([1, 2, 3, 4]);
  otherHero.Seats[3].General2Id = target;
  assert.equal(readMatchCue(otherHero).side, "friendly");
});

test("observes first turn once and stops at settlement, surrender, and table teardown", () => {
  const manager = table([1, 2, 3, 0]);
  const scene = new (class TableGameScene {})();
  scene.Manager = manager;
  const stage = { numChildren: 1, getChildAt: () => scene };
  const calls = [];
  let tick,
    elapsed = 0;
  const stop = observeMatchAudio({
    win: {
      setInterval(fn) {
        tick = fn;
        return 1;
      },
      clearInterval() {
        tick = null;
      },
    },
    page: { Laya: { stage } },
    start: (side) => calls.push(side),
    stop: () => calls.push("stop"),
    now: () => elapsed,
  });
  manager.Seats[3].GeneralId = MING_ZHAO_YUN;
  tick();
  assert.deepEqual(calls, []);
  manager.GameStartPlay = true;
  manager.emit("GAME_START_TURN");
  tick();
  manager.emit("GAME_START_TURN");
  assert.deepEqual(calls, ["friendly"]);
  manager.IsGameOver = true;
  tick();
  assert.deepEqual(calls, ["friendly", "stop"]);
  const enemy = table([1, MING_ZHAO_YUN, 3, 0]);
  scene.Manager = enemy;
  tick();
  enemy.GameStartPlay = true;
  enemy.emit("GAME_START_TURN");
  assert.equal(calls.at(-1), "stop");
  elapsed += 8100;
  tick();
  assert.equal(calls.at(-1), "enemy");
  enemy.SelfSeat.Runaway = true;
  tick();
  stage.numChildren = 0;
  tick();
  assert.deepEqual(calls, ["friendly", "stop", "enemy", "stop"]);
  assert.equal(enemy.listeners.size, 0);
  stop();
  assert.equal(tick, null);
});

test("full-screen debut waits for the correct animation and triggers before first turn", () => {
  const manager = table([1, 2, 3, MING_ZHAO_YUN]);
  const bus = table([]);
  manager.proxy = bus;
  const scene = new (class TableGameScene {})();
  scene.Manager = manager;
  const top = new (class TopUILayer {})();
  const stage = { numChildren: 2, getChildAt: (i) => [scene, top][i] };
  const actions = [];
  const timers = new Map();
  const stop = observeMatchAudio({
    win: {
      setInterval(fn, ms) {
        timers.set(ms, fn);
        return ms;
      },
      clearInterval(id) {
        timers.delete(id);
      },
    },
    page: { Laya: { stage } },
    start: (side) => actions.push(side),
    stop: () => actions.push("stop"),
  });
  try {
    const say = bus.listeners.get(
      "logicmsg.CGeneralSkinEnterBattleEventNotify",
    );
    top.mingGeneralEffectOrder = [1, 3];
    top.mingEffPlayIndex = 1;
    top.mingEnterEff = {
      _isStop: false,
      _pause: false,
      animateUrl: "res/1250001/dengchang.skel",
    };
    say({ Protocol: { ProtoData: { playSkinAnimationSeatid: [1, 3] } } }, true);
    assert.equal(timers.has(32), false);
    say({ Protocol: { ProtoData: { playSkinAnimationSeatid: [1, 3] } } });
    assert.ok(timers.has(32));
    timers.get(32)();
    assert.deepEqual(actions, []);
    top.mingEffPlayIndex = 2;
    top.mingEnterEff.animateUrl =
      "res/assets/runtime/general/big/dynamic/6256104/dengchang.skel";
    top.mingEnterEff._pause = true;
    timers.get(32)();
    assert.deepEqual(actions, []);
    top.mingEnterEff._pause = false;
    timers.get(32)();
    assert.equal(manager.GameStartPlay, false);
    assert.deepEqual(actions, ["friendly"]);
    assert.equal(timers.has(32), false);
    manager.emit("START_FIRST_TURN_NOTIFY");
    manager.GameStartPlay = true;
    manager.emit("GAME_START_TURN");
    timers.get(250)();
    assert.deepEqual(actions, ["friendly"]);
    manager.IsGameOver = true;
    manager.GameStartPlay = false;
    timers.get(250)();
    assert.deepEqual(actions, ["friendly", "stop"]);
    top.mingEnterEff = null;
    manager.IsGameOver = false;
    timers.get(250)();
    manager.emit("START_FIRST_TURN_NOTIFY");
    assert.deepEqual(actions, ["friendly", "stop", "friendly"]);
  } finally {
    stop();
    assert.equal(bus.listeners.size, 0);
  }
});

test("plugin callback or teardown failure cannot interrupt native effect listeners", () => {
  const manager = table([1, 2, 3, MING_ZHAO_YUN]);
  const bus = table([]);
  manager.proxy = bus;
  const scene = new (class TableGameScene {})();
  scene.Manager = manager;
  const stage = { numChildren: 1, getChildAt: () => scene };
  const timers = new Map();
  const stop = observeMatchAudio({
    win: {
      setInterval(fn, delay) { timers.set(delay, fn); return delay; },
      clearInterval(delay) { timers.delete(delay); },
    },
    page: { Laya: { stage } },
    start() { throw new Error("audio unavailable"); },
    stop() { throw new Error("audio teardown unavailable"); },
  });
  try {
    const entranceFinished = "logicmsg.CGeneralSkinEnterBattleEventFinishNotify";
    let native = 0;
    function dispatch(target, topic, ...args) {
      target.listeners.get(topic)(...args);
      native++;
    }
    // Laya dispatch is synchronous: a listener exception would skip native++.
    dispatch(manager, "GAME_START_TURN");
    dispatch(manager, "GAME_OVER_EVENT");
    assert.equal(native, 2);
    // Another round starts with a throwing client getter.
    timers.get(250)();
    const original = Object.getOwnPropertyDescriptor(manager, "SelfSeat");
    Object.defineProperty(manager, "SelfSeat", { configurable: true, get() { throw Error("scene disposed"); } });
    dispatch(manager, "START_FIRST_TURN_NOTIFY");
    dispatch(bus, entranceFinished);
    assert.equal(native, 4);
    Object.defineProperty(manager, "SelfSeat", original);
    const stale = manager.listeners.get("GAME_START_TURN");
    manager.off = () => { throw Error("old dispatcher disposed"); };
    stop();
    assert.doesNotThrow(() => stale());
    assert.equal(bus.listeners.size, 0);
    assert.equal(timers.size, 0);
  } finally {
    stop();
  }
});

const flush = () => new Promise((resolve) => setImmediate(resolve));
const defaults = {
  friendly: btoa("friendly"),
  enemy: btoa("enemy"),
  loop: btoa("loop"),
};

function audioHarness(store = createMatchAudioStore(new IDBFactory())) {
  let hooks,
    block = false,
    objectId = 0;
  const calls = [],
    audios = [],
    blobs = new Map();
  const document = new EventTarget();
  const win = {
    document,
    Blob,
    atob,
    URL: {
      createObjectURL(blob) {
        const url = "blob:" + ++objectId;
        blobs.set(url, blob);
        return url;
      },
      revokeObjectURL(url) {
        blobs.delete(url);
      },
    },
  };
  const api = createMatchAudio({
    win,
    store,
    defaults,
    observe(value) {
      hooks = value;
      return () => hooks.stop();
    },
    makeAudio() {
      const audio = {
        play() {
          calls.push({ blob: blobs.get(this.src), loop: this.loop });
          if (block)
            return Promise.reject(
              new DOMException("blocked", "NotAllowedError"),
            );
          return Promise.resolve();
        },
        pause() {
          this.paused = true;
        },
        removeAttribute() {
          this.src = "";
        },
        load() {},
      };
      audios.push(audio);
      return audio;
    },
  });
  return {
    api,
    hooks,
    calls,
    audios,
    blobs,
    block: () => {
      block = true;
    },
  };
}

test("plays one intro then reuses its player for the loop; stale events after end stay silent", async () => {
  const { api, hooks, calls, audios, blobs } = audioHarness();
  try {
    await api.ready;
    hooks.start("enemy");
    await flush();
    assert.equal(api.getState().phase, "enemy");
    assert.equal(await calls[0].blob.text(), "enemy");
    assert.equal(calls[0].loop, false);
    audios[0].onended();
    await flush();
    assert.equal(await calls[1].blob.text(), "loop");
    assert.equal(calls[1].loop, true);
    const oldEnded = audios[0].onended;
    hooks.stop();
    oldEnded();
    assert.equal(api.getState().phase, "idle");
    assert.equal(blobs.size, 0);
    assert.equal(audios[0].paused, true);
    assert.equal(calls.length, 2);
  } finally {
    api.destroy();
  }
});

test("restores custom files and volume from IndexedDB, rejects mislabeled files, and resets defaults", async () => {
  const indexedDB = new IDBFactory();
  const first = audioHarness(createMatchAudioStore(indexedDB));
  const track = new File(["RIFF....WAVE-full"], "开场.wav");
  await first.api.setTrack("friendly", track);
  await first.api.setVolume(0.2);
  await first.api.setEnabled(false);
  first.api.destroy();

  const next = audioHarness(createMatchAudioStore(indexedDB));
  try {
    await next.api.ready;
    assert.equal(next.api.getState().enabled, false);
    assert.equal(next.api.getState().volume, 0.2);
    assert.equal(next.api.getState().tracks.friendly.name, track.name);
    await next.api.preview("friendly");
    assert.equal(await next.calls[0].blob.text(), await track.text());
    assert.equal(next.audios[0].volume, 0.2);
    await assert.rejects(
      next.api.setTrack(
        "friendly",
        new File(["<script>bad</script>"], "bad.wav"),
      ),
      /不是有效的音频/,
    );
    assert.equal(next.api.getState().tracks.friendly.custom, true);
    await next.api.restoreTrack("friendly");
    await next.api.preview("friendly");
    assert.equal(next.api.getState().tracks.friendly.custom, false);
    assert.equal(await next.calls[1].blob.text(), "friendly");
  } finally {
    next.api.destroy();
  }
});

test("legacy volume seeds each slot, independent controls and swapped presets survive reload", async () => {
  const indexedDB = new IDBFactory();
  const old = createMatchAudioStore(indexedDB);
  await old.write("volume", 0.6);
  const blob = new Blob(["custom"]);
  await old.write("friendly", { blob, name: "旧开场.wav" });
  old.close();
  const first = audioHarness(createMatchAudioStore(indexedDB));
  await first.api.ready;
  assert.equal(first.api.getState().tracks.friendly.preset, "custom");
  assert.deepEqual(
    Object.values(first.api.getState().tracks).map(({ volume }) => volume),
    [0.6, 0.6, 0.6],
  );
  await first.api.setPreset("friendly", "sukuna");
  await first.api.setPreset("enemy", "gojo");
  await first.api.setVolume("friendly", 0.8);
  await first.api.setVolume("enemy", 0.7);
  await first.api.setVolume("loop", 0.2);
  await first.api.preview("friendly");
  assert.equal(await first.calls[0].blob.text(), "enemy");
  assert.equal(first.audios[0].volume, 0.8);
  await first.api.setVolume("friendly", 0.9, { persist: false });
  assert.equal(first.audios[0].volume, 0.9);
  await first.api.setVolume("enemy", 0.65);
  assert.equal(first.audios[0].volume, 0.9);
  first.api.destroy();

  const second = audioHarness(createMatchAudioStore(indexedDB));
  try {
    await second.api.ready;
    assert.equal(second.api.getState().tracks.friendly.name, "宿傩");
    assert.equal(second.api.getState().tracks.enemy.name, "五条悟");
    assert.deepEqual(
      Object.values(second.api.getState().tracks).map(({ volume }) => volume),
      [0.8, 0.65, 0.2],
    );
    await second.api.preview("enemy");
    assert.equal(await second.calls[0].blob.text(), "friendly");
    await second.api.setPreset("friendly", "custom");
    assert.equal(
      second.api.getState().tracks.friendly.customName,
      "旧开场.wav",
    );
    await second.api.preview("friendly");
    assert.equal(await second.calls[1].blob.text(), "custom");
    await second.api.setPreset("enemy", "custom");
    assert.throws(() => second.api.preview("enemy"), /选择自定义/);
    second.hooks.start("enemy");
    await flush();
    assert.equal(await second.calls[2].blob.text(), "enemy");
    assert.equal(second.audios[2].volume, 0.65);
    second.audios[2].onended();
    await flush();
    assert.equal(second.audios[2].volume, 0.2);
  } finally {
    second.api.destroy();
  }
});

test("blocked autoplay reports that a gesture is needed, and stops if the match ends first", async () => {
  const { api, hooks, block, calls, audios } = audioHarness();
  try {
    await api.ready;
    block();
    hooks.start("friendly");
    await flush();
    assert.equal(api.getState().phase, "blocked");
    hooks.stop();
    assert.equal(api.getState().phase, "idle");
    assert.equal(audios[0].paused, true);
    assert.equal(calls.length, 1);
  } finally {
    api.destroy();
  }
});
