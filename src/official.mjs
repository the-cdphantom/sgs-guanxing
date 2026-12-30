import { parseChinaTime, timeRange } from "./core.mjs";

export const OFFICIAL_URL = "https://x.sanguosha.com/news/activity";
const DAY = 86400000;
const clean = (s) =>
  String(s || "")
    .replace(/\u00a0/g, " ")
    .replace(/[ \t]+/g, " ")
    .trim();
const cycle = /(\d{1,2})[./月](\d{1,2})日?\s*[-~～—–至]\s*(\d{1,2})[./月](\d{1,2})日?/;
export function announcementLinks(doc) {
  const links = new Map();
  for (const a of doc.querySelectorAll(".press-list a[href], a[href] .press-name")) {
    const anchor = a.closest("a");
    let url;
    try {
      url = new URL(anchor.getAttribute("href"), OFFICIAL_URL);
    } catch { continue; }
    if (url.origin !== "https://x.sanguosha.com" || url.username || url.password ||
        !/^\/news\/\d{8}_\d+_\d+\.html$/.test(url.pathname)) continue;
    const title = clean(anchor.querySelector(".press-name")?.textContent || anchor.textContent).replace(/^活动\s*/, "");
    const href = url.origin + url.pathname;
    if (cycle.test(title)) links.set(href, { url: href, title });
  }
  return [...links.values()];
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
function cycleRange(title, url) {
  const issued = url.match(/\/news\/(\d{4})(\d{2})/);
  const m = title.match(cycle);
  if (!m || !issued) throw new Error("公告标题没有活动周期");
  const year = +issued[1] + (+issued[2] === 12 && +m[1] === 1 ? 1 :
    +issued[2] === 1 && +m[1] === 12 ? -1 : 0);
  const date = (y, mo, day, end = false) =>
    `${y}-${String(mo).padStart(2, "0")}-${String(day).padStart(2, "0")} ${end ? "23:59:59" : "00:00:00"}`;
  const startRaw = date(year, m[1], m[2]),
    endRaw = date(year + (+m[3] < +m[1] ? 1 : 0), m[3], m[4], true);
  const start = parseChinaTime(startRaw),
    end = parseChinaTime(endRaw);
  if (start === null || end === null || end < start || end - start > 31 * DAY)
    throw new Error("公告周期无效");
  return { start, end, startRaw, endRaw };
}
export function parseAnnouncement(doc, url, fetchedAt = new Date().toISOString()) {
  const titleNode = doc.querySelector(".press-title")?.cloneNode(true);
  titleNode?.querySelectorAll(".detail-time").forEach(node => node.remove());
  titleNode?.querySelectorAll("p").forEach(node => {
    if (!cycle.test(node.textContent)) node.remove();
  });
  const title = clean(titleNode?.textContent);
  const content = doc.querySelector(".press-content");
  if (!title || !content?.textContent.trim()) throw new Error("官网公告结构未识别");
  const { start, end, startRaw, endRaw } = cycleRange(title, url);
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
    const dates = Array.from(
      text.matchAll(/(\d{4})[-/年](\d{1,2})[-/月](\d{1,2})日?\s+(\d{1,2}):(\d{2})(?::(\d{2}))?/g),
      ([, y, mo, d, h, mi, sec = "00"]) =>
        `${y}-${mo.padStart(2, "0")}-${d.padStart(2, "0")} ${h.padStart(2, "0")}:${mi}:${sec}`,
    );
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
        s.start <= s.end && s.start <= end && s.end >= start,
    ),
  };
}
function retainPeriods(articles, backup, now) {
  for (const a of backup?.articles || [])
    if (a?.end >= now && Array.isArray(a.sections) &&
        !articles.some(b => b.start === a.start || b.url === a.url))
      articles.push(a);
  return articles;
}

export function selectOfficialCache(bundled, cached, now = Date.now()) {
  const cachedAt = Date.parse(cached?.fetchedAt);
  const bundledAt = Date.parse(bundled.fetchedAt);
  if (!Array.isArray(cached?.articles) || !Number.isFinite(cachedAt))
    return bundled;
  const newer = cachedAt > bundledAt ||
    (cachedAt === bundledAt &&
      (cached.parserVersion ?? 0) >= (bundled.parserVersion ?? 0));
  const primary = newer ? cached : bundled;
  const articles = retainPeriods([...primary.articles], newer ? bundled : cached, now);
  return articles.length === primary.articles.length ? primary : { ...primary, articles };
}

export async function fetchOfficial(parse, fetchText, now = Date.now(), cached, onRankPeriods) {
  now = Math.floor(now / 1000) * 1000;
  const links = announcementLinks(parse(await fetchText(OFFICIAL_URL)));
  // Select by dates before limiting requests. Pinned posts may precede either issue.
  const current = [], future = [], rankPeriods = [];
  for (const { title, url } of links) {
    let range;
    try { range = cycleRange(title, url); } catch { continue; }
    rankPeriods.push({ ...range, url, title, fetchedAt: new Date().toISOString() });
    if (range.end >= now)
      (range.start <= now ? current : future).push({ ...range, url });
  }
  onRankPeriods?.(rankPeriods);
  const selected = [
    ...current.sort((a, b) => b.start - a.start).slice(0, 2),
    ...future.sort((a, b) => a.start - b.start).slice(0, 2),
  ];
  const results = await Promise.allSettled(selected.map(async ({ url }) =>
    parseAnnouncement(parse(await fetchText(url)), url)));
  const articles = results.filter(r => r.status === "fulfilled" && r.value.end >= now)
    .map(r => r.value);
  if (!articles.length) throw new Error("未取得有效的活动公告");
  return {
    parserVersion: 3,
    partial: results.some(r => r.status === "rejected"),
    fetchedAt: new Date().toISOString(),
    articles: retainPeriods(articles, cached, now),
    rankPeriods,
  };
}

// Only use the shared holiday tab schedule, never an individual task's expiry.
function tabEnd(tabs, now) {
  const counts = new Map();
  for (const row of Array.isArray(tabs) ? tabs : []) {
    if (!row) continue;
    const { start, end } = timeRange(row);
    if (start != null && start <= now && end >= now && end - start < 28 * DAY)
      counts.set(end, (counts.get(end) || 0) + 1);
  }
  return [...counts].sort(([a, n], [b, m]) => m - n || a - b)[0]?.[0];
}

export function selectPeriod(official, now, holiday) {
  now = Math.floor(now / 1000) * 1000;
  const articles = (official?.articles || []).filter(a =>
    a && Number.isFinite(a.start) && Number.isFinite(a.end) && a.end >= a.start);
  const current = articles
    .filter((a) => a.start <= now && a.end >= now)
    .sort((a, b) => b.start - a.start)[0];
  const boundary = current?.end ?? tabEnd(holiday?.HolidayFirstTabConf, now)
    ?? tabEnd(holiday?.HolidaySecondTabConf, now);
  const candidate = articles
    .filter((a) => a.start > (current?.end ?? now))
    .sort((a, b) => a.start - b.start)[0];
  const next = candidate?.start <= (boundary ?? now) + 7 * DAY ? candidate : null;
  const currentEnd = next ? Math.min(boundary ?? Infinity, next.start - 1000) : boundary ?? now;
  const nextStart = currentEnd + 1000;
  return {
    verified: !!current,
    current: current || null,
    currentEnd,
    nextStart,
    nextEnd: next?.end ?? nextStart + 7 * DAY - 1000,
    next,
    message: (current ? "" : "当期按游戏配置显示，未对照官网公告。") +
      (next ? "下期范围按官网公告。" : "下期列出随后 7 天的配置候选，未对照官网公告。"),
  };
}
