import manifest from "../../assets/2v2/manifest.json" with { type: "json" };
import workerSource from "stargazer-lineup-worker";
import { createSelectionAdapter } from "./selection.mjs";
import { unpackText } from "../embedded.mjs";

let decodedWorker;

export function createTwoVTwoService(win, page = win) {
  const selection = createSelectionAdapter(win.document, page);
  const pending = new Map();
  let worker,
    objectURL,
    sequence = 0,
    avatarListeners = 0,
    destroyed = false;
  const catalog = Object.freeze(manifest.names.slice());

  function release(reason = new Error("本次推荐已取消")) {
    worker?.terminate();
    worker = null;
    if (objectURL) win.URL.revokeObjectURL(objectURL);
    objectURL = null;
    for (const request of pending.values()) {
      win.clearTimeout(request.timer);
      request.reject(reason);
    }
    pending.clear();
  }

  function start() {
    if (worker) return;
    objectURL = win.URL.createObjectURL(
      new win.Blob([decodedWorker ??= unpackText(workerSource)], { type: "text/javascript" }),
    );
    worker = new win.Worker(objectURL);
    worker.onmessage = ({ data }) => {
      const request = pending.get(data.id);
      if (!request) return;
      pending.delete(data.id);
      win.clearTimeout(request.timer);
      if (data.error) request.reject(new Error(data.error));
      else request.resolve(data.result);
    };
    worker.onerror = () => release(new Error("2v2 推荐启动失败，请刷新页面试试"));
    worker.onmessageerror = () => release(new Error("2v2 推荐读取失败，请点刷新重试"));
  }

  function recommend(query) {
    return new Promise((resolve, reject) => {
      if (destroyed) {
        reject(new Error("组阵面板已关闭"));
        return;
      }
      try {
        start();
        const id = ++sequence;
        const timer = win.setTimeout(
          () => release(new Error("2v2 推荐算得太久了，请点刷新重试")),
          30000,
        );
        pending.set(id, { resolve, reject, timer });
        worker.postMessage({ id, query });
      } catch (error) {
        release(error);
        reject(error);
      }
    });
  }

  return {
    month: manifest.month,
    catalog,
    getSelection: selection.snapshot,
    subscribeSelection: selection.subscribe,
    subscribeAvatarLayout(listener) {
      avatarListeners++;
      let unsubscribe = selection.subscribeLayout(listener);
      return () => {
        if (!unsubscribe) return;
        unsubscribe();
        unsubscribe = null;
        avatarListeners--;
      };
    },
    recommend,
    async recommendAvatars({ round, revision, includeLow = false }) {
      const matches = (state) =>
        !destroyed &&
        state.active &&
        state.round === round &&
        state.revision === revision;
      const state = selection.snapshot();
      if (!matches(state) || state.readiness !== "ready" || !state.locks)
        return null;
      try {
        const result = await recommend({
          kind: "avatars",
          ...state,
          includeLow,
        });
        return matches(selection.snapshot()) ? result : null;
      } catch (error) {
        if (!matches(selection.snapshot())) return null;
        throw error;
      }
    },
    captureSample: selection.captureSample,
    downloadSample() {
      const sample = selection.captureSample();
      const blob = new win.Blob([JSON.stringify(sample, null, 2)], {
        type: "application/json",
      });
      const url = win.URL.createObjectURL(blob);
      const link = win.document.createElement("a");
      link.href = url;
      link.download = "观星问计-2v2选将采样.json";
      try {
        link.click();
      } finally {
        win.setTimeout(() => win.URL.revokeObjectURL(url), 1000);
      }
      return sample.status;
    },
    release() {
      if (!avatarListeners || !selection.snapshot().active) release();
    },
    destroy() {
      destroyed = true;
      selection.destroy();
      release();
    },
  };
}
