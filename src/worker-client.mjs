import workerCode from "stargazer-worker";
import { unpackText } from "./embedded.mjs";

let source;

// One worker per job. Keep archive decoding off the game thread.
export function runCompute(type, data, onProgress = () => {}, { signal } = {}) {
  return new Promise((resolve, reject) => {
    let worker,
      url,
      timer,
      finished = false;
    function finish(error, result) {
      if (finished) return;
      finished = true;
      signal?.removeEventListener("abort", abort);
      clearTimeout(timer);
      worker?.terminate();
      if (url) URL.revokeObjectURL(url);
      if (error) reject(new Error("后台处理失败（未改动原基线）：" + error));
      else resolve(result);
    }
    const abort = () => finish("任务已取消");
    if (signal?.aborted) return abort();
    signal?.addEventListener("abort", abort, { once: true });
    try {
      url = URL.createObjectURL(
        new Blob([source ??= unpackText(workerCode)], { type: "text/javascript" }),
      );
      worker = new Worker(url);
      worker.onmessage = ({ data: message }) => {
        if (message.progress) onProgress(message.progress);
        else finish(message.error, message.result);
      };
      worker.onerror = () =>
        finish("当前页面无法运行后台线程；请检查浏览器是否允许 Worker");
      worker.onmessageerror = () => finish("后台数据传输失败");
      timer = setTimeout(() => finish("计算超时，请稍后重试"), 120000);
      worker.postMessage({ type, data });
    } catch (error) {
      finish(error.message);
    }
  });
}

export const workerState = (old) =>
  old
    ? { hash: old.hash, at: old.at, snapshot: old.snapshot, report: old.report }
    : null;
