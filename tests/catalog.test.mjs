import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { JSDOM } from "jsdom";
import official from "./fixtures/october.mjs";
import { announcementEntries, sectionCategory } from "../src/catalog.mjs";
import { selectPeriod, parseAnnouncement } from "../src/official.mjs";
import { buildReport, reportMarkdown } from "../src/core.mjs";
import { activityTables } from "../src/report.mjs";
import { imageCells } from "../src/image-export.mjs";
import { rewardGroups } from "../src/events.mjs";
const now = Date.parse("2026-10-10T10:00:00Z");
const rows = () => announcementEntries(selectPeriod(official, now), now);
test("返场累计奖励不误列为消耗道具", () => {
  const rewards = rewardGroups({
    table: "NewDrawActivityConf",
    row: { AccumulateConsumeReward: [{ OpenTimes: 160, ItemID: 2 }] },
    references: [
      { path: "ConsumeItemInfo.ItemID", name: "金秋夺宝券", num: 5 },
      {
        path: "AccumulateConsumeReward[0].ItemID",
        name: "金秋传说自选宝箱",
        num: 1,
      },
    ],
  });
  assert.equal(
    rewards.find((g) => g.label === "消耗 / 币种").text,
    "金秋夺宝券 × 5",
  );
  assert.equal(
    rewards.find((g) => g.label === "累计奖励 160 次").text,
    "金秋传说自选宝箱 × 1",
  );
});

test("商城钜惠补齐真实商品、元宝类型与每日限购，兑换商店不混入", () => {
  const shop = rows().filter((r) => r.category === "活动商店");
  assert.equal(shop.length, 54);
  for (const [name, price, limit] of [
    ["金秋武将礼包", "7000元宝", "每日限购买2次"],
    ["天赐好签礼包", "1001通用元宝", "限购买1次"],
    ["纳贤组合礼包", "12888通用元宝", "限购买2次"],
    ["每日特惠礼包", "1888元宝", "每日限购买1次"],
    ["万年公主礼包", "6000通用元宝", "限购买1次"],
  ]) {
    const r = shop.find((r) => r.name === name);
    assert.ok(r, name);
    assert.equal(r.commerce.price, price);
    assert.equal(r.limit, limit);
    assert.equal(r.verification.status, "公告记录");
    assert.ok(!imageCells(r).join(" ").includes("TaskConf"));
  }
  for (const s of official.articles[0].sections.filter((s) =>
    /祈福兑换|珍宝商店/.test(s.name),
  )) {
    assert.notEqual(sectionCategory(s), "活动商店");
    assert.ok(!shop.some((r) => r.group === s.name));
  }
  assert.ok(shop.some((r) => r.name === "月满祈福礼包"));
  assert.ok(shop.some((r) => r.group === "皮肤特惠直购"));
});

test("皮肤返场包含80/160/240档、完整自选清单和公示奖池，新品夺宝分开", () => {
  const returns = rows().filter((r) => r.category === "皮肤返场");
  for (const amount of [80, 160, 240])
    assert.ok(returns.some((r) => r.condition.includes(String(amount))));
  const choice = returns.find((r) => r.name === "金秋传说自选宝箱");
  assert.match(choice.catalogRewards[0].text, /祈天兴汉\*杨彪/);
  assert.match(choice.catalogRewards[0].text, /仲氏孤忠\*袁胤/);
  assert.match(choice.catalogRewards[0].text, /皮肤包\*5/);
  assert.equal(choice.limit, "任选 1 项");
  const pool = returns.find((r) => r.condition === "官网公示奖池");
  assert.match(pool.catalogRewards[0].text, /金秋传说自选宝箱：0\.50%/);
  assert.notEqual(
    sectionCategory({
      major: "新品皮肤",
      name: "徐妏传说",
      category: "皮肤夺宝",
    }),
    "皮肤返场",
  );
});

test("没有有效公告不编造商品，已过期记录不出现在当期，下期按其公告隔离", () => {
  assert.deepEqual(
    announcementEntries(selectPeriod(official, Date.parse("2026-11-01")), now),
    [],
  );
  const current = structuredClone(official.articles[0]);
  const next = structuredClone(current);
  const offset = 10 * 86400000;
  next.url += "-next";
  next.start += offset;
  next.end += offset;
  next.sections = [next.sections.find((s) => s.name === "限时商品")];
  next.sections[0].start += offset;
  next.sections[0].end += offset;
  next.sections[0].tables[0].rows = [
    ["下期测试商品", "限购买1次。购买后可获得测试道具*2。", "99元宝"],
  ];
  current.sections.push({
    ...current.sections.find((s) => s.name === "限时商品"),
    name: "过期商品",
    end: now - 1,
  });
  const period = selectPeriod({ articles: [current, next] }, now);
  const onlyNext = selectPeriod({ articles: [next] }, now);
  assert.equal(onlyNext.current, null);
  assert.equal(onlyNext.nextStart, next.start);
  assert.deepEqual(announcementEntries(onlyNext, now).map(e => e.name), ["下期测试商品"]);
  const entries = announcementEntries(period, now);
  assert.ok(!entries.some((r) => r.group === "过期商品"));
  assert.equal(entries.filter((r) => r.start > period.current.end).length, 1);
  assert.equal(
    entries.find((r) => r.name === "下期测试商品").status,
    "下期公告条目",
  );
});

test("实际公告重新解析保留商城层级和皮肤自选段，报告和图片包含同一内容", () => {
  const doc = new JSDOM(
    fs.readFileSync(
      new URL("./fixtures/official-current.html", import.meta.url),
      "utf8",
    ),
  );
  const parsed = parseAnnouncement(
    doc.window.document,
    official.articles[0].url,
  );
  assert.equal(
    parsed.sections.find((s) => s.name === "限时商品").major,
    "钜惠商城",
  );
  assert.equal(
    parsed.sections.find((s) => s.name === "精品返场").notes.length,
    1,
  );
  const report = buildReport(
    null,
    {
      schema: 2,
      source: "https://example.com/Config.sgs",
      hash: "a",
      capturedAt: new Date(now).toISOString(),
      tables: { "TaskConfig.sgs": { TaskConf: [] } },
    },
    { now, official: { articles: [parsed] } },
  );
  const html = activityTables(report.activityGroups.ongoing);
  assert.match(html, /售价 \/ 币种/);
  assert.match(html, /12888通用元宝/);
  assert.match(html, /金秋传说自选宝箱/);
  assert.match(reportMarkdown(report), /仲氏孤忠/);
  assert.match(
    imageCells(report.ongoing.find((r) => r.name === "天赐好签礼包")).join(" "),
    /1001通用元宝/,
  );
  doc.window.close();
});

test("客户端返场夺宝按推荐标签识别；祈福和珍宝客户端条目各自保留", () => {
  const start = "2026-10-01 00:00:00",
    end = "2026-10-10 23:59:59";
  const snapshot = {
    schema: 2,
    source: "https://example.com/Config.sgs",
    hash: "a",
    capturedAt: new Date(now).toISOString(),
    tables: {
      "HolidayActivityConfig.sgs": {
        HolidaySecondTabConf: [
          {
            ConfID: 2922,
            SecondTabName: "返场夺宝",
            ActivityType: 33,
            ActParam: [315],
            StartTimeStr: start,
            EndTimeStr: end,
          },
        ],
      },
      "NewDrawActivityConfig.sgs": {
        NewDrawActivityConf: [
          { ConfID: 315, StartTimeStr: start, EndTimeStr: end, OwnItemID: 100 },
        ],
      },
      "GameItemConfig.sgs": {
        Items: [{ ItemID: 100, ItemName: "曼舞轻歌*侯昭宁" }],
      },
      "TaskConfig.sgs": {
        TaskConf: [
          {
            TaskID: 1,
            TaskName: "祈福有礼",
            TaskStartTimeStr: start,
            TaskFinishEndTimeStr: end,
          },
        ],
      },
      "ActivityOpenChestConfig.sgs": {
        ActivityOpenChestBConf: [
          { ConfID: 2, BoxName: "珍宝", StartTimeStr: start, EndTimeStr: end },
        ],
      },
    },
  };
  const r = buildReport(null, snapshot, { now, official });
  assert.equal(
    r.activityGroups.ongoing.find((g) =>
      g.entries.some((e) => e.table === "NewDrawActivityConf"),
    ).category,
    "皮肤返场",
  );
  assert.equal(
    r.activityGroups.ongoing.find((g) => g.name === "祈福有礼").category,
    "祈福",
  );
  assert.equal(
    r.ongoing.find((e) => e.table === "ActivityOpenChestBConf").category,
    "珍宝",
  );
});
