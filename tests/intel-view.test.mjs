import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { JSDOM } from "jsdom";
import { mount } from "../src/ui/panel.mjs";
import { escapeHTML } from "../src/html.mjs";
import {
  generalIntelPage,
  landlordPage,
  scoreText,
} from "../src/intel-view.mjs";
import { reportHTML } from "../src/report.mjs";
import { reportMarkdown } from "../src/core.mjs";

const coverage = {
  generals: 10,
  characters: 10,
  skills: 10,
  items: 10,
  landlord: 60,
  hasGeneralTables: true,
  hasLandlordTable: true,
  hasAdjustedScores: true,
  hasUpcomingActivities: true,
};

function intelWithLandlord(count = 60) {
  const landlord = Array.from({ length: count }, (_, index) => {
    const id = index + 1;
    return {
      id,
      name: "图鉴" + String(id).padStart(2, "0"),
      aliases: "图鉴" + id + " 别名" + id,
      portrait:
        id === 1
          ? "https://web.sanguosha.com/10/pc/res/assets/runtime/general/head/888.png"
          : "",
      displayScore: id === 1 ? 0 : (id % 6) + 5,
      matchScore: id === 1 ? 0 : id === 2 ? null : 1000 + id,
    };
  });
  return {
    schema: 4,
    generatedAt: Date.parse("2026-10-10T08:00:00Z"),
    unreleased: [
      {
        id: 101,
        name: "未上线甲",
        rawName: "未上线甲",
        country: "蜀",
        gender: "男",
        hp: 3,
        initialHp: 4,
        status: "未上线",
        category: "unreleased",
        soon: true,
        trial: false,
        nextTrial: false,
        reason: "正式开放时间尚未到达",
        scheduled: true,
        releaseRaw: "2026-11-01",
        releaseAt: Date.parse("2026-11-01T00:00:00Z"),
        timelineSource: "正式开放",
        timelineAt: Date.parse("2026-11-01T00:00:00Z"),
        evidence: [
          { group: "下期活动", section: "累计奖励", trial: false, viaPool: true },
        ],
        skills: [{ id: 1, name: "技能甲", description: "描述甲" }],
        trialCards: [],
      },
      {
        id: 102,
        name: "体验乙",
        rawName: "体验乙",
        country: "魏",
        gender: "女",
        hp: 3,
        initialHp: 3,
        status: "体验武将",
        category: "trial",
        soon: false,
        trial: true,
        nextTrial: true,
        reason: "近 180 天体验记录",
        scheduled: false,
        releaseRaw: "",
        releaseAt: null,
        timelineSource: "体验开始",
        timelineAt: Date.parse("2026-10-01T00:00:00Z"),
        evidence: [],
        skills: [],
        trialCards: [
          {
            id: 1,
            name: "体验卡",
            start: Date.parse("2026-10-01T00:00:00Z"),
            end: null,
            duration: 259200,
          },
        ],
      },
    ],
    generalArchive: [
      {
        id: 103,
        name: "<script>alert(1)</script>",
        rawName: "预置丙",
        country: "群",
        gender: "男",
        hp: 3,
        initialHp: 3,
        status: "待确认",
        category: "uncertain",
        soon: false,
        nextTrial: false,
        reason: "仅存在战斗资料，未发现可核实的体验或开放日程",
        scheduled: false,
        releaseRaw: "",
        releaseAt: null,
        timelineSource: "时间未知",
        timelineAt: null,
        evidence: [],
        skills: [],
        trialCards: [],
      },
    ],
    landlord,
    coverage,
  };
}

function makeReport(generalIntel) {
  return {
    schema: 2,
    generatedAt: "2026-10-10T08:00:00.000Z",
    source: "https://web.sanguosha.com/10/pc/res/config/Config.sgs",
    hash: "a".repeat(64),
    capturedAt: "2026-10-10T08:00:00.000Z",
    previousAt: null,
    notice: "依据公开客户端配置与官网公告。",
    reportVersion: 3,
    period: { message: "", current: null },
    officialWarning: "",
    officialFetchedAt: null,
    baseline: true,
    counts: { added: 0, modified: 0, removed: 0 },
    files: 1,
    ongoing: [],
    upcoming: [],
    activityGroups: { ongoing: [], upcoming: [] },
    generalIntel,
    newGenerals: [],
    diff: { added: [], modified: [], removed: [], warnings: [] },
  };
}

test("HTML 转义为基础模块，report 与 intel-view 不再循环引用", async () => {
  assert.equal(escapeHTML('<a href="x">&'), "&lt;a href=&quot;x&quot;&gt;&amp;");
  const read = (name) =>
    fs.readFile(new URL("../src/" + name, import.meta.url), "utf8");
  const [intelSource, reportSource, panelSource] = await Promise.all([
    read("intel-view.mjs"),
    read("report.mjs"),
    read("ui/panel.mjs"),
  ]);
  assert.doesNotMatch(intelSource, /from "\.\/report\.mjs"/);
  assert.match(intelSource, /from "\.\/html\.mjs"/);
  assert.match(reportSource, /from "\.\/html\.mjs"/);
  assert.doesNotMatch(reportSource, /export const escapeHTML/);
  assert.match(panelSource, /from "\.\.\/html\.mjs"/);
});

test("斗地主分页每页 54、末页截断、零分保留、缺失显示未配置并排末位", () => {
  const intel = intelWithLandlord();
  const first = landlordPage(intel, { page: 0 });
  assert.equal(first.pageSize, 54);
  assert.equal(first.pages, 2);
  assert.equal(first.count, 60);
  assert.equal((first.html.match(/class="intel-score-card/g) || []).length, 54);
  const last = landlordPage(intel, { page: 1 });
  assert.equal(last.page, 1);
  assert.equal((last.html.match(/class="intel-score-card/g) || []).length, 6);
  const cards = last.html.split('<article class="intel-score-card').slice(1);
  assert.match(cards.at(-1), /未配置/);
  assert.match(cards.at(-1), /图鉴02/);
  assert.match(cards.at(-2), /<strong>0<\/strong>/);
  assert.match(cards.at(-2), /图鉴01/);
  assert.equal(scoreText(null), "未配置");
  assert.equal(scoreText(0), "0");
  // 降序时缺失值必须排在任何有效分数（包括 0）之后。
  const grid = last.html.slice(last.html.indexOf("intel-score-grid"));
  assert.ok(grid.indexOf("未配置") > grid.lastIndexOf("<strong>0</strong>"));
});

test("斗地主筛选未配置、标明分、名称搜索与排序", () => {
  const intel = intelWithLandlord();
  const missing = landlordPage(intel, { filter: "missing" });
  assert.equal(missing.count, 1);
  assert.match(missing.html, /图鉴02/);
  const zero = landlordPage(intel, { filter: "0" });
  assert.equal(zero.count, 1);
  assert.match(zero.html, /图鉴01/);
  const search = landlordPage(intel, { query: "图鉴07" });
  assert.equal(search.count, 1);
  const ascendingFirst = landlordPage(intel, { sort: "match-asc" });
  assert.match(
    ascendingFirst.html.split('<article class="intel-score-card')[1],
    /图鉴01/,
  );
  const ascending = landlordPage(intel, { sort: "match-asc", page: 1 });
  const ascCards = ascending.html.split('<article class="intel-score-card').slice(1);
  assert.equal(ascCards.length, 6);
  assert.match(ascCards.at(-1), /图鉴02/);
});

test("武将资料按未上线、体验、预置归档筛选，缺表时给出明确提示", () => {
  const intel = intelWithLandlord();
  const all = generalIntelPage(intel, { filter: "all" });
  assert.equal(all.count, 2);
  assert.match(all.html, /未上线甲/);
  assert.match(all.html, /体验乙/);
  const trial = generalIntelPage(intel, { filter: "trial" });
  assert.equal(trial.count, 1);
  assert.match(trial.html, /体验乙/);
  const archived = generalIntelPage(intel, { filter: "uncertain" });
  assert.equal(archived.count, 1);
  assert.match(archived.html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.doesNotMatch(archived.html, /<script>alert/);
  const missingTables = generalIntelPage(
    {
      ...intel,
      unreleased: [],
      generalArchive: [],
      coverage: { ...coverage, hasGeneralTables: false },
    },
    { filter: "all" },
  );
  assert.match(missingTables.html, /这次没读到武将资料/);
  const missingLandlord = landlordPage(
    {
      ...intel,
      landlord: [],
      coverage: { ...coverage, hasLandlordTable: false },
    },
    {},
  );
  assert.match(missingLandlord.html, /这次没读到斗地主分数/);
});

test("HTML 与 Markdown 报告接入武将资料和图鉴口径", () => {
  const intel = intelWithLandlord();
  const report = makeReport(intel);
  const html = reportHTML(report, { theme: "light" });
  assert.match(html, /<title>观星问计 · 当期与下期活动<\/title>/);
  assert.match(html, /<h1>观星问计 /);
  assert.doesNotMatch(html, /自动观星|调整后/);
  assert.match(html, /id="intel"/);
  assert.match(html, /id="landlord"/);
  assert.match(html, /未上线甲/);
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.doesNotMatch(html, /<script>alert/);
  assert.match(html, /<strong>0<\/strong>/);
  assert.match(html, /未配置/);
  const md = reportMarkdown(report);
  assert.match(md, /^# 观星问计$/m);
  assert.doesNotMatch(md, /自动观星|调整后/);
  assert.match(md, /## 未上线 \/ 体验 \/ 预置武将/);
  assert.match(md, /## 斗地主头像图鉴与匹配分/);
  assert.match(md, /图鉴01/);
  assert.match(md, /未配置/);
  assert.match(md, /有效的 0 分保留为 0/);
  const missingTables = reportHTML(
    makeReport({
      ...intel,
      unreleased: [],
      generalArchive: [],
      coverage: { ...coverage, hasGeneralTables: false },
    }),
    { theme: "light" },
  );
  assert.match(missingTables, /这次没读到武将资料/);
});

test("面板接入两类视图：切换、筛选、分页和头像失败占位", async () => {
  const dom = new JSDOM("<!doctype html><body></body>", {
    url: "https://web.sanguosha.com/10/pc/index.html",
    runScripts: "outside-only",
    pretendToBeVisual: true,
  });
  const { window } = dom;
  const report = makeReport(intelWithLandlord());
  const view = {
    settings: { url: "", auto: false, scanOnOpen: false, minutes: 30 },
    busy: false,
    record: { history: [] },
    report,
    source: "",
    status: "已载入缓存",
    error: false,
  };
  const listeners = new Set();
  const services = {
    getState: () => view,
    subscribe(listener) {
      listeners.add(listener);
      listener(view);
      return () => listeners.delete(listener);
    },
    scan: async () => report,
    loadCached: async () => report,
    importSnapshot: async () => {},
    loadChanges: async () => null,
    diagnostics: () => ({}),
    preferences: { get: async () => null, set: async () => {} },
  };
  const panel = mount({ document: window.document, services });
  try {
    panel.show();
    const ui = window.document.querySelector("#yjcm-stargazer-root").shadowRoot;
    assert.match(ui.querySelector(".launch").textContent, /观星问计/);
    assert.equal(ui.querySelector(".panel").getAttribute("aria-label"), "观星问计活动表格");
    assert.equal(ui.querySelector(".panel h1").textContent, "观星问计");
    const styleText = ui.querySelector("style").textContent;
    assert.match(styleText, /\.panel>\.content\{grid-row:4\}/);
    assert.match(styleText, /\.panel>\.footer\{grid-row:5\}/);
    const authorLinks = [...ui.querySelectorAll(".author-links a")];
    assert.deepEqual(
      authorLinks.map((link) => [link.textContent, link.href]),
      [
        ["作者@CDphantom", "https://space.bilibili.com/323588945"],
        ["支持作者", "https://ifdian.net/a/CDphantom"],
      ],
    );
    for (const link of authorLinks) {
      assert.ok(ui.querySelector(".heading").contains(link));
      assert.equal(link.target, "_blank");
      assert.match(link.rel, /noopener/);
      assert.match(link.rel, /noreferrer/);
    }
    assert.equal(ui.querySelector(".tools .author-links"), null);
    const tab = ui.querySelector(".tab");
    const note = ui.querySelector(".page-note");
    assert.equal(note.textContent, "特别鸣谢 @gosong @馆叔 @暗鹊");
    assert.equal(note.querySelectorAll('a[target="_blank"][rel="noopener noreferrer"]').length, 3);
    assert.equal(ui.querySelector(".author-links button").textContent, "加入交流群");
    for (const [value, expected] of Object.entries({
      upcoming: "此身抱薪，可负丹鼎，五十四年春秋昭炎汉长明",
      intel: "君同日月，国若山河，吾不敢舍昼夜",
      landlord: "这千里凉州，我董卓便是天",
      draws: "行文论七子，建安有贤，千秋之幸",
      audio: "三界无公道，四海我独行",
    })) {
      tab.value = value;
      tab.dispatchEvent(new window.Event("change", { bubbles: true }));
      assert.equal(note.textContent, expected);
    }
    tab.value = "landlord";
    tab.dispatchEvent(new window.Event("change", { bubbles: true }));
    assert.equal(tab.value, "landlord");
    const categoryTabs = ui.querySelector(".category-tabs");
    assert.equal(categoryTabs.hidden, true);
    assert.equal(categoryTabs.innerHTML, "");
    assert.match(
      ui.querySelector("style").textContent,
      /\.category-tabs\[hidden\]\{display:none\}/,
    );
    assert.doesNotMatch(ui.querySelector(".content").textContent, /调整后/);
    assert.match(ui.querySelector(".content").textContent, /匹配分/);
    assert.equal(
      (ui.querySelector(".content").innerHTML.match(/class="intel-score-card/g) || [])
        .length,
      54,
    );
    assert.match(ui.querySelector(".page").textContent, /1 \/ 2 页 · 60 条记录/);
    const sort = ui.querySelector("[data-landlord-sort]");
    assert.ok(sort);
    sort.value = "match-asc";
    sort.dispatchEvent(new window.Event("change", { bubbles: true }));
    assert.match(
      ui.querySelector(".intel-score-grid .intel-score-card").innerHTML,
      /图鉴01/,
    );
    const filter = ui.querySelector("[data-landlord-filter]");
    filter.value = "missing";
    filter.dispatchEvent(new window.Event("change", { bubbles: true }));
    assert.match(ui.querySelector(".page").textContent, /1 \/ 1 页 · 1 条记录/);
    assert.match(ui.querySelector(".content").textContent, /未配置/);
    const resetFilter = ui.querySelector("[data-landlord-filter]");
    resetFilter.value = "";
    resetFilter.dispatchEvent(new window.Event("change", { bubbles: true }));
    assert.match(ui.querySelector(".page").textContent, /1 \/ 2 页 · 60 条记录/);
    const resetSort = ui.querySelector("[data-landlord-sort]");
    resetSort.value = "match-desc";
    resetSort.dispatchEvent(new window.Event("change", { bubbles: true }));
    ui.querySelector('[data-act="next"]').click();
    assert.match(ui.querySelector(".page").textContent, /2 \/ 2 页 · 60 条记录/);
    assert.equal(
      (ui.querySelector(".content").innerHTML.match(/class="intel-score-card/g) || [])
        .length,
      6,
    );
    const avatar = ui.querySelector(".intel-avatar img");
    assert.ok(avatar);
    avatar.dispatchEvent(new window.Event("error"));
    assert.equal(avatar.hidden, true);
    tab.value = "intel";
    tab.dispatchEvent(new window.Event("change", { bubbles: true }));
    assert.match(ui.querySelector(".intro, .intel-pager-tabs").textContent, /未上线候选 2/);
    const apply = ui.querySelector('[data-general-filter="uncertain"]');
    apply.click();
    assert.match(ui.querySelector(".content").textContent, /待确认/);
    assert.match(ui.querySelector(".page").textContent, /1 \/ 1 页 · 1 条记录/);
    assert.match(ui.querySelector(".content").textContent, /alert\(1\)/);
    assert.doesNotMatch(ui.querySelector(".content").innerHTML, /<script>alert/);
    tab.value = "ongoing";
    tab.dispatchEvent(new window.Event("change", { bubbles: true }));
    assert.equal(ui.querySelector(".category-tabs").hidden, false);
    assert.match(ui.querySelector(".category-tabs").innerHTML, /全部活动/);
    // 修改配置地址后 controller 会清空报告；头部、统计、分页和快照都要复位。
    view.report = null;
    view.record = null;
    for (const listener of listeners) listener(view);
    assert.equal(ui.querySelector(".period-line").textContent, "一将成名 · 等待检测");
    assert.equal(ui.querySelector(".summary").innerHTML, "");
    assert.equal(ui.querySelector(".page").textContent, "");
    assert.equal(ui.querySelector('[data-act="prev"]').disabled, true);
    assert.equal(ui.querySelector('[data-act="next"]').disabled, true);
    assert.equal(ui.querySelector(".history").options.length, 1);
    assert.match(ui.querySelector(".content").textContent, /还没检测过活动/);
  } finally {
    panel.destroy();
    dom.window.close();
  }
});
