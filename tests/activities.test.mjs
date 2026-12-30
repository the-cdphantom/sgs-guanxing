import cachedOfficial from "./fixtures/october.mjs";
const isolatedOfficial = {
  articles: cachedOfficial.articles.map((a) => ({ ...a, sections: [] })),
};
import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { buildReport, parseChinaTime, reportMarkdown } from "../src/core.mjs";
import { fetchOfficial, parseAnnouncement, selectPeriod, selectOfficialCache } from "../src/official.mjs";
import { discoverConfig, diagnostics } from "../src/platform.mjs";
import { checkOfficial } from "../src/events.mjs";
import { installDrag } from "../src/drag.mjs";
const now = Date.parse("2026-10-03T08:00:00Z");
const snapshot = (rows) => ({
  schema: 2,
  source: "https://example.com/Config.sgs",
  hash: "a",
  capturedAt: new Date(now).toISOString(),
  tables: { "TaskConfig.sgs": { TaskConf: rows } },
});
const row = (id, start, end, name = "任务") => ({
  TaskID: id,
  TaskName: name,
  TaskStartTimeStr: start,
  TaskFinishEndTimeStr: end,
});
test("官网失联时按活动页签识别当期，跨期任务保留，未公告候选不冒充公告", () => {
  const data = snapshot([
    row(1, "2026-09-30", "2026-10-12", "跨两期"),
    row(2, "2026-10-08", "2026-10-11", "当期稍后"),
    row(3, "2026-10-11", "2026-10-15", "候选"),
    row(4, "2026-10-18", "2026-10-20", "过远"),
    row(5, "2026-10-01", "2026-10-31", "整月"),
  ]);
  const tab = { StartTimeStr: "2026-10-01", EndTimeStr: "2026-10-10 23:59:59" };
  data.tables["HolidayActivityConfig.sgs"] = {
    HolidayFirstTabConf: [tab, tab, { ...tab, EndTimeStr: "2026-10-04" }],
  };
  const expired = { articles: [{ start: 1, end: 2, sections: [] }] };
  const r = buildReport(null, data, { official: expired, now });
  assert.equal(r.period.current, null);
  assert.equal(r.period.nextStart, parseChinaTime("2026-10-11"));
  assert.deepEqual(r.ongoing.filter(e => e.table === "TaskConf").map(e => e.name), ["跨两期", "当期稍后"]);
  assert.deepEqual(r.upcoming.map(e => e.name), ["候选"]);
  assert.ok([...r.ongoing, ...r.upcoming].every(e => e.verification.status === "未核实"));
  assert.match(reportMarkdown(r), /未对照官网公告/);
  assert.ok(buildReport(null, data, { official: isolatedOfficial, now }).ongoing.some(e => e.name === "跨两期"));
});

test("无活动页签时仅将已开始的放入当期，最后一秒有效，七天外不作下期推断", () => {
  const data = snapshot([
    row(1, "2026-10-01", "2026-10-10 23:59:59", "当天结束"),
    row(2, "2026-10-11", "2026-10-12", "明日"),
    row(3, "2026-10-18", "2026-10-19", "远期"),
  ]);
  const midnight = parseChinaTime("2026-10-11");
  const before = buildReport(null, data, { now: midnight - 1, official: null });
  assert.deepEqual(before.ongoing.map(e => e.name), ["当天结束"]);
  assert.deepEqual(before.upcoming.map(e => e.name), ["明日"]);
  assert.equal(selectPeriod(isolatedOfficial, midnight - 1).verified, true);
  assert.deepEqual(buildReport(null, data, { now: midnight, official: isolatedOfficial }).ongoing.map(e => e.name), ["明日"]);
});

test("列表先当期后下期，忽略过期、损坏、站外和重复链接，单篇失败不抹掉另一期", async () => {
  const clock = parseChinaTime("2026-12-29");
  const titles = ["12.28-12.31", "1月1日至1月7日", "12.28～12.31"];
  const link = (id, date) => `<a href="/news/20261227_1_${id}.html?src=a"><b class="press-name">${date} 活动</b></a>`;
  const list = '<div class="press-list">' +
    [5,6,7,8].map(id => link(id, "12.1-12.5")).join("") +
    link(0, titles[0]) + link(0, titles[0]) + link(1, titles[1]) + link(2, titles[2]) +
    link(3, "12.31-12.32") + link(4, titles[1]).replace("/news", "https://example.org/news") + "</div>";
  const parse = h => new JSDOM(h).window.document;
  const read = async (fail, cache) => {
    const hits = [], rankPeriods = [];
    const o = await fetchOfficial(parse, async url => {
      if (url.endsWith("/activity")) return list;
      const id = Number(url.match(/_(\d+)\.html$/)[1]);
      hits.push(id);
      if (id === fail) throw new Error("blocked");
      if (id === 2) return "<html>unavailable</html>";
      return `<div class="press-title"><p>${titles[id]} 活动</p></div><div class="press-content"><p>一、活动</p></div>`;
    }, clock, cache, periods => rankPeriods.push(...periods));
    assert.equal(rankPeriods.filter(row => row.end < clock).length, 4);
    assert.deepEqual(o.rankPeriods, rankPeriods);
    assert.deepEqual(hits.sort(), [0, 1, 2]);
    assert.equal(o.partial, true);
    return o;
  };
  const both = await read();
  assert.equal(selectPeriod(both, clock).next.endRaw, "2027-01-07 23:59:59");
  const future = await read(0);
  const p = selectPeriod(future, clock);
  assert.equal(p.current, null);
  assert.equal(p.next.startRaw, "2027-01-01 00:00:00");
  assert.equal(selectPeriod(await read(1), clock).next, null);
  assert.equal((await read(1, both)).articles.length, 2);
  assert.equal(selectOfficialCache(both, { ...future, fetchedAt: "2030-01-01" }, clock).articles.length, 2);
});

test("官网分区时间兼容斜杠和中文日期，不把独立开放时间拉长至整期", () => {
  const dom = new JSDOM('<div class="press-title">12.15–12.18 活动</div><div class="press-content"><h2>一、充值活动</h2><p>活动时间：2026年12月15日 9:00 至 2026/12/16 23:59:59</p><p>累计充值300元宝，可获得奖励：元宝*1。</p></div>');
  const a = parseAnnouncement(dom.window.document, "https://x.sanguosha.com/news/20261214_1_1.html");
  assert.equal(a.sections[0].startRaw, "2026-12-15 09:00:00");
  assert.equal(a.sections[0].endRaw, "2026-12-16 23:59:59");
  dom.window.close();
});

test("渠道页沙箱屏蔽性能计时和静态地址时仍按所在目录读取配置", () => {
  for (const path of ["10", "x", "10th"]) {
    const page = {
      location: { href: `https://web.sanguosha.com/${path}/pc/index.php?lf=0` },
      get performance() { throw new Error("denied"); },
      get configCustomUrl() { throw new Error("denied"); },
      get staticRoot() { throw new Error("denied"); },
    };
    assert.equal(discoverConfig(page).url, `https://web.sanguosha.com/${path}/pc/res/config/Config.sgs`);
    assert.equal(diagnostics(page).via, "official-entry");
  }
});

test("当期内未开始任务归当期；过期、长期、缺失结束、跨月和下下期排除", () => {
  const r = buildReport(
    null,
    snapshot([
      row(1, "2026-10-08", "2026-10-10 23:59:59", "长假纪念"),
      row(2, "2026-10-11", "2026-10-11 23:59:59", "下期"),
      row(3, "2026-10-18", "2026-10-18 23:59:59", "下下期"),
      row(4, "2001-01-01", "2099-12-31", "长期"),
      row(5, "2026-10-01", "2026-10-02", "过期"),
      row(6, "2026-10-11", undefined, "无结束"),
      row(7, "2026-10-01", "2026-10-31", "月度"),
    ]),
    { now, official: isolatedOfficial },
  );
  assert.deepEqual(
    r.ongoing.map((e) => e.name),
    ["长假纪念"],
  );
  assert.deepEqual(
    r.upcoming.map((e) => e.name),
    ["下期"],
  );
  assert.equal(r.period.nextStart, parseChinaTime("2026-10-11 00:00:00"));
});
test("同一小活动归并档位，独立活动分开；到期旧公告不无限沿用", () => {
  const r = buildReport(
    null,
    snapshot([
      row(1, "2026-10-01", "2026-10-10", "单笔充值(1)"),
      row(2, "2026-10-02", "2026-10-10", "单笔充值(2)"),
      row(3, "2026-10-01", "2026-10-10", "金秋特惠"),
    ]),
    { now, official: isolatedOfficial },
  );
  assert.equal(r.activityGroups.ongoing.length, 2);
  assert.equal(
    r.activityGroups.ongoing.find((g) => g.name === "单笔充值").entries.length,
    2,
  );
  const expired = buildReport(null, snapshot([]), {
    now: Date.parse("2026-11-01T08:00:00Z"),
  });
  assert.equal(expired.period.verified, false);
});
test("官网公告解析跨年、独立时间、合并表格单元格；剔除长期小活动", () => {
  const dom = new JSDOM(
    `<div class="press-title">12.28-1.3 跨年活动<p>2026/12/27</p></div><div class="press-content"><h2>一、充值活动</h2><p><strong>单笔充值</strong></p><p>活动时间：2026-12-28 00:00:00 ~ 2027-01-03 23:59:59</p><p>单笔充值3000元宝，可领取奖励：测试道具*3，限完成1次。</p><table><tr><td>档位</td><td>奖励</td></tr><tr><td rowspan="2">3000</td><td>甲</td></tr><tr><td>乙</td></tr></table><p><strong>长期活动</strong></p><p>活动时间：2026-12-28 00:00:00 ~ 2027-12-31 23:59:59</p><p>累计消费1元宝，可领取奖励：道具*1，限完成1次。</p></div>`,
  );
  const a = parseAnnouncement(
    dom.window.document,
    "https://x.sanguosha.com/news/20261227_1_1.html",
  );
  assert.equal(a.endRaw, "2027-01-03 23:59:59");
  assert.equal(a.sections.length, 1);
  assert.deepEqual(a.sections[0].tables[0].rows, [
    ["3000", "甲"],
    ["3000", "乙"],
  ]);
  assert.equal(
    selectPeriod({ articles: [a] }, parseChinaTime("2027-01-01")).nextStart,
    parseChinaTime("2027-01-04"),
  );
  dom.window.close();
});
test("核对不将每日消费误配累计消费，不把同条件不同小活动当成已核实", () => {
  const entry = {
    name: "每日消费达到88888元宝",
    condition: "累计消费88888元宝",
    table: "TaskConf",
    group: "消费有礼",
    row: {},
    category: "消费",
    references: [{ name: "福袋", num: 1, path: "TaskReward[0].ItemID" }],
    start: 1,
    end: 2,
  };
  const article = {
    url: "https://x.sanguosha.com/news/test",
    sections: [
      {
        name: "每日消费",
        start: 1,
        end: 2,
        facts: ["每日消费达到88888元宝，可领取奖励：福袋*1，每日限完成1次。"],
      },
      {
        name: "累计消费",
        start: 1,
        end: 2,
        facts: ["累计消费达到88888元宝，可领取奖励：气泡*1，限完成1次。"],
      },
    ],
  };
  assert.equal(checkOfficial(entry, article).status, "条件/奖励一致");
  const coupon = {
    ...entry,
    references: [
      { name: "金秋抵价券(3000-1500)", num: 1, path: "TaskReward[0].ItemID" },
    ],
  };
  const couponArticle = {
    sections: [
      {
        name: "每日消费",
        start: 1,
        end: 2,
        facts: [
          "每日消费达到88888元宝，可领取奖励：金秋抵价券(3000-1500)*1，每日限完成1次。",
        ],
      },
    ],
  };
  assert.equal(checkOfficial(coupon, couponArticle).status, "条件/奖励一致");
  assert.equal(
    checkOfficial(
      {
        ...entry,
        name: "每日登录",
        group: "修理时光机",
        condition: "每日登录游戏",
      },
      {
        sections: [
          {
            name: "美食大盗",
            facts: ["每日登录游戏，可领取奖励：枫叶*1，每日限完成1次。"],
          },
        ],
      },
    ).status,
    "未核实",
  );
});
test("拖动句柄内的按钮保留点击，不触发拖动或指针捕获", async () => {
  const dom = new JSDOM(
    '<div id="host"><div id="handle"><button id="inner">收起</button></div></div>',
    { pretendToBeVisual: true },
  );
  const w = dom.window;
  const host = w.document.querySelector("#host"),
    handle = w.document.querySelector("#handle"),
    inner = w.document.querySelector("#inner");
  let captured = 0,
    saved,
    clicked = 0;
  handle.setPointerCapture = () => captured++;
  handle.getBoundingClientRect = () => ({
    left: 10,
    top: 10,
    width: 160,
    height: 40,
  });
  inner.onclick = () => clicked++;
  installDrag(host, handle, {
    win: w,
    load: () => null,
    save: (position) => {
      saved = position;
    },
  });
  const pointer = (type, x, y) => {
    const ev = new w.MouseEvent(type, {
      clientX: x,
      clientY: y,
      button: 0,
      bubbles: true,
      cancelable: true,
    });
    Object.defineProperty(ev, "pointerId", { value: 1 });
    inner.dispatchEvent(ev);
  };
  pointer("pointerdown", 20, 20);
  pointer("pointermove", 120, 120);
  pointer("pointerup", 120, 120);
  inner.dispatchEvent(new w.MouseEvent("click", { bubbles: true, detail: 1 }));
  assert.equal(captured, 0);
  assert.equal(saved, undefined);
  assert.equal(host.style.left, "");
  assert.equal(clicked, 1);
  dom.window.close();
});

test("拖动保存、抑制误点、轻点打开、窗口缩小时限制在视口内", async () => {
  const dom = new JSDOM('<div id="host"><button>打开</button></div>', {
    pretendToBeVisual: true,
  });
  const w = dom.window;
  const host = w.document.querySelector("#host"),
    button = host.firstChild;
  let saved,
    clicks = 0;
  button.getBoundingClientRect = () => ({
    left: 20,
    top: 20,
    width: 120,
    height: 40,
  });
  installDrag(host, button, {
    win: w,
    load: () => ({ x: 99999, y: 99999 }),
    save: (p) => {
      saved = p;
    },
  });
  button.onclick = () => clicks++;
  await Promise.resolve();
  assert.equal(host.style.left, w.innerWidth - 120 + "px");
  const pointer = (type, x, y) => {
    const ev = new w.MouseEvent(type, {
      clientX: x,
      clientY: y,
      button: 0,
      bubbles: true,
      cancelable: true,
    });
    Object.defineProperty(ev, "pointerId", { value: 1 });
    button.dispatchEvent(ev);
  };
  pointer("pointerdown", 30, 30);
  pointer("pointermove", 230, 130);
  pointer("pointerup", 230, 130);
  button.dispatchEvent(new w.MouseEvent("click", { detail: 1 }));
  assert.deepEqual(saved, { x: 220, y: 120 });
  assert.equal(clicks, 0);
  pointer("pointerdown", 30, 30);
  pointer("pointerup", 30, 30);
  button.dispatchEvent(new w.MouseEvent("click", { detail: 1 }));
  assert.equal(clicks, 1);
  w.innerWidth = 150;
  w.innerHeight = 90;
  w.dispatchEvent(new w.Event("resize"));
  assert.equal(host.style.left, "30px");
  assert.equal(host.style.top, "50px");
  // 缩小窗口后仍能从被夹到边缘的位置拖回来，并保存新位置。
  pointer("pointerdown", 30, 50);
  pointer("pointermove", 40, 70);
  pointer("pointerup", 40, 70);
  assert.deepEqual(saved, { x: 30, y: 40 });
  assert.equal(host.style.left, "30px");
  assert.equal(host.style.top, "40px");
  pointer("pointerdown", 40, 70);
  pointer("pointerup", 40, 70);
  button.dispatchEvent(new w.MouseEvent("click", { detail: 1 }));
  assert.equal(clicks, 2);
  dom.window.close();
});
