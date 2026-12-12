import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_SETTINGS, createScanSchedule } from "../src/scan-schedule.mjs";
function clock() {
  let now = 0,
    id = 0;
  const jobs = new Map(),
    events = new Map(),
    docEvents = new Map();
  const w = {
    document: {
      hidden: false,
      readyState: "loading",
      addEventListener: (t, fn) => docEvents.set(t, fn),
      removeEventListener: (t) => docEvents.delete(t),
    },
    addEventListener: (t, fn) => events.set(t, fn),
    removeEventListener: (t) => events.delete(t),
    setTimeout: (fn, ms) => {
      jobs.set(++id, { fn, at: now + ms });
      return id;
    },
    clearTimeout: (i) => jobs.delete(i),
    setInterval: (fn, ms) => {
      jobs.set(++id, { fn, at: now + ms, repeat: ms });
      return id;
    },
    clearInterval: (i) => jobs.delete(i),
  };
  return {
    w,
    load() {
      w.document.readyState = "complete";
      events.get("load")?.();
    },
    visible() {
      w.document.hidden = false;
      docEvents.get("visibilitychange")?.();
    },
    tick(ms) {
      const end = now + ms;
      while (true) {
        const next = [...jobs]
          .filter(([, j]) => j.at <= end)
          .sort((a, b) => a[1].at - b[1].at)[0];
        if (!next) break;
        const [i, j] = next;
        now = j.at;
        if (j.repeat) j.at += j.repeat;
        else jobs.delete(i);
        j.fn();
      }
      now = end;
    },
  };
}
test("旧设置升级默认不启动扫描；定时扫描独立运行", () => {
  const c = clock();
  let runs = 0;
  const s = createScanSchedule(c.w, () => runs++);
  s.start({ ...DEFAULT_SETTINGS, auto: true, minutes: 5 });
  c.load();
  c.tick(30000);
  assert.equal(runs, 0);
  c.tick(270000);
  assert.equal(runs, 1);
  s.dispose();
});
test("启动开关等待 load 后 30 秒，隐藏页恢复后仅运行一次，不依赖定时开关", () => {
  const c = clock();
  let runs = 0;
  const s = createScanSchedule(c.w, () => runs++);
  s.start({ ...DEFAULT_SETTINGS, auto: false, scanOnOpen: true });
  c.tick(60000);
  assert.equal(runs, 0);
  c.load();
  c.tick(29999);
  assert.equal(runs, 0);
  c.w.document.hidden = true;
  c.tick(1);
  assert.equal(runs, 0);
  c.visible();
  assert.equal(runs, 1);
  c.visible();
  c.tick(60000);
  assert.equal(runs, 1);
  s.dispose();
});
test("手动扫描和关闭开关取消尚未执行的启动任务；保存设置不重新触发启动任务", () => {
  for (const cancel of ["manual", "setting"]) {
    const c = clock();
    let runs = 0;
    const s = createScanSchedule(c.w, () => runs++);
    s.start({ ...DEFAULT_SETTINGS, scanOnOpen: true, auto: false });
    c.load();
    if (cancel === "manual") s.cancelStartup();
    else s.update({ ...DEFAULT_SETTINGS, scanOnOpen: false, auto: false });
    c.tick(30000);
    assert.equal(runs, 0);
    s.update({ ...DEFAULT_SETTINGS, scanOnOpen: true, auto: false });
    c.tick(30000);
    assert.equal(runs, 0);
    s.dispose();
  }
});
