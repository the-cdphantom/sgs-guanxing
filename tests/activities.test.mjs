import cachedOfficial from "../src/official-cache.json" with { type: "json" };
const isolatedOfficial = {
  articles: cachedOfficial.articles.map((a) => ({ ...a, sections: [] })),
};
import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { buildReport, parseChinaTime } from "../src/core.mjs";
import { parseAnnouncement, selectPeriod } from "../src/official.mjs";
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
