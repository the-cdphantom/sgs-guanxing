import test from "node:test";
import assert from "node:assert/strict";
import { unzipSync } from "fflate";
import {
  imageCategories,
  imageCells,
  imageNotes,
  wrapImageText,
  layoutImagePages,
  exportActivityImages,
} from "../src/image-export.mjs";

const row = (id, extra = {}) => ({
  id,
  name: `累计消费${id}元宝`,
  category: "消费",
  table: "TaskConf",
  file: "TaskConfig.sgs",
  condition: `累计消费${id}元宝`,
  description: "",
  row: {},
  references: [{ path: "TaskReward[0].ItemID", name: "测试奖励", num: 5 }],
  startRaw: "2026-10-01 00:00:00",
  endRaw: "2026-10-10 23:59:59",
  limit: "每日1次",
  status: "进行中",
  verification: { status: "描述有差异", detail: "实际奖励请对照道具列" },
  ...extra,
});
const group = (category, entries) => ({
  category,
  name: category + "有礼",
  entries,
});
const report = {
  generatedAt: "2026-10-09T18:00:00Z",
  officialFetchedAt: "2026-10-09T17:00:00Z",
  period: {
    current: {
      startRaw: "2026-10-01",
      endRaw: "2026-10-10",
      url: "https://x.sanguosha.com/news/example.html",
    },
    nextStart: Date.parse("2026-10-11T00:00:00+08:00"),
    nextEnd: Date.parse("2026-10-17T23:59:59+08:00"),
    message: "候选窗口不是正式活动周期",
  },
  officialWarning: "官网更新失败，使用缓存",
  activityGroups: {
    ongoing: [
      group("消费", [row(1)]),
      group("充值", [row(2)]),
      group("消费", [row(3)]),
    ],
    upcoming: [group("纳贤", [row(4)])],
  },
};
const measure = (s) => [...s].length * 18;

test("图片范围按完整类别归并，当前与下期隔离，空类别与不支持范围处理", () => {
  assert.deepEqual(
    imageCategories(report, "ongoing").map((c) => [
      c.category,
      c.groups.length,
    ]),
    [
      ["消费", 2],
      ["充值", 1],
    ],
  );
  assert.equal(
    imageCategories(report, "ongoing", "消费")[0].groups.flatMap(
      (g) => g.entries,
    ).length,
    2,
  );
  assert.deepEqual(
    imageCategories(report, "upcoming").map((c) => c.category),
    ["纳贤"],
  );
  assert.deepEqual(imageCategories(report, "ongoing", "纳贤"), []);
  assert.throws(() => imageCategories(report, "diff"), /请选择/);
});

test("图片隐藏配置来源，保留奖励数量、自选、奖池范围、核对差异与次数，候选和缓存提示不丢失", () => {
  const cells = imageCells(
    row(1, {
      rewardPools: [{ id: 7, items: [{ name: "武将", min: 1, max: 2 }] }],
    }),
  );
  assert.match(cells[2], /测试奖励 × 5/);
  assert.match(cells[2], /非概率推算.*武将 × 1–2/);
  assert.match(cells[4], /描述有差异.*\n实际奖励/);
  assert.match(cells[3], /每日1次/);
  assert.equal(cells[0], "累计消费1元宝");
  assert.doesNotMatch(cells.join("\n"), /来源：|TaskConfig\.sgs|TaskConf/);
  assert.match(imageNotes(report, "upcoming").join("\n"), /下期候选.*正式公告/);
  assert.match(imageNotes(report, "ongoing").join("\n"), /官网更新失败/);
  for (const scope of ["ongoing", "upcoming"]) {
    assert.doesNotMatch(imageNotes(report, scope).join("\n"), /保底配置/);
    const notes = imageNotes({ ...report, configFallback: true, source: "https://web.sanguosha.com/?token=x" }, scope);
    assert.ok(notes.includes("本次使用官网保底配置"));
    assert.doesNotMatch(notes.join("\n"), /token|web\.sanguosha/);
  }
});

test("长表分页逐行保留；单条超长奖励跨页无遗漏并重复表头", () => {
  const entries = Array.from({ length: 60 }, (_, i) => row(i));
  const pages = layoutImagePages([group("消费", entries)], measure, 290);
  assert.ok(pages.length > 1);
  assert.equal(
    pages.flatMap((p) => p.blocks).filter((b) => b.type === "row").length,
    entries.length,
  );
  for (const p of pages) {
    assert.ok(p.height <= 2200);
    assert.equal(p.blocks[0].type, "heading");
    assert.ok(p.blocks.every((b) => b.y + b.height <= p.height - 74));
  }
  const long = row(100, { description: "奖励内容不截断".repeat(3000) });
  const split = layoutImagePages([group("消费", [long])], measure, 290);
  assert.ok(split.length > 2);
  const restored = split
    .flatMap((p) =>
      p.blocks.filter((b) => b.type === "row").flatMap((b) => b.cells[1]),
    )
    .join("");
  assert.equal(restored, imageCells(long)[1].replace(/\n/g, ""));
  assert.ok(
    split.slice(1).every((p) => p.blocks[0].title.join("").includes("续")),
  );
  assert.deepEqual(wrapImageText("甲乙丙\n丁😀", 36, measure), [
    "甲乙",
    "丙",
    "丁😀",
  ]);
});

test("单类别 PNG、多页和全部 ZIP 文件完整，文件名采用北京时间，失败不输出空下载", async () => {
  const ctx = {
    font: "",
    measureText: (s) => ({ width: measure(s) }),
    scale() {},
    fillRect() {},
    fillText() {},
    strokeRect() {},
  };
  const canvas = {
    getContext: () => ctx,
    toBlob: (cb) => cb(new Blob([new Uint8Array([137, 80, 78, 71])])),
  };
  const doc = {
    createElement: () => canvas,
    fonts: { ready: Promise.resolve() },
  };
  const single = await exportActivityImages(report, {
    scope: "ongoing",
    category: "充值",
    document: doc,
  });
  assert.equal(single.type, "image/png");
  assert.match(single.name, /2026-10-10-.*充值-01.png$/);
  assert.doesNotMatch(single.name, /[\\/:]/);
  const all = await exportActivityImages(report, {
    scope: "ongoing",
    document: doc,
  });
  assert.equal(all.categoryCount, 2);
  assert.equal(Object.keys(unzipSync(all.bytes)).length, all.imageCount);
  assert.equal(canvas.width, 0);
  const multi = await exportActivityImages(
    {
      ...report,
      activityGroups: {
        ongoing: [
          group(
            "消费",
            Array.from({ length: 80 }, (_, i) => row(i)),
          ),
        ],
      },
    },
    { scope: "ongoing", category: "消费", document: doc },
  );
  assert.equal(multi.type, "application/zip");
  assert.ok(multi.imageCount > 1);
  await assert.rejects(
    exportActivityImages(report, {
      scope: "upcoming",
      category: "消费",
      document: doc,
    }),
    /暂无/,
  );
  canvas.toBlob = (cb) => cb(null);
  await assert.rejects(
    exportActivityImages(report, {
      scope: "ongoing",
      category: "充值",
      document: doc,
    }),
    /PNG 失败/,
  );
  assert.equal(canvas.height, 0);
});
