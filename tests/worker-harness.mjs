import { Worker } from "node:worker_threads";
export const workerPrelude = `const {parentPort}=require('node:worker_threads');global.self=globalThis;self.postMessage=data=>parentPort.postMessage(data);parentPort.on('message',data=>self.onmessage({data}));`;
export function installWorker(w, { now } = {}) {
  // Keep the main window and worker on the same fixture date. Real time would
  // expire dated announcement fixtures and fail unrelated UI checks.
  const clockPrelude = Number.isFinite(now)
    ? `globalThis.Date=class extends Date{constructor(...args){super(...(args.length?args:[${now}]))}static now(){return ${now}}};`
    : "";
  if (clockPrelude) w.eval(clockPrelude);
  const blobs = new Map(),
    instances = new Set();
  let created = 0;
  w.Blob = Blob;
  w.URL.createObjectURL = (blob) => {
    const id = "blob:test-" + blobs.size;
    blobs.set(id, blob);
    return id;
  };
  w.URL.revokeObjectURL = (id) => blobs.delete(id);
  w.Worker = class {
    constructor(url) {
      created++;
      instances.add(this);
      this.ready = blobs
        .get(url)
        .text()
        .then((code) => {
          if (this.stopped) return;
          this.worker = new Worker(workerPrelude + clockPrelude + code, { eval: true });
          this.worker.on("message", (data) => this.onmessage?.({ data }));
          this.worker.on("error", (error) => this.onerror?.(error));
        });
    }
    postMessage(data) {
      this.ready.then(() => this.worker?.postMessage(data));
    }
    terminate() {
      this.stopped = true;
      this.worker?.terminate();
      instances.delete(this);
    }
  };
  return {
    get created() {
      return created;
    },
    get active() {
      return instances.size;
    },
    dispose() {
      for (const worker of instances) worker.terminate();
    },
  };
}
