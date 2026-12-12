import { parseChinaTime } from "./core.mjs";

export const OFFICIAL_URL = "https://x.sanguosha.com/news/activity";
const DAY = 86400000;
const clean = (s) =>
  String(s || "")
    .replace(/\u00a0/g, " ")
    .replace(/[ \t]+/g, " ")
    .trim();
export function announcementLinks(doc) {
  return [...doc.querySelectorAll(".press-list a[href]")]
    .map((a) => ({
      url: new URL(a.getAttribute("href"), OFFICIAL_URL).href,
      title: clean(a.querySelector(".press-name")?.textContent).replace(
        /^活动\s*/,
        "",
      ),
    }))
    .filter(
      (a) =>
        /^https:\/\/x\.sanguosha\.com\/news\/\d+_\d+_\d+\.html$/.test(a.url) &&
        /\d+[./]\d+\s*[-~～—]\s*\d+[./]\d+/.test(a.title),
    );
}
export function classifyOfficial(name) {
  for (const [re, label] of [
    [
      /钜惠商城|商城钜惠|礼包商城|限时商品|皮肤.*直购|特惠商城|叠券折上折|特惠勋章/,
      "活动商店",
    ],
    [/精品返场|返场夺宝|皮肤返场/, "皮肤返场"],
    [/珍宝|武庙|宝玉/, "珍宝"],
    [/祈福/, "祈福"],
    [/纳贤|海纳百川/, "纳贤"],
    [/砸蛋|金蛋|银蛋/, "砸蛋"],
    [/消费/, "消费"],
    [/充值|累充|赐福/, "充值"],
    [/如意|签筒|福马/, "签筒"],
    [/锦绣商店/, "皮肤夺宝"],
    [/兑换|商城|商店|商品|礼包|勋章/, "商城兑换"],
    [/夺宝|皮肤|锦绣|霓裳/, "皮肤夺宝"],
    [/许愿/, "许愿"],
    [/福利|登录|长假|联动|修理/, "福利任务"],
  ])
    if (re.test(name)) return label;
  return "其他活动";
}
export function parseAnnouncement(
  doc,
  url,
  fetchedAt = new Date().toISOString(),
) {
  const titleNode = doc.querySelector(".press-title");
  const title = clean(titleNode?.childNodes[0]?.textContent);
  const content = doc.querySelector(".press-content");
  if (!title || !content) throw new Error("官网公告结构未识别");
  const year = Number(url.match(/\/news\/(\d{4})/)?.[1]);
  const m = title.match(/(\d+)[./](\d+)\s*[-~～—]\s*(\d+)[./](\d+)/);
  if (!m || !year) throw new Error("公告标题没有活动周期");
  const date = (y, mo, day, end = false) =>
    `${y}-${String(mo).padStart(2, "0")}-${String(day).padStart(2, "0")} ${end ? "23:59:59" : "00:00:00"}`;
  const startRaw = date(year, m[1], m[2]),
    endRaw = date(year + (+m[3] < +m[1] ? 1 : 0), m[3], m[4], true);
  const start = parseChinaTime(startRaw),
    end = parseChinaTime(endRaw);
  if (start === null || end === null || end < start || end - start > 31 * DAY)
    throw new Error("公告周期无效");
  const sections = [];
  let major = "",
    active = null;
  const heading = (name) => {
    active = {
      name,
      major,
      category: classifyOfficial(major + " " + name),
      start,
      end,
      startRaw,
      endRaw,
      facts: [],
      tables: [],
      notes: [],
    };
    sections.push(active);
  };
  const line = (raw) => {
    const text = clean(raw);
    if (!text) return;
    if (/^[一二三四五六七八九十百]+、/.test(text)) {
      major = text.replace(/^[^、]+、/, "");
      heading(major);
      return;
    }
    const dates = [
      ...text.matchAll(/\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}/g),
    ].map((m) => m[0]);
    if (dates.length >= 2 && /时间/.test(text)) {
      if (active)
        Object.assign(active, {
          start: parseChinaTime(dates[0]),
          end: parseChinaTime(dates[1]),
          startRaw: dates[0],
          endRaw: dates[1],
        });
      return;
    }
    if (
      text.length <= 28 &&
      !/[。；：，！]/.test(text) &&
      !/^注|形态|动态|活动规则/.test(text) &&
      !/出场|待机|技能|闪避|出杀|传说|史诗|限定动态/.test(text)
    ) {
      heading(text.replace(/^\d+[.、]\s*/, ""));
      return;
    }
    // Extract factual task/reward statements only; narrative prose and biographies are not republished.
    if (active && /可领取奖励|可获得奖励|累计充值\d+元宝激活/.test(text))
      active.facts.push(text);
    else if (
      active &&
      /(?:自选宝箱|自选礼包)[：:]/.test(text) &&
      /皮肤|霓裳|返场/.test(major + " " + active.name)
    )
      active.notes.push(text);
  };
  function walk(node) {
    if (node.nodeType === 3) {
      node.textContent.split("\n").forEach(line);
      return;
    }
    if (node.nodeType !== 1) return;
    if (node.tagName === "TABLE") {
      if (!active || /新品武将/.test(major)) return;
      const grid = [];
      [...node.rows].forEach((tr, r) => {
        grid[r] ||= [];
        let c = 0;
        for (const td of tr.cells) {
          while (grid[r][c] !== undefined) c++;
          const value = clean(td.textContent);
          for (let i = 0; i < td.rowSpan; i++)
            for (let j = 0; j < td.colSpan; j++) {
              grid[r + i] ||= [];
              grid[r + i][c + j] = value;
            }
          c += td.colSpan;
        }
      });
      if (grid.length > 1)
        active.tables.push({ headers: grid[0], rows: grid.slice(1) });
      return;
    }
    if (/^(SCRIPT|STYLE|IMG|VIDEO)$/.test(node.tagName)) return;
    if (!node.querySelector("table") && /^(P|H[1-6])$/.test(node.tagName)) {
      const clone = node.cloneNode(true);
      clone.querySelectorAll("br").forEach((b) => b.replaceWith("\n"));
      const text = clean(clone.textContent);
      if (
        node.tagName === "P" &&
        node.querySelector("strong") &&
        text.length < 35 &&
        !/时间|奖励|注：|元宝|传说|史诗/.test(text)
      )
        heading(text.replace(/^\d+[.、]\s*/, ""));
      else clone.textContent.split("\n").forEach(line);
      return;
    }
    for (const child of node.childNodes) walk(child);
  }
  walk(content);
  return {
    url,
    title,
    start,
    end,
    startRaw,
    endRaw,
    fetchedAt,
    sections: sections.filter(
      (s) =>
        (s.facts.length || s.tables.length || s.notes.length) &&
        s.start !== null &&
        s.end !== null &&
        s.end - s.start <= 31 * DAY &&
        s.start >= start &&
        s.end <= end + DAY,
    ),
  };
}
export function selectOfficialCache(bundled, cached) {
  const cachedAt = Date.parse(cached?.fetchedAt);
  const bundledAt = Date.parse(bundled.fetchedAt);
  if (!Array.isArray(cached?.articles) || !Number.isFinite(cachedAt))
    return bundled;
  if (
    cachedAt > bundledAt ||
    (cachedAt === bundledAt &&
      (cached.parserVersion ?? 0) >= (bundled.parserVersion ?? 0))
  )
    return cached;
  return bundled;
}

export async function fetchOfficial(parse, fetchText, now = Date.now()) {
  const links = announcementLinks(parse(await fetchText(OFFICIAL_URL)));
  if (!links.length) throw new Error("官网活动列表未识别");
  const result = [];
  for (const link of links.slice(0, 4)) {
    const article = parseAnnouncement(
      parse(await fetchText(link.url)),
      link.url,
    );
    result.push(article);
    if (article.start <= now && article.end >= now) break;
  }
  return {
    parserVersion: 2,
    fetchedAt: new Date().toISOString(),
    articles: result,
  };
}
export function selectPeriod(official, now) {
  const articles = official?.articles || [];
  const current = articles
    .filter((a) => a.start <= now && a.end >= now)
    .sort((a, b) => b.start - a.start)[0];
  if (!current)
    return {
      verified: false,
      message: "未取得覆盖今天的官网活动公告，请更新公告后检测。",
      current: null,
      next: null,
    };
  const nextStart = current.end + 1000;
  const next = articles
    .filter((a) => a.start >= nextStart)
    .sort((a, b) => a.start - b.start)[0];
  return {
    verified: true,
    current,
    nextStart,
    nextEnd: next?.end ?? nextStart + 7 * DAY - 1000,
    next: next || null,
    message: next
      ? "下期范围按官网公告。"
      : "下期从当期结束后起筛选 7 天；这是候选检索窗口，下期正式结束时间尚待公告。",
  };
}
