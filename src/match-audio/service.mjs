import { observeMatchAudio } from "./match.mjs";
import { createMatchAudioStore } from "./store.mjs";

export const MATCH_AUDIO_SLOTS = ["friendly", "enemy", "loop"];
export const MATCH_AUDIO_MAX_BYTES = 64 * 1024 * 1024;
const defaultPresets = { friendly: "gojo", enemy: "sukuna", loop: "yuai" };
const presets = {
  gojo: { name: "五条悟", asset: "friendly" },
  sukuna: { name: "宿傩", asset: "enemy" },
  yuai: { name: "雨爱", asset: "loop" },
};
const optionsFor = (slot) =>
  slot === "loop" ? ["yuai", "custom"] : ["gojo", "sukuna", "custom"];
const validVolume = (value) =>
  Number.isFinite(value) && value >= 0 && value <= 1;
const mediaTypes = { wav: "audio/wav", mp3: "audio/mpeg", ogg: "audio/ogg" };

async function toTrack(win, file) {
  if (
    !file ||
    !Number.isSafeInteger(file.size) ||
    file.size < 12 ||
    file.size > MATCH_AUDIO_MAX_BYTES
  )
    throw new Error("请选择不超过 64 MB 的音频文件");
  const ext = file.name?.split(".").at(-1)?.toLowerCase();
  if (!Object.hasOwn(mediaTypes, ext))
    throw new Error("只支持 WAV、MP3、OGG 格式的音频");
  const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const header = String.fromCharCode(...bytes);
  const valid =
    ext === "wav"
      ? /^(?:RIFF|RF64)....WAVE/s.test(header)
      : ext === "ogg"
        ? header.startsWith("OggS")
        : header.startsWith("ID3") ||
          (bytes[0] === 255 && (bytes[1] & 224) === 224);
  if (!valid) throw new Error("这个文件不是有效的音频，换一个 WAV、MP3 或 OGG 试试");
  return {
    name: file.name.slice(0, 160),
    blob: new win.Blob([file], { type: mediaTypes[ext] }),
  };
}

export function createMatchAudio({
  win,
  page = win,
  interactionDocument = win.document,
  defaults,
  store = createMatchAudioStore(win.indexedDB),
  observe = observeMatchAudio,
  makeAudio = () => win.document.createElement("audio"),
}) {
  let enabled = true,
    destroyed = false,
    phase = "idle";
  let error = null,
    active = null,
    match = null,
    queue = Promise.resolve();
  const settings = new Map();
  const volumes = { friendly: 0.5, enemy: 0.5, loop: 0.5 };
  const editedVolumes = new Set();
  const decodedDefaults = new Map();
  const selectPreset = (slot) =>
    settings.get(slot)?.preset ?? defaultPresets[slot];
  const listeners = new Set();
  const targets = [...new Set([win.document, interactionDocument])];
  const state = () => ({
    enabled,
    // Compatibility for the previous settings panel during the page migration.
    volume: volumes.friendly,
    phase,
    error,
    tracks: Object.fromEntries(
      MATCH_AUDIO_SLOTS.map((slot) => {
        const preset = selectPreset(slot);
        const customName = settings.get(slot)?.name ?? null;
        return [
          slot,
          {
            name:
              preset === "custom"
                ? (customName ?? "尚未选择文件")
                : presets[preset].name,
            custom: preset === "custom",
            customName,
            preset,
            volume: volumes[slot],
            options: optionsFor(slot).map((value) => ({
              value,
              label: value === "custom" ? "自定义" : presets[value].name,
            })),
          },
        ];
      }),
    ),
  });
  function emit() {
    const value = state();
    for (const fn of listeners) {
      try {
        fn(value);
      } catch {}
    }
  }

  const ready = Promise.resolve()
    .then(() => store.read())
    .then((rows) => {
      if (destroyed) return;
      const legacy = rows.find(({ key }) => key === "volume")?.value;
      for (const { key, value } of rows) {
        if (key === "enabled" && typeof value === "boolean") enabled = value;
      }
      for (const slot of MATCH_AUDIO_SLOTS) {
        const old = rows.find(({ key }) => key === slot)?.value;
        const volume = rows.find(({ key }) => key === "volume:" + slot)?.value;
        if (!editedVolumes.has(slot)) {
          if (validVolume(volume)) volumes[slot] = volume;
          else if (validVolume(legacy)) volumes[slot] = legacy;
        }
        if (old) {
          const preset = optionsFor(slot).includes(old.preset)
            ? old.preset
            : old.blob
              ? "custom"
              : defaultPresets[slot];
          settings.set(slot, { ...old, preset });
        }
      }
    })
    .catch(() => {
      error = "没读到上次保存的音效设置，这次先用默认音效";
    })
    .finally(emit);
  queue = ready;

  function resetPlayback() {
    const current = active;
    active = null;
    if (current) {
      current.audio.onended = null;
      current.audio.onerror = null;
      current.audio.pause();
      current.audio.removeAttribute("src");
      current.audio.load();
      if (current.url) win.URL.revokeObjectURL(current.url);
    }
    phase = "idle";
  }

  function finishMatch() {
    match = null;
    if (active?.kind === "match") {
      resetPlayback();
      emit();
    }
  }

  function rejectPlayback(current, failure) {
    if (active !== current) return;
    if (failure?.name === "NotAllowedError" && current.kind === "match") {
      phase = "blocked";
    } else {
      resetPlayback();
      error =
        failure?.name === "NotAllowedError"
          ? "浏览器需要先点击页面才能播放音效"
          : "音效播放失败，请更换文件或恢复默认";
    }
    emit();
  }

  function play(current) {
    if (current.playing) return;
    const url = current.url;
    current.playing = true;
    try {
      return Promise.resolve(current.audio.play())
        .then(
          () => {
            if (active !== current || current.url !== url) return;
            phase = current.kind === "preview" ? "preview" : current.slot;
            emit();
          },
          (failure) => {
            if (current.url === url) rejectPlayback(current, failure);
          },
        )
        .finally(() => {
          if (current.url === url) current.playing = false;
        });
    } catch (failure) {
      current.playing = false;
      rejectPlayback(current, failure);
    }
  }

  function defaultBlob(preset) {
    if (decodedDefaults.has(preset)) return decodedDefaults.get(preset);
    const asset = defaults[presets[preset].asset];
    if (!asset) throw new Error("此版本未附带这段音效，可选择本地音频");
    const binary = win.atob(typeof asset === "string" ? asset : asset.base64);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index++)
      bytes[index] = binary.charCodeAt(index);
    const blob = new win.Blob([bytes], {
      type: typeof asset === "string" ? "audio/mpeg" : asset.type,
    });
    decodedDefaults.set(preset, blob);
    return blob;
  }

  function trackBlob(slot, fallback) {
    let preset = selectPreset(slot);
    if (preset === "custom") {
      const customFile = settings.get(slot)?.blob;
      if (customFile) return customFile;
      if (!fallback) throw new Error("请先选择自定义音效文件");
      preset = defaultPresets[slot];
    }
    return defaultBlob(preset);
  }

  function switchTrack(current, slot) {
    if (current.url) win.URL.revokeObjectURL(current.url);
    current.slot = slot;
    current.playing = false;
    const blob = trackBlob(slot, current.kind === "match");
    current.url = win.URL.createObjectURL(blob);
    current.audio.loop = current.kind === "match" && slot === "loop";
    current.audio.volume = volumes[slot];
    current.audio.src = current.url;
    return play(current);
  }

  function begin(slot, kind) {
    resetPlayback();
    const current = { audio: makeAudio(), kind, url: null, playing: false };
    active = current;
    error = null;
    current.audio.onended = () => {
      if (active !== current) return;
      if (kind === "match" && current.slot !== "loop" && match) {
        try {
          switchTrack(current, "loop");
        } catch (failure) {
          rejectPlayback(current, failure);
        }
      } else {
        resetPlayback();
        emit();
      }
    };
    current.audio.onerror = () => rejectPlayback(current);
    try {
      return switchTrack(current, slot);
    } catch (failure) {
      rejectPlayback(current, failure);
    }
  }

  const stopObserving = observe({
    win,
    page,
    start(side) {
      const token = {};
      match = token;
      ready.then(() => {
        if (!destroyed && enabled && match === token) begin(side, "match");
      });
    },
    stop: finishMatch,
  });
  function retry(event) {
    if (event.isTrusted && phase === "blocked" && active?.kind === "match")
      play(active);
  }
  for (const target of targets) {
    target.addEventListener("pointerdown", retry, true);
    target.addEventListener("keydown", retry, true);
  }

  function change(fn) {
    const task = queue.then(async () => {
      if (destroyed) return;
      await fn();
      error = null;
      emit();
    });
    queue = task.catch(() => {
      error = "设置没存上，可能是浏览器空间不够或音频格式不对";
      emit();
    });
    return task;
  }
  function requireSlot(slot) {
    if (!MATCH_AUDIO_SLOTS.includes(slot)) throw new Error("未知音效位置");
  }
  return {
    ready,
    getState: state,
    subscribe(fn) {
      listeners.add(fn);
      fn(state());
      return () => listeners.delete(fn);
    },
    setEnabled(value) {
      if (typeof value !== "boolean")
        return Promise.reject(new TypeError("无效的音效设置"));
      return change(async () => {
        await store.write("enabled", value);
        enabled = value;
        if (!enabled) resetPlayback();
      });
    },
    setVolume(slot, value, { persist = true } = {}) {
      const slots = typeof slot === "number" ? MATCH_AUDIO_SLOTS : [slot];
      if (typeof slot === "number") value = slot;
      if (
        !slots.every((key) => MATCH_AUDIO_SLOTS.includes(key)) ||
        !validVolume(value)
      )
        return Promise.reject(new TypeError("音量须为 0 到 1"));
      if (destroyed) return Promise.resolve();
      for (const key of slots) {
        volumes[key] = value;
        editedVolumes.add(key);
      }
      if (active && slots.includes(active.slot)) active.audio.volume = value;
      emit();
      return persist
        ? change(async () => {
            for (const key of slots) {
              await store.write("volume:" + key, value);
            }
          })
        : Promise.resolve();
    },
    setPreset(slot, preset) {
      return change(async () => {
        requireSlot(slot);
        if (!optionsFor(slot).includes(preset)) throw new Error("未知音效选项");
        const next = { ...settings.get(slot), preset };
        await store.write(slot, next);
        settings.set(slot, next);
      });
    },
    setTrack(slot, file) {
      return change(async () => {
        requireSlot(slot);
        const track = { ...(await toTrack(win, file)), preset: "custom" };
        await store.write(slot, track);
        settings.set(slot, track);
      });
    },
    restoreTrack(slot) {
      return change(async () => {
        requireSlot(slot);
        await store.remove(slot);
        settings.delete(slot);
      });
    },
    preview(slot) {
      requireSlot(slot);
      if (destroyed || active?.kind === "match") return;
      if (selectPreset(slot) === "custom" && !settings.get(slot)?.blob)
        throw new Error("请先选择自定义音效文件");
      return begin(slot, "preview");
    },
    stopPreview() {
      if (active?.kind === "preview") {
        resetPlayback();
        emit();
      }
    },
    destroy() {
      destroyed = true;
      stopObserving();
      resetPlayback();
      listeners.clear();
      decodedDefaults.clear();
      for (const target of targets) {
        target.removeEventListener("pointerdown", retry, true);
        target.removeEventListener("keydown", retry, true);
      }
      queue.then(() => store.close());
    },
  };
}
