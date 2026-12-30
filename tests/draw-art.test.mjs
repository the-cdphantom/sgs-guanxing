import test from "node:test";
import assert from "node:assert/strict";
import { createDrawArt } from "../src/ui/draw-art.mjs";

test("图鉴最多四个并行请求，收起时取消排队与在途请求，可重新加载", async () => {
  const requests = [];
  const win = {
    setTimeout, clearTimeout,
    URL: { createObjectURL() {}, revokeObjectURL() {} },
    fetch(url, { signal }) {
      requests.push({ url, signal });
      return new Promise((resolve, reject) => {
        signal.addEventListener("abort", () => reject(Error("aborted")), { once: true });
      });
    },
  };
  const art = createDrawArt({ defaultView: win });
  const path = i => `res/assets/runtime/item/80x80/test${i}.png`;
  try {
    const jobs = Array.from({ length: 14 }, (_, i) => art.load(path(i)));
    assert.equal(requests.length, 4);
    art.suspend();
    assert.deepEqual(await Promise.all(jobs), Array(14).fill(null));
    assert.equal(requests.length, 4);
    assert.ok(requests.every(request => request.signal.aborted));
    win.fetch = async () => ({ ok: false });
    assert.equal(await art.load(path(0)), null);
  } finally {
    art.destroy();
  }
});
