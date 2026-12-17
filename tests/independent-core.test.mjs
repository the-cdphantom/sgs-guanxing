import test from "node:test";
import assert from "node:assert/strict";
import { IDBFactory } from "fake-indexeddb";
import { DATABASE_NAME, Store } from "../src/storage.mjs";
import {
  configCandidates,
  discoverConfig,
  diagnostics,
  trustedConfig,
  isGamePage,
} from "../src/platform.mjs";
import { configFetcher } from "../src/transport.mjs";
import { selectOfficialCache } from "../src/official.mjs";
import { DEFAULT_SETTINGS } from "../src/scan-schedule.mjs";
import { buildGeneralIntelligence } from "../src/general-intelligence.mjs";
import { packSnapshot, unpackSnapshot } from "../src/archive.mjs";

const url = "https://web.sanguosha.com/10/pc/res/config/Config.sgs";
const page = (href, extra = {}) => ({ location: new URL(href), ...extra });

test("自动保底排除自身请求，失败页不携带参数，手填地址只试指定来源", () => {
  const alt = url.replace("/10/", "/x/");
  const source = "https://game.4399iw2.com/yxxsgs/res/config/Config.sgs";
  const w = page("https://web.sanguosha.com/x/pc/?private=1", {
    performance: { getEntriesByType: () => [
      { name: source + "?version=3" }, { name: url + "?_yjcm_stargazer=123" },
    ] },
  });
  const choices = configCandidates(w);
  assert.deepEqual(choices.map(s => s.url), [source + "?version=3", url, alt]);
  assert.deepEqual(choices.map(s => s.key), [source, url, alt]);
  assert.deepEqual(choices.map(s => s.fallback), [false, true, true]);
  assert.deepEqual(configCandidates(w, alt), [{ url: alt, key: alt, fallback: false }]);
  assert.throws(() => configCandidates(w, "https://example.test/res/config/Config.sgs"));
  assert.deepEqual(configCandidates(page(w.location)).map(s => s.url), [alt, url]);
  const missing = configCandidates(page(w.location, { staticRoot: "https://example.test/" }));
  assert.deepEqual(missing.map(s => s.url), [url, alt]);
  assert.ok(missing.every(s => s.fallback));
  for (const [first, second] of [[url, alt], [alt, url]]) {
    const versioned = first + "?v=123";
    const paths = configCandidates(page(w.location, { configCustomUrl: versioned }));
    assert.deepEqual(paths.map(s => s.url), [versioned, second]);
    assert.deepEqual(paths.map(s => s.fallback), [false, true]);
  }
});

test("同源 fetch 被拦时只重试一次匿名 GM，取消与跳转不重试", async () => {
  const origin = new URL(url).origin;
  const requests = [];
  const gm = opts => {
    requests.push(opts);
    opts.onload({status: 200, response: new Uint8Array([80, 75]).buffer, finalUrl: opts.url});
  };
  const fetcher = async (_, options) => {
    assert.equal(options.credentials, "omit");
    assert.equal(options.redirect, "error");
    throw new TypeError("Failed to fetch");
  };
  const get = configFetcher({ origin, fetcher, gm });
  assert.equal((await get(url)).status, 200);
  assert.equal(requests[0].anonymous, true);
  assert.equal(requests[0].redirect, "error");
  assert.equal(requests[0].url, url);
  await assert.rejects(get(url, { signal: AbortSignal.abort() }), /取消/);
  const other = { url: url.replace("/10/", "/x/") };
  await assert.rejects(configFetcher({origin, fetcher: async () => other, gm})(url), /响应地址/);
  assert.equal(requests.length, 1);
  await assert.rejects(configFetcher({origin, fetcher})(url), /无法连接/);
  await assert.rejects(configFetcher({gm: o => o.onload({ status: 200, finalUrl: other.url })})(url), /响应地址/);
});

test("WeGame 官方入口回退、观测与显式资源优先、非法页面和根拒绝", () => {
  const href = "https://web.sanguosha.com/10/pc/index.php?token=test#private";
  assert.deepEqual(discoverConfig(page(href)), { url, via: "official-entry" });
  const configCustomUrl =
    "https://cdn.sanguosha.com/channel/res/config/Config.sgs";
  assert.deepEqual(discoverConfig(page(href, { configCustomUrl })), {
    url: configCustomUrl,
    via: "client-root",
  });
  assert.equal(
    discoverConfig(
      page(href, {
        configCustomUrl,
        performance: { getEntriesByType: () => [{ name: url }] },
      }),
    ).via,
    "resource",
  );
  assert.throws(
    () => discoverConfig(page(href, { staticRoot: "https://example.test/" })),
    /尚未识别/,
  );
  assert.equal(isGamePage("https://web.sanguosha.com/10/pc/?foo=1"), true);
  assert.equal(isGamePage("https://web.sanguosha.com/x/pc/index.php?lf=0"), true);
  assert.equal(isGamePage("https://web.sanguosha.com/x/pc/4399_index.php"), true);
  assert.equal(isGamePage("https://web.sanguosha.com/10th/pc/index.php"), true);
  assert.equal(isGamePage("https://game.sanguosha.com/x/pc/"), true);
  assert.equal(isGamePage("https://web.sanguosha.com:443/10/pc/4399_index.php?lf=1#play"), true);
  assert.equal(isGamePage("https://x.sanguosha.com/news/20261203_8893_5511.html"), false);
  assert.equal(isGamePage("https://web.sanguosha.com/x/news/index.html"), false);
  assert.equal(isGamePage("https://evil-sanguosha.com/x/pc/index.php"), false);
  assert.equal(isGamePage("https://web.sanguosha.com/10/pc/4399_index.php/other"), false);
  assert.equal(isGamePage("https://web.sanguosha.com.evil.invalid/10/pc/4399_index.php"), false);
  assert.equal(isGamePage("https://web.sanguosha.com:8443/10/pc/4399_index.php"), false);
  assert.equal(isGamePage("https://web.sanguosha.com:8443/10/pc/"), false);
  assert.equal(isGamePage("https://web.sanguosha.com/10/pc/pay.html"), false);
  assert.equal(isGamePage("https://game.4399iw2.com/yxxsgs/"), false);
  assert.deepEqual(
    discoverConfig(page("https://web.sanguosha.com/x/pc/index.php?lf=0")),
    { url: "https://web.sanguosha.com/x/pc/res/config/Config.sgs", via: "official-entry" },
  );
  assert.deepEqual(
    discoverConfig(page("https://web.sanguosha.com/10th/pc/index.html")),
    { url: "https://web.sanguosha.com/10th/pc/res/config/Config.sgs", via: "official-entry" },
  );
  assert.doesNotMatch(JSON.stringify(diagnostics(page(href))), /token|private/);
  assert.equal(
    trustedConfig("https://web.sanguosha.com/res/config/Other.sgs"),
    null,
  );
});

test("非信任配置在发起前拒绝，跨域重定向响应拒绝", async () => {
  let called = 0,
    request;
  const fetcher = configFetcher({
    fetcher: () => assert.fail("应使用跨域请求"),
    origin: "https://x.sanguosha.com",
    gm: (options) => {
      called++;
      request = options;
    },
  });
  await assert.rejects(
    fetcher("https://example.test/res/config/Config.sgs"),
    /不受支持/,
  );
  assert.equal(called, 0);
  const pending = fetcher(url);
  assert.equal(request.anonymous, true);
  assert.equal(request.redirect, "error");
  request.onload({
    status: 200,
    finalUrl: "https://example.test/res/config/Config.sgs",
  });
  await assert.rejects(pending, /响应地址不受支持/);
});

test("新库不读取旧库，同源并发提交只能成功一个，后续读可继续", async () => {
  const indexedDB = new IDBFactory();
  const legacy = await new Promise((resolve) => {
    const request = indexedDB.open("jnd-" + "stargazer-v1", 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore("state").put("legacy", "source:" + url);
    };
    request.onsuccess = () => resolve(request.result);
  });
  const a = new Store(indexedDB),
    b = new Store(indexedDB);
  try {
    assert.equal((await a.open()).name, DATABASE_NAME);
    assert.equal(await a.read(url), undefined);
    let prepared = {
      at: "1",
      hash: "a",
      snapshot: Uint8Array.of(1),
      report: Uint8Array.of(2),
    };
    const results = await Promise.allSettled([
      a.commitPrepared(url, prepared),
      b.commitPrepared(url, { ...prepared, hash: "b" }),
    ]);
    assert.equal(
      results.filter((result) => result.status === "fulfilled").length,
      1,
    );
    assert.match(
      results.find((result) => result.status === "rejected").reason.message,
      /已更新/,
    );
    const old = await b.read(url);
    prepared = { ...prepared, at: "2", hash: "c" };
    const next = await b.commitPrepared(url, prepared, old);
    assert.equal(next.revision, 2);
    assert.equal(next.history[0].hash, old.hash);
    assert.equal((await a.read(url)).hash, "c");
  } finally {
    a.close();
    b.close();
    legacy.close();
  }
});

test("默认手动检测，独立快照往返且拒绝旧版格式", () => {
  assert.deepEqual(DEFAULT_SETTINGS, {
    auto: false,
    scanOnOpen: false,
    minutes: 30,
    url: "",
  });
  const snapshot = {
    schema: 2,
    source: url,
    hash: "a".repeat(64),
    capturedAt: "2026-10-22T04:00:00Z",
    tables: { "A.sgs": { Rows: [{ ID: 1 }] } },
  };
  assert.deepEqual(unpackSnapshot(packSnapshot(snapshot)), snapshot);
  assert.throws(
    () => unpackSnapshot(packSnapshot({ ...snapshot, schema: 1 })),
    /快照格式不受支持/,
  );
});

test("斗地主保留将池、标明分和有效零分，缺失竞技配置分数时保留 null", () => {
  const tables = {
    "FightLandlordConfig.sgs": {
      GameFightLord2022GeneralConf: [
        {
          GeneralID: 1,
          GeneralName: "调整",
          GeneralScore: 5,
          GeneralMatchScore: 4600,
        },
        {
          GeneralID: 2,
          GeneralName: "零分",
          GeneralScore: 0,
          GeneralMatchScore: 7000,
        },
        {
          GeneralID: 3,
          GeneralName: "缺失",
          GeneralScore: 10,
          GeneralMatchScore: 9000,
        },
      ],
    },
    "AthleticsSeasonConf.sgs": {
      AthleticGeneralConf: [
        { GeneralID: 1, FightLandlordMatchScore: 5500 },
        { GeneralID: 2, FightLandlordMatchScore: 0 },
        { GeneralID: 99, FightLandlordMatchScore: 7000 },
      ],
    },
    "GameItemConfig.sgs": {
      ItemConf: [
        { ItemID: 4001, ItemType: 4, GeneralID: 1, DefaultSkinID: 777 },
      ],
    },
    "GeneralSkinInfoConfig.sgs": {
      SkinConf: [
        {
          SkinID: 777,
          Resource: "888",
          SkinGradeType: 1,
          RelationGeneralID: [1],
        },
        {
          SkinID: 500,
          Resource: "//untrusted.test/portrait",
          SkinGradeType: 1,
          RelationGeneralID: [2],
        },
      ],
    },
  };
  const model = buildGeneralIntelligence(tables, Date.now(), []);
  assert.deepEqual(
    model.landlord.map(({ id, displayScore, matchScore }) => [
      id,
      displayScore,
      matchScore,
    ]),
    [
      [1, 5, 5500],
      [2, 0, 0],
      [3, 10, null],
    ],
  );
  assert.match(
    model.landlord[0].portrait,
    /^https:\/\/web\.sanguosha\.com\/10\/pc\/res\/assets\/runtime\/general\/head\/888\.png$/,
  );
  assert.equal(model.landlord[1].portrait, "");
  assert.ok(!("matchScore1" in model.landlord[0]));
});

test("待上线、体验及预置分类，确认下期奖励来源并排除消耗、皮肤和隐藏池", () => {
  const now = Date.parse("2026-10-22T04:00:00Z");
  const tables = {
    "GameGeneralConfig.sgs": {
      GeneralConf: [1, 2, 3, 4].map((id) => ({
        GeneralID: id,
        GeneralName: id === 2 ? "武将2·体验" : "武将" + id,
        GeneralItemId: 4000 + id,
        InRuleType: [1],
        SellTimeStartStr: id === 1 ? "2026-10-24 00:00:00" : "",
      })),
    },
    "GeneralCards.sgs": {
      Character: [{ CharacterId: 5, Name: "预置", exType: 64, Spell: [100] }],
    },
    "Skills.sgs": { SpellDesc: [{ SpellId: 100, Name: "技能", Desc: "内容" }] },
    "GameItemConfig.sgs": {
      ItemConf: [
        ...[1, 2, 3, 4].map((id) => ({
          ItemID: 4000 + id,
          GeneralID: id,
          ItemType: 4,
          ItemName: "武将" + id,
        })),
        {
          ItemID: 5002,
          GeneralID: 2,
          ItemType: 4,
          ItemName: "武将2体验卡",
          IsLimit: 1,
          ExperienceStartTimeStr: "2026-10-20 00:00:00",
        },
        { ItemID: 7003, GeneralID: 3, ItemType: 5, ItemName: "武将3皮肤" },
      ],
    },
    "ItemPreviewConfig.sgs": {
      DropConf: [
        { DropID: 100, DropGroupID: [10], ClientFilterDropGroupID: [10] },
      ],
      DropItemConf: [{ DropGroupID: 10, DropItemID: 4004 }],
    },
  };
  const references = [
    { id: 4001, path: "TaskReward[0].ItemID" },
    { id: 5002, path: "TaskReward[1].ItemID" },
    { id: 4003, path: "Condition.ConsumeItemID" },
    { id: 7003, path: "TaskReward[2].ItemID" },
  ].map((ref) => ({ ...ref, type: "道具", resolved: true }));
  const model = buildGeneralIntelligence(tables, now, [
    {
      name: "下期活动",
      entries: [
        {
          name: "累计奖励",
          references,
          rewardPools: [{ id: 100, items: [{ id: 4004 }] }],
        },
      ],
    },
  ]);
  assert.deepEqual(
    model.unreleased.map((g) => [g.id, g.category, g.soon, g.nextTrial]),
    [
      [1, "unreleased", true, false],
      [2, "trial", false, true],
    ],
  );
  assert.deepEqual(
    model.generalArchive.map((g) => [g.id, g.category]),
    [[5, "uncertain"]],
  );
});

test("公告缓存以采集截点为准，同截点保留较新解析结果", () => {
  const bundled = {
    fetchedAt: "2026-12-08T10:00:00Z",
    parserVersion: 2,
    articles: [],
  };
  const older = {
    ...bundled,
    fetchedAt: "2026-12-01T10:00:00Z",
    parserVersion: 3,
  };
  const newer = { ...bundled, fetchedAt: "2026-12-09T10:00:00Z" };
  const sameOlderParser = { ...bundled, parserVersion: 1 };
  const sameNewerParser = { ...bundled, parserVersion: 3 };
  assert.equal(selectOfficialCache(bundled, older), bundled);
  assert.equal(selectOfficialCache(bundled, newer), newer);
  assert.equal(selectOfficialCache(bundled, sameOlderParser), bundled);
  assert.equal(selectOfficialCache(bundled, sameNewerParser), sameNewerParser);
  assert.equal(
    selectOfficialCache(bundled, { ...newer, articles: null }),
    bundled,
  );
  assert.equal(
    selectOfficialCache(bundled, { ...newer, fetchedAt: "invalid" }),
    bundled,
  );
});

test("GM 异步回调收到空响应或无效状态后会结束请求", async () => {
  let callback;
  const request = configFetcher({
    origin: "https://x.sanguosha.com",
    gm: (options) => {
      callback = options.onload;
    },
  });
  for (const status of [204, 205]) {
    const result = request(url);
    callback({ status, response: new Uint8Array([1]).buffer });
    await assert.rejects(result, new RegExp("HTTP " + status));
  }
  const empty = request(url);
  callback({ status: 200 });
  await assert.rejects(empty, /未返回内容/);
  const invalid = request(url);
  callback({ status: Number.NaN, response: new Uint8Array([1]).buffer });
  await assert.rejects(invalid, { name: "RangeError" });
  const fetchRequest = configFetcher({
    fetcher: async () => new Response(null, { status: 204 }),
  });
  await assert.rejects(fetchRequest(url), /HTTP 204/);
});
