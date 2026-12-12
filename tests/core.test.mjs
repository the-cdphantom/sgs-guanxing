import cachedOfficial from "../src/official-cache.json" with { type: "json" };
const isolatedOfficial = {
  articles: cachedOfficial.articles.map((a) => ({ ...a, sections: [] })),
};
import test from "node:test";
import assert from "node:assert/strict";
import { zipSync, strToU8, gzipSync } from "fflate";
import {
  buildReport,
  diffSnapshots,
  parseChinaTime,
  sourceKey,
  reportMarkdown,
} from "../src/core.mjs";
import {
  decodeArchive,
  packSnapshot,
  unpackSnapshot,
  fetchArchive,
} from "../src/archive.mjs";
import { reportHTML } from "../src/report.mjs";
const source = "https://web.sanguosha.com/10/pc/res/config/Config.sgs";
const snapshot = (tables, hash = "abc") => ({
  schema: 2,
  source,
  hash,
  capturedAt: "2026-10-03T06:00:00Z",
  tables,
});
const tables = () => ({
  "GameGeneralConfig.sgs": {
    GeneralConf: [{ GeneralID: 1, GeneralName: "刘备" }],
  },
  "GeneralCards.sgs": { Character: [{ CharacterId: 1, hp: 4, Spell: [31] }] },
  "Skills.sgs": {
    SpellDesc: [{ SpellId: 31, Name: "仁德", Desc: "技能描述" }],
  },
  "GameItemConfig.sgs": { Items: [{ ItemID: 100, ItemName: "招募令" }] },
});
test("首次只建基线，不把已有武将视作新增", () => {
  const r = buildReport(null, snapshot(tables()));
  assert.equal(r.baseline, true);
  assert.equal(r.newGenerals.length, 0);
  assert.deepEqual(r.counts, { added: 0, modified: 0, removed: 0 });
});
test("同一 ID 修改、新增、删除与字段证据", () => {
  const a = snapshot({
      A: {
        Rows: [
          { ID: 1, nested: { count: 1 } },
          { ID: 2, name: "移除" },
        ],
      },
    }),
    b = snapshot({
      A: {
        Rows: [
          { ID: 1, nested: { count: 2 } },
          { ID: 3, name: "新增" },
        ],
      },
    });
  const d = diffSnapshots(a, b);
  assert.equal(d.modified.length, 1);
  assert.equal(d.added.length, 1);
  assert.equal(d.removed.length, 1);
  assert.deepEqual(d.modified[0].fields, [
    { field: "nested.count", before: 1, after: 2 },
  ]);
});
test("顶层记录重排、JSON 键重排不产生变化；嵌套数组顺序变化保留", () => {
  const a = snapshot({
      A: {
        Rows: [
          { ID: 1, a: 2, b: [1, 2] },
          { ID: 2, a: 3 },
        ],
      },
    }),
    b = snapshot({
      A: {
        Rows: [
          { a: 3, ID: 2 },
          { b: [1, 2], a: 2, ID: 1 },
        ],
      },
    });
  const d = diffSnapshots(a, b);
  assert.equal(d.modified.length + d.added.length + d.removed.length, 0);
  b.tables.A.Rows[1].b.reverse();
  assert.equal(diffSnapshots(a, b).modified.length, 1);
});
test("重复单字段 ID 使用复合键；相同匿名记录保留数量", () => {
  const a = snapshot({
      A: {
        Rows: [
          { GeneralID: 1, SkillID: 2, Desc: "a" },
          { GeneralID: 1, SkillID: 3, Desc: "b" },
          { GeneralID: 2, SkillID: 2, Desc: "c" },
        ],
        Anon: [{ x: "a" }, { x: "a" }],
      },
    }),
    b = structuredClone(a);
  b.tables.A.Rows[0].Desc = "new";
  b.tables.A.Anon.pop();
  const d = diffSnapshots(a, b);
  assert.equal(d.modified.length, 1);
  assert.equal(d.removed.length, 1);
  assert.equal(d.warnings.length, 1);
});
test("来源隔离，版本查询参数不会制造新来源", () => {
  assert.equal(sourceKey(source + "?v=2"), source);
  assert.throws(
    () =>
      diffSnapshots(snapshot(tables()), {
        ...snapshot(tables()),
        source: source.replace("/10/", "/x/"),
      }),
    /来源不同/,
  );
});
test("北京时间解析不依赖机器时区，拒绝无效日期", () => {
  assert.equal(
    parseChinaTime("2026-10-04 00:00:00"),
    Date.parse("2026-10-03T16:00:00Z"),
  );
  assert.equal(parseChinaTime("2026-02-30 00:00:00"), null);
  assert.equal(
    parseChinaTime("20261004T000000"),
    Date.parse("2026-10-03T16:00:00Z"),
  );
});
test("活动窗口过滤历史和远期预置，纳贤识别、奖励和技能关联", () => {
  const before = tables(),
    after = structuredClone(before);
  after["GameGeneralConfig.sgs"].GeneralConf.push({
    GeneralID: 2,
    GeneralName: "测试武将",
  });
  after["GeneralCards.sgs"].Character.push({
    CharacterId: 2,
    hp: 3,
    Spell: [31],
  });
  after["HolidayActivityConfig.sgs"] = {
    Activity: [
      {
        ID: 1,
        Name: "招贤纳士",
        StartTime: "2026-10-04 00:00:00",
        EndTime: "2026-10-11 00:00:00",
        Reward: [{ ItemID: 100, Num: 2 }],
      },
      { ID: 2, Name: "历史", StartTime: "2025-10-01", EndTime: "2025-10-05" },
      { ID: 3, Name: "远期", StartTime: "2027-10-01", EndTime: "2027-10-05" },
      { ID: 4, Name: "过期无结束", StartTime: "2025-01-01" },
    ],
  };
  const r = buildReport(snapshot(before), snapshot(after), {
    now: Date.parse("2026-10-03T00:00:00Z"),
    official: isolatedOfficial,
  });
  assert.equal(r.upcoming.length, 0);
  assert.equal(r.ongoing.length, 1);
  assert.equal(r.ongoing[0].category, "纳贤");
  assert.equal(r.ongoing[0].references[0].name, "招募令");
  assert.equal(r.newGenerals[0].skills[0].name, "仁德");
  assert.match(reportMarkdown(r), /测试武将/);
});
test("报告转义配置中的脚本和 HTML", () => {
  const t = tables();
  t["TaskConfig.sgs"] = {
    TaskConf: [
      {
        TaskID: 1,
        TaskName: "<img src=x onerror=alert(1)>",
        TaskStartTimeStr: "2026-10-04",
        TaskFinishEndTimeStr: "2026-10-05",
        TaskDesc: "<script>evil()</script>",
      },
    ],
  };
  const html = reportHTML(
    buildReport(null, snapshot(t), { now: Date.parse("2026-10-03T00:00:00Z") }),
  );
  assert.ok(!html.includes("<script>"));
  assert.ok(!html.includes("<img"));
  assert.ok(html.includes("&lt;script&gt;"));
});
test("配置包解析、快照往返与损坏文件拒绝", async () => {
  const t = tables(),
    files = Object.fromEntries(
      Object.entries(t).map(([k, v]) => [
        k,
        gzipSync(strToU8(JSON.stringify(v))),
      ]),
    );
  const s = await decodeArchive(zipSync(files), { source });
  assert.equal(s.tables["GameGeneralConfig.sgs"].GeneralConf.length, 1);
  assert.deepEqual(
    unpackSnapshot(packSnapshot(s)),
    JSON.parse(JSON.stringify(s)),
  );
  await assert.rejects(
    () => decodeArchive(strToU8("<html>403</html>"), { source }),
    /不是 ZIP/,
  );
  files["Broken.sgs"] = strToU8("bad");
  await assert.rejects(
    () => decodeArchive(zipSync(files), { source }),
    /不更新基线/,
  );
});
test("必要文件缺失时拒绝推进基线", async () => {
  await assert.rejects(
    () =>
      decodeArchive(zipSync({ "GameGeneralConfig.sgs": strToU8("{}") }), {
        source,
      }),
    /缺少必要配置/,
  );
});
test("必要表结构改变或空表时不会误报全部删除", async () => {
  const t = tables();
  t["GameGeneralConfig.sgs"] = { RenamedGeneralConf: [] };
  await assert.rejects(
    () =>
      decodeArchive(
        zipSync(
          Object.fromEntries(
            Object.entries(t).map(([k, v]) => [k, strToU8(JSON.stringify(v))]),
          ),
        ),
        { source },
      ),
    /表结构为空或已改变/,
  );
});
test("下载使用无缓存参数且不发送 Cookie；HTTP 失败可见", async () => {
  let captured;
  const bytes = await fetchArchive(source, {
    fetcher: async (url, options) => {
      captured = { url, options };
      return new Response(new Uint8Array([1, 2, 3]));
    },
  });
  assert.equal(bytes.length, 3);
  assert.equal(captured.options.credentials, "omit");
  assert.ok(captured.url.includes("_yjcm_stargazer="));
  await assert.rejects(
    () =>
      fetchArchive(source, {
        fetcher: async () => new Response("", { status: 403 }),
      }),
    /403/,
  );
});
