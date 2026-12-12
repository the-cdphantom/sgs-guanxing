import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { zipSync, strToU8 } from "fflate";
import { compute } from "../src/compute.mjs";
import { Store, unpack } from "../src/storage.mjs";
import { IDBFactory } from "fake-indexeddb";
const key = "https://web.sanguosha.com/10/pc/res/config/Config.sgs";
const archive = (name) =>
  zipSync(
    Object.fromEntries(
      Object.entries({
        "GameGeneralConfig.sgs": {
          GeneralConf: [{ GeneralID: 1, GeneralName: name }],
        },
        "Skills.sgs": { SpellDesc: [{ SpellId: 1, Name: "测试技能" }] },
        "GameItemConfig.sgs": { Items: [{ ItemID: 1, ItemName: "测试道具" }] },
      }).map(([k, v]) => [k, strToU8(JSON.stringify(v))]),
    ),
  );
test("后台扫描首次、变化、同哈希快速路径、历史和失败保护", async () => {
  const store = new Store(new IDBFactory()),
    wasm = await fs.readFile("vendor/leper/decrypt.wasm");
  try {
    const first = await compute(
      "scan",
      { key, bytes: archive("刘备") },
      { wasm },
    );
    let state = await store.commitPrepared(key, first.prepared, null);
    assert.equal(first.report.baseline, true);
    const second = await compute(
      "scan",
      { key, bytes: archive("关羽"), old: state },
      { wasm },
    );
    assert.equal(second.report.counts.modified, 1);
    state = await store.commitPrepared(key, second.prepared, state);
    assert.equal(state.history.length, 1);
    // No WASM is supplied: identical archives must skip decoding entirely.
    const same = await compute("scan", {
      key,
      bytes: archive("关羽"),
      old: state,
    });
    assert.equal(same.unchanged, true);
    assert.equal(same.report.baseline, false);
    assert.deepEqual(same.report.counts, { added: 0, modified: 0, removed: 0 });
    assert.equal(same.prepared.snapshot, null);
    state = await store.commitPrepared(key, same.prepared, state);
    assert.equal(unpack(state.lastChanges).counts.modified, 1);
    assert.equal(state.history.length, 1);
    const restored = await compute("restore", { old: state });
    assert.equal(restored.baseline, false);
    assert.equal(restored.hash, state.hash);
    await assert.rejects(
      compute(
        "scan",
        { key, bytes: new Uint8Array([0]), old: state },
        { wasm },
      ),
      /ZIP/,
    );
    assert.equal((await store.get("source:" + key)).hash, state.hash);
  } finally {
    store.close();
  }
});
