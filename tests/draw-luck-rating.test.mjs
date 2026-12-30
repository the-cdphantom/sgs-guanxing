import test from "node:test";
import assert from "node:assert/strict";
import {
  buildPeriodDrawSummary,
  canShareSinglePool,
  DEFAULT_SHARE_THEME,
  DEFAULT_TITLE_PACK,
  listActivityPeriods,
  periodShareChoices,
  MAX_SHARE_NAME_LENGTH,
  normalizeShareName,
  normalizeShareOptions,
  rateSinglePool,
  selectPoolsForPeriod,
  SHARE_BRAND_FOOTER,
  SHAREABLE_SINGLE_POOL_CATEGORIES,
  TITLE_PACKS,
} from "../src/draw-ledger/luck-rating.mjs";

const PERIOD_DEC_A = {
  periodStart: Date.parse("2026-12-03T00:00:00+08:00"),
  periodEnd: Date.parse("2026-12-14T23:59:59+08:00"),
};
const PERIOD_DEC_PRAY = {
  periodStart: Date.parse("2026-12-05T00:00:00+08:00"),
  periodEnd: Date.parse("2026-12-14T23:59:59+08:00"),
};

function makePool(overrides = {}) {
  return {
    key: "recruit:1001:1001:1",
    family: "recruit",
    activityId: 1001,
    configId: 1001,
    name: "招贤纳士 · 谋许攸",
    ...PERIOD_DEC_A,
    totalDraws: 10,
    batchCount: 1,
    firstAt: PERIOD_DEC_A.periodStart + 1000,
    lastAt: PERIOD_DEC_A.periodStart + 5000,
    keyRules: { prizes: [2001] },
    ...overrides,
  };
}

test("两套称号文案、默认浅色主题与底栏落款精确符合定稿", () => {
  assert.equal(DEFAULT_SHARE_THEME, "light");
  assert.equal(DEFAULT_TITLE_PACK, "classic");
  assert.equal(SHARE_BRAND_FOOTER, "观星问计·作者CDphantom");
  assert.deepEqual(SHAREABLE_SINGLE_POOL_CATEGORIES, [
    "recruit",
    "pray",
    "skin",
    "jade-box",
  ]);

  assert.deepEqual(
    ["S", "A", "B", "C", "D", "E"].map((t) => TITLE_PACKS.classic.tiers[t].title),
    ["天命欧皇", "星宿眷顾", "小有欧气", "稳健发挥", "保底战神", "非气护体"],
  );
  assert.deepEqual(
    ["S", "A", "B", "C", "D", "E"].map((t) => TITLE_PACKS.empire.tiers[t].title),
    [
      "恭喜爹可以称帝了",
      "狗托可是帝王之征啊",
      "二者为主公道喜",
      "竟然不狗托！",
      "败兵必哀",
      "哀兵必胜！",
    ],
  );

  const defaults = normalizeShareOptions();
  assert.equal(defaults.theme, "light");
  assert.equal(defaults.titlePack, "classic");
  assert.equal(defaults.customName, "");
  assert.equal(defaults.hideDetails, true);
});

test("自定义名字归一化：去控制符与空白、按码点截断、空值隐藏", () => {
  assert.equal(normalizeShareName(null), "");
  assert.equal(normalizeShareName(undefined), "");
  assert.equal(normalizeShareName("   \t\r\n\u200b  "), "");
  assert.equal(normalizeShareName("  主公\n\t爱吃瓜\u200d "), "主公 爱吃瓜");
  assert.equal(normalizeShareName("一二三四五六七八九十甲乙丙丁戊己庚辛"), "一二三四五六七八九十甲乙丙丁戊己");
  assert.equal(Array.from(normalizeShareName("一二三四五六七八九十甲乙丙丁戊己庚辛")).length, MAX_SHARE_NAME_LENGTH);

  // Surrogate-pair emoji safety: must not produce broken half-surrogates
  const withEmoji = "😀".repeat(20);
  const clipped = normalizeShareName(withEmoji);
  assert.equal(Array.from(clipped).length, MAX_SHARE_NAME_LENGTH);
  assert.equal(clipped, "😀".repeat(MAX_SHARE_NAME_LENGTH));

  const detail = {
    pool: makePool({ totalDraws: 6 }),
    batches: [{ id: "b1", firstDraw: 1, lastDraw: 6, count: 6, items: [] }],
    keyHits: [{ id: 2001, name: "谋许攸", quantity: 1, exact: true, firstDraw: 6, lastDraw: 6 }],
  };
  const noName = rateSinglePool(detail, { customName: "   " });
  assert.equal(noName.customName, "");
  assert.equal(noName.playerHeading, "");
  assert.equal(noName.brandFooter, "观星问计·作者CDphantom");

  const withName = rateSinglePool(detail, { customName: "  CDphantom  ", titlePack: "empire" });
  assert.equal(withName.customName, "CDphantom");
  assert.equal(withName.playerHeading, "CDphantom · 抽卡战绩");
  assert.equal(withName.title, "恭喜爹可以称帝了");
  assert.equal(withName.seal, "称帝");
  assert.equal(withName.theme, "light");
});

test("单池欧非分享仅限纳贤、祈福、锦绣、宝玉盒子四类，拦截其余池并给出引导", () => {
  assert.equal(canShareSinglePool(makePool({ family: "recruit" })).eligible, true);
  assert.equal(canShareSinglePool(makePool({ family: "chest", category: "recruit" })).eligible, true);
  assert.equal(canShareSinglePool(makePool({ family: "pray", keyRules: { prizes: [3001], loveKnotId: 740192 } })).eligible, true);
  assert.equal(canShareSinglePool(makePool({ family: "skin", keyRules: { prizes: [4001] } })).eligible, true);
  assert.equal(canShareSinglePool(makePool({ family: "jade-box", keyRules: { prizes: [760770, 761550, 5001] } })).eligible, true);

  for (const blocked of [
    makePool({ family: "general-ticket", month: "2026-12", periodStart: null, periodEnd: null }),
    makePool({ family: "general-star", category: "general-recruit" }),
    makePool({ family: "resource-box", month: "2026-12", periodStart: null, periodEnd: null }),
    makePool({ family: "wheel" }),
    makePool({ family: "wheel-new" }),
    makePool({ family: "wheel-phoenix" }),
    makePool({ family: "chest", category: undefined }),
    makePool({ family: "recruit", periodStart: null, periodEnd: null, pendingDay: "2026-12-08" }),
    makePool({ family: "skin", keyRules: { prizes: [] } }),
    makePool({ family: "recruit", totalDraws: 0 }),
  ]) {
    const res = canShareSinglePool(blocked);
    assert.equal(res.eligible, false, `Expected ${blocked.family}/${blocked.category} to be ineligible`);
    assert.ok(res.reason.length > 0);
    const rated = rateSinglePool({ pool: blocked, batches: [], keyHits: [] });
    assert.equal(rated.eligible, false);
  }
});

test("纳贤定级边界：一发入魂、十连跨档保守、极限差一抽、保底、双黄蛋、样本不足与半路记账", () => {
  // 1. 第 1 抽单抽命中 → S + 一发入魂
  const oneShot = rateSinglePool({
    pool: makePool({ totalDraws: 1 }),
    batches: [{ id: "b1", firstDraw: 1, lastDraw: 1, count: 1, items: [] }],
    keyHits: [{ id: 2001, name: "谋许攸", quantity: 1, exact: true, firstDraw: 1, lastDraw: 1 }],
  });
  assert.equal(oneShot.eligible, true);
  assert.equal(oneShot.tier, "S");
  assert.equal(oneShot.title, "天命欧皇");
  assert.equal(oneShot.titles.empire.title, "恭喜爹可以称帝了");
  assert.ok(oneShot.badges.some((b) => b.id === "one-shot" && b.text === "一发入魂"));

  // 2. 十连横跨 S/A 边界（第 6–15 抽）→ 保守按第 15 抽定 A 档并标跨档
  const crossTen = rateSinglePool({
    pool: makePool({ totalDraws: 15 }),
    batches: [
      { id: "b1", firstDraw: 1, lastDraw: 5, count: 5, items: [] },
      { id: "b2", firstDraw: 6, lastDraw: 15, count: 10, items: [] },
    ],
    keyHits: [{ id: 2001, name: "谋许攸", quantity: 1, exact: false, firstDraw: 6, lastDraw: 15 }],
  }, { titlePack: "empire" });
  assert.equal(crossTen.tier, "A");
  assert.equal(crossTen.title, "狗托可是帝王之征啊");
  assert.equal(crossTen.probability.conservativeDraw, 15);
  assert.equal(crossTen.probability.tenPullBoundaryCrossed, true);
  assert.match(crossTen.probability.tenPullNote, /横跨档位.*第 15 抽保守评定/);

  // 3. 第 99 抽单抽（100 保底池）→ C + 极限差一抽
  const oneShort = rateSinglePool({
    pool: makePool({ totalDraws: 99 }),
    batches: [{ id: "b1", firstDraw: 1, lastDraw: 99, count: 99, items: [] }],
    keyHits: [{ id: 2001, name: "吴质", quantity: 1, exact: true, firstDraw: 99, lastDraw: 99 }],
  }, { pityThreshold: 100 });
  assert.equal(oneShort.tier, "C");
  assert.ok(oneShort.badges.some((b) => b.id === "one-short" && b.text === "极限差一抽"));

  // 4. 第 91–100 抽十连（100 保底池）→ 保守按 100 抽定 D 档，不误给「极限差一抽」
  const pityTen = rateSinglePool({
    pool: makePool({ totalDraws: 100 }),
    batches: [{ id: "b1", firstDraw: 91, lastDraw: 100, count: 10, items: [] }],
    keyHits: [{ id: 2001, name: "吴质", quantity: 1, exact: false, firstDraw: 91, lastDraw: 100 }],
  }, { pityThreshold: 100 });
  assert.equal(pityTen.tier, "D");
  assert.equal(pityTen.titles.empire.title, "败兵必哀");
  assert.equal(pityTen.badges.some((b) => b.id === "one-short"), false);

  // 5. 同批次双黄蛋
  const doubleHit = rateSinglePool({
    pool: makePool({ totalDraws: 10 }),
    batches: [{ id: "b1", firstDraw: 1, lastDraw: 10, count: 10, items: [] }],
    keyHits: [{ id: 2001, name: "谋许攸", quantity: 2, exact: false, firstDraw: 1, lastDraw: 10, batchId: "b1" }],
  });
  assert.equal(doubleHit.tier, "S");
  assert.ok(doubleHit.badges.some((b) => b.id === "double-hit" && b.text === "双黄蛋"));

  // 6. 0 出货：<10 样本保护、80 抽 E 档 + 半路记账检测、120 抽 D 档
  const low = rateSinglePool({
    pool: makePool({ totalDraws: 8 }),
    batches: [{ id: "b1", firstDraw: 1, lastDraw: 8, count: 8, items: [] }],
    keyHits: [],
  });
  assert.equal(low.tier, "low-sample");
  assert.equal(low.meterIndex, null);
  assert.equal(low.title, "浅尝观星");

  const deepUnhitMid = rateSinglePool({
    pool: makePool({ totalDraws: 80 }),
    batches: [{ id: "b1", firstDraw: 21, lastDraw: 100, count: 80, items: [] }],
    keyHits: [],
  }, { titlePack: "empire" });
  assert.equal(deepUnhitMid.tier, "E");
  assert.equal(deepUnhitMid.title, "哀兵必胜！");
  assert.ok(deepUnhitMid.badges.some((b) => b.id === "mid-pool" && b.text === "半路记账"));

  const fullPity = rateSinglePool({
    pool: makePool({ totalDraws: 120, pityThreshold: 120 }),
    batches: [{ id: "b1", firstDraw: 1, lastDraw: 120, count: 120, items: [] }],
    keyHits: [],
  });
  assert.equal(fullPity.tier, "D");
  assert.equal(fullPity.title, "保底战神");
});

test("纳贤同样100抽在100池与120池定级不同，未知档位不虚报保底", () => {
  const rate = (pityThreshold, draw, hit) => rateSinglePool({
    pool: makePool({ totalDraws: draw, pityThreshold }),
    batches: [],
    keyHits: hit ? [{ id: 2001, name: "主推", quantity: 1, exact: true, firstDraw: draw, lastDraw: draw }] : [],
  });
  assert.equal(rate(100, 100, true).tier, "D");
  const early = rate(120, 100, true);
  assert.equal(early.tier, "C");
  assert.equal(early.stats.find(s => s.label === "对比保底").value, "省 20 抽");
  assert.equal(early.pityThreshold,120);
  assert.equal(rate(120, 100, false).tier, "E");
  assert.equal(rate(120, 119, true).badges.some(b => b.id === "one-short"), true);
  assert.equal(rate(120, 120, true).tier, "D");
  assert.equal(rate(undefined, 100, true).tier, "unknown-pity");
  assert.equal(rate(undefined, 120, false).meterIndex, null);
  assert.equal(rate(undefined, 100, true).pityThreshold, null);
});

test("祈福定级：武将主评与单条 ≥200 同心结暴击（两条 100 不误拼）", () => {
  const prayPool = makePool({
    key: "pray:99:99:1",
    family: "pray",
    name: "祈福 · 2026-12",
    ...PERIOD_DEC_PRAY,
    totalDraws: 320,
    keyRules: { prizes: [3001], loveKnotId: 740192 },
  });

  // 320 抽未出武将，但单条 200 同心结 → E + 同心暴击 ×200
  const unhitWithCrit = rateSinglePool({
    pool: prayPool,
    batches: [
      { id: "b1", firstDraw: 1, lastDraw: 240, count: 240, items: [] },
      {
        id: "b2",
        firstDraw: 241,
        lastDraw: 250,
        count: 10,
        items: [{ id: 740192, name: "同心结", quantity: 200 }],
      },
      { id: "b3", firstDraw: 251, lastDraw: 320, count: 70, items: [] },
    ],
    keyHits: [
      { id: 740192, name: "同心结", quantity: 200, exact: false, firstDraw: 241, lastDraw: 250 },
    ],
  });
  assert.equal(unhitWithCrit.tier, "E");
  assert.equal(unhitWithCrit.hits.length, 0);
  assert.equal(unhitWithCrit.extraHits.length, 1);
  assert.ok(unhitWithCrit.badges.some((b) => b.id === "love-knot-crit" && b.text === "同心暴击 ×200"));

  // 两条 100 同心结不能误拼成 200 暴击
  const twoHundreds = rateSinglePool({
    pool: prayPool,
    batches: [
      {
        id: "b1",
        firstDraw: 1,
        lastDraw: 10,
        count: 10,
        items: [
          { id: 740192, name: "同心结", quantity: 100 },
          { id: 740192, name: "同心结", quantity: 100 },
        ],
      },
    ],
    keyHits: [
      { id: 740192, name: "同心结", quantity: 200, exact: false, firstDraw: 1, lastDraw: 10 },
    ],
  });
  assert.equal(twoHundreds.badges.some((b) => b.id === "love-knot-crit"), false);

  // 第 40 抽提前出祈福武将 → S
  const earlyGeneral = rateSinglePool({
    pool: { ...prayPool, totalDraws: 40 },
    batches: [{ id: "b1", firstDraw: 1, lastDraw: 40, count: 40, items: [] }],
    keyHits: [{ id: 3001, name: "神周瑜", quantity: 1, exact: true, firstDraw: 40, lastDraw: 40 }],
  });
  assert.equal(earlyGeneral.tier, "S");
  assert.equal(earlyGeneral.hits.length, 1);
});

test("锦绣与宝玉盒子定级：保守十连、重复武将返宝玉不误算随机整玉", () => {
  // 锦绣第 31–40 抽十连出主推皮肤 → A 档
  const skinRes = rateSinglePool({
    pool: makePool({
      key: "skin:1010:1643:1",
      family: "skin",
      name: "锦绣霓裳 · 冥赵云限定皮肤",
      totalDraws: 40,
      keyRules: { prizes: [625610100] },
    }),
    batches: [{ id: "b1", firstDraw: 1, lastDraw: 40, count: 40, items: [] }],
    keyHits: [
      { id: 625610100, name: "冥赵云限定皮肤", quantity: 1, exact: false, firstDraw: 31, lastDraw: 40 },
    ],
  });
  assert.equal(skinRes.tier, "A");
  assert.equal(skinRes.probability.conservativeDraw, 40);

  // 宝玉盒子：重复武将转 15 传世宝玉 → S 档礼盒直出武将，且随机整玉统计为 0 玉（不重复计入返还玉）
  const jadeGen = rateSinglePool({
    pool: makePool({
      key: "jade-box:301:202137:1",
      family: "jade-box",
      name: "宝玉盒子 · 冥赵云礼盒",
      totalDraws: 20,
      keyRules: { prizes: [760770, 761550, 8888] },
    }),
    batches: [{ id: "b1", firstDraw: 1, lastDraw: 20, count: 20, items: [] }],
    keyHits: [
      { id: 8888, name: "冥赵云", quantity: 1, replacedQuantity: 1, exact: false, firstDraw: 11, lastDraw: 20 },
      { id: 760770, name: "传世宝玉", quantity: 15, compensationQuantity: 15, exact: false, firstDraw: 11, lastDraw: 20 },
    ],
  });
  assert.equal(jadeGen.tier, "S");
  assert.equal(jadeGen.unit, "盒");
  assert.ok(jadeGen.badges.some((b) => b.id === "jade-general"));
  assert.equal(jadeGen.stats[1].value, "0 玉");
  assert.match(jadeGen.stats[1].sub, /另出武将 1 次/);

  // 宝玉盒子：60 盒随机直出 1 整玉 → A 档
  const jadeDirect = rateSinglePool({
    pool: makePool({
      key: "jade-box:301:202137:2",
      family: "jade-box",
      name: "宝玉盒子 · 武庙礼盒",
      totalDraws: 60,
      keyRules: { prizes: [760770, 761550, 8888] },
    }),
    batches: [{ id: "b1", firstDraw: 1, lastDraw: 60, count: 60, items: [] }],
    keyHits: [
      { id: 760770, name: "传世宝玉", quantity: 1, exact: true, firstDraw: 58, lastDraw: 58 },
    ],
  });
  assert.equal(jadeDirect.tier, "A");
  assert.equal(jadeDirect.stats[1].value, "1 玉");

  // 宝玉盒子：120 盒无整玉无碎片 → E 档；120 盒 3 碎片无整玉 → D 档
  const jadeDry = rateSinglePool({
    pool: makePool({
      key: "jade-box:301:202137:3",
      family: "jade-box",
      name: "宝玉盒子 · 武庙礼盒",
      totalDraws: 120,
      keyRules: { prizes: [760770, 761550, 8888] },
    }),
    batches: [{ id: "b1", firstDraw: 1, lastDraw: 120, count: 120, items: [] }],
    keyHits: [],
  });
  assert.equal(jadeDry.tier, "E");

  const jadePity = rateSinglePool({
    pool: makePool({
      key: "jade-box:301:202137:4",
      family: "jade-box",
      name: "宝玉盒子 · 武庙礼盒",
      totalDraws: 120,
      keyRules: { prizes: [760770, 761550, 8888] },
    }),
    batches: [{ id: "b1", firstDraw: 1, lastDraw: 120, count: 120, items: [] }],
    keyHits: [
      { id: 761550, name: "宝玉碎片", quantity: 3, exact: false, firstDraw: 51, lastDraw: 60 },
    ],
  });
  assert.equal(jadePity.tier, "D");
});

test("本期活动抽卡总结：活动期重叠归组、排除长期活动、事实池不虚构定级与空数据保护", () => {
  const recruitPool = makePool({ totalDraws: 6 });
  const prayPool = makePool({
    key: "pray:99:99:1",
    family: "pray",
    name: "祈福 · 2026-12",
    ...PERIOD_DEC_PRAY,
    totalDraws: 50,
    keyRules: { prizes: [3001], loveKnotId: 740192 },
  });
  const starPool = makePool({
    key: "general-star:501:501:1",
    family: "general-star",
    category: "general-recruit",
    name: "将星寻访 · 2026-12",
    month: "2026-12",
    periodStart: null,
    periodEnd: null,
    totalDraws: 200,
    keyRules: null,
  });
  const boxPool = makePool({
    key: "resource-box:310088:2026-12",
    family: "resource-box",
    name: "三国资源宝箱 · 2026-12",
    month: "2026-12",
    periodStart: null,
    periodEnd: null,
    totalDraws: 160,
    keyRules: null,
  });

  const allPools = [recruitPool, prayPool, starPool, boxPool];
  const periods = listActivityPeriods(allPools);
  assert.ok(periods.some((p) => p.kind === "period" && p.poolCount === 2));
  assert.ok(periods.every(p=>p.kind==="period"));
  assert.deepEqual(selectPoolsForPeriod(allPools,"month:2026-12"),[]);

  // 重叠活动期：选 Dec 3–14 时包含 Dec 5–14 祈福，不含按月池
  const festivalPools = selectPoolsForPeriod(allPools, `period:${PERIOD_DEC_A.periodStart}:${PERIOD_DEC_A.periodEnd}`);
  assert.equal(festivalPools.length, 2);

  // 即使从其他入口直接传入长期池，也不能计入汇总。
  const summary = buildPeriodDrawSummary(
    [
      {
        pool: recruitPool,
        batches: [{ id: "b1", firstDraw: 1, lastDraw: 6, count: 6, items: [] }],
        keyHits: [{ id: 2001, name: "谋许攸", quantity: 1, exact: true, firstDraw: 6, lastDraw: 6 }],
      },
      {
        pool: prayPool,
        batches: [{ id: "b2", firstDraw: 1, lastDraw: 50, count: 50, items: [] }],
        keyHits: [],
      },
      {
        pool: starPool,
        batches: [],
        keyHits: [],
        recruitStats: { draws: 200, convertedTokens: 1240, tokensPerDraw: 6.2 },
      },
      {
        pool: boxPool,
        batches: [],
        keyHits: [],
        resourceBoxStats: {
          opened: 160,
          sample: 160,
          excluded: 0,
          items: [
            { id: 1, name: "银两", quantity: 3400, hits: 68, rate: 0.425 },
            { id: 2, name: "雁翎甲", quantity: 13, hits: 13, rate: 0.08125 },
          ],
        },
      },
    ],
    {
      periodLabel: "冬至活动",
      titlePack: "empire",
      customName: "  观星主公  ",
    },
  );

  assert.equal(summary.empty, false);
  assert.equal(summary.theme, "light");
  assert.equal(summary.customName, "观星主公");
  assert.equal(summary.playerHeading, "观星主公 · 本期活动抽卡总结");
  assert.equal(summary.brandFooter, "观星问计·作者CDphantom");
  assert.equal(summary.totals.poolCount, 2);
  assert.equal(summary.totals.ratedPoolCount, 2);
  assert.equal(summary.totals.factualPoolCount, 0);
  assert.equal(summary.totals.drawCount, 56);
  assert.equal(summary.totals.totalActions,56);

  // 定级池使用主公玩梗版
  assert.equal(summary.ratedPools[0].title, "恭喜爹可以称帝了");
  assert.equal(summary.ratedPools[1].title, "竟然不狗托！");

  // 纯文本总结格式核验
  assert.match(summary.textSummary, /观星主公 · 观星问计本期活动抽卡总结/);
  assert.match(summary.textSummary, /恭喜爹可以称帝了/);
  assert.doesNotMatch(summary.textSummary, /将星寻访|将符收成卡|三国资源宝箱|概率|理论|%/);
  assert.match(summary.textSummary, /观星问计·作者CDphantom/);

  // 空数据保护
  const emptySummary = buildPeriodDrawSummary([], { customName: "" });
  assert.equal(emptySummary.empty, true);
  assert.equal(emptySummary.totals.poolCount, 0);
  assert.equal(emptySummary.playerHeading, "");
  assert.doesNotMatch(emptySummary.textSummary, /· 观星问计本期活动抽卡总结/);
});

test("明确活动期才可分享，低样本看评级，手动选择只统计勾选项",()=>{
  const a=makePool({key:"a",totalDraws:9}), b=makePool({key:"b",totalDraws:10});
  const blocked=["general-ticket","general-star","resource-box","pending"].map(family=>makePool({key:family,family}));
  blocked.push(makePool({month:"2026-12"}),makePool({pendingDay:"2026-12-03"}),makePool({periodEnd:null}));
  assert.deepEqual(listActivityPeriods(blocked),[]);
  assert.deepEqual(selectPoolsForPeriod([a,b],"pending"),[]);
  assert.deepEqual(selectPoolsForPeriod([a,b],"all"),[]);
  for(const p of blocked) assert.equal(canShareSinglePool(p).eligible,false);
  const details=[a,b,...blocked].map(pool=>({pool,batches:[],keyHits:[]}));
  assert.deepEqual(periodShareChoices(details).map(d=>d.shallow),[true,false]);
  const onlyA=buildPeriodDrawSummary(details,{selectedPoolKeys:["a","general-star"]});
  assert.equal(onlyA.totals.poolCount,1);
  assert.equal(onlyA.totals.drawCount,9);
  assert.equal(onlyA.ratedPools[0].tier,"low-sample");
  assert.equal(buildPeriodDrawSummary(details,{selectedPoolKeys:[]}).empty,true);
});
