// 武将资料与斗地主图鉴的纯渲染模块：面板和导出报告共用，避免两处口径漂移。
// 数据来自 general-intelligence.mjs；matchScore 只认竞技配置分，缺失显示“未配置”，0 保留。
import { escapeHTML as e } from "./html.mjs";

export const GENERAL_FILTERS = [
  ["all", "未上线候选"],
  ["soon", "即将上线"],
  ["trial", "近期体验"],
  ["uncertain", "待确认"],
  ["archive", "历史 / 已上线"],
];

export const LANDLORD_SORTS = [
  ["match-desc", "匹配分 ↓"],
  ["match-asc", "匹配分 ↑"],
  ["display-desc", "标明分 ↓"],
  ["display-asc", "标明分 ↑"],
  ["name-asc", "按武将姓名"],
];

const LANDLORD_PAGE_SIZE = 54;
const GENERAL_PAGE_SIZE = 12;

export const scoreText = (value) => (value == null ? "未配置" : String(value));
const scoreHTML = (value) =>
  value == null
    ? '<span class="intel-score-missing">未配置</span>'
    : e(value);

const formatTime = (value) =>
  value == null
    ? "时间未知"
    : new Date(value + 8 * 3600000).toISOString().slice(0, 16).replace("T", " ");

const portraitSafe = (url) =>
  /^https:\/\/web\.sanguosha\.com\/10\/pc\/res\/assets\/runtime\/general\/head\/\d+\.png$/.test(
    url || "",
  );

function portraitHTML(row) {
  const fallback = e(
    Array.from(String(row.name || "将").trim())[0] || "将",
  );
  return `<span class="intel-avatar" aria-hidden="true"><span class="intel-avatar-fallback">${fallback}</span>${
    portraitSafe(row.portrait)
      ? `<img src="${e(row.portrait)}" alt="" width="28" height="28" loading="lazy" decoding="async" draggable="false">`
      : ""
  }</span>`;
}

function skillList(g) {
  return (g.skills || [])
    .map(
      (skill) =>
        `<section><b>${e(skill.name)}</b><p>${e(skill.description)}</p></section>`,
    )
    .join("");
}

export function generalIntelCard(g) {
  const badges =
    (g.soon ? '<strong class="intel-badge">即将上线 · 下期候选</strong>' : "") +
    (g.nextTrial ? '<span class="tag">下期体验奖励</span>' : "");
  const evidence = (g.evidence || []).length
    ? `<div class="intel-evidence">下期关联：${g.evidence
        .map(
          (entry) =>
            `${e(entry.group)} / ${e(entry.section)}${
              entry.trial ? "（体验卡）" : entry.viaPool ? "（奖池候选）" : ""
            }`,
        )
        .join(
          "；",
        )}<br><small>根据下期活动线索推测，具体以上线为准。</small></div>`
    : "";
  const trials = (g.trialCards || []).length
    ? `<details class="intel-trials"><summary>体验卡信息（${g.trialCards.length}）</summary>${g.trialCards
        .map(
          (item) =>
            `<p>${e(item.name)}${
              item.duration
                ? " · " + e(Math.round(item.duration / 86400)) + " 天"
                : ""
            }${item.start ? " · 开始 " + e(formatTime(item.start)) : ""}${
              item.end
                ? " · 截止 " + e(formatTime(item.end))
                : ""
            }</p>`,
        )
        .join("")}</details>`
    : "";
  const hp =
    g.initialHp == null
      ? "未公开"
      : e(g.initialHp) +
        (g.hp != null && g.hp !== g.initialHp ? " / 上限 " + e(g.hp) : "");
  return `<article class="card intel-general${g.soon ? " intel-soon" : ""}"><div class="intel-heading"><h3>${e(g.name)}</h3><span class="tag">${e(g.status)}</span>${badges}</div><p class="muted">${e(g.country)} · ${e(g.gender)} · 体力 ${hp} · 编号 ${e(g.id)}</p><p class="muted">${e(g.reason)}${
    g.scheduled
      ? " · 预计开放 " + e(g.releaseRaw)
      : g.releaseAt
        ? " · 正式日期未定"
        : ""
  }</p>${
    g.timelineSource
      ? `<p class="muted intel-time-basis">${e(g.timelineSource)}${
          g.timelineAt != null ? " · " + e(formatTime(g.timelineAt)) : ""
        }</p>`
      : ""
  }${evidence}<div class="intel-skills">${skillList(g) || '<p class="muted">当前配置未公开技能。</p>'}</div>${trials}</article>`;
}

export function landlordCard(row) {
  return `<article class="intel-score-card${row.matchScore == null ? " intel-score-missing-card" : ""}" data-general-id="${e(row.id)}"><div class="intel-mini-heading">${portraitHTML(row)}<div class="intel-mini-title"><b title="${e(row.name)}">${e(row.name)}</b><small>#${e(row.id)}</small></div></div><div class="intel-score-values"><div><span>标明分</span><b>${scoreHTML(row.displayScore)}</b></div><div><span>匹配分</span><strong>${scoreHTML(row.matchScore)}</strong></div></div></article>`;
}

export function generalIntelTabs(intel, filter) {
  return GENERAL_FILTERS.map(([value, name]) => {
    const count =
      value === "all"
        ? intel?.unreleased?.length || 0
        : value === "soon"
          ? (intel?.unreleased || []).filter((g) => g.soon).length
          : value === "trial"
            ? (intel?.unreleased || []).filter((g) => g.trial).length
            : (intel?.generalArchive || []).filter((g) =>
                value === "uncertain"
                  ? g.category === "uncertain"
                  : g.category === "history",
              ).length;
    return `<button data-general-filter="${value}" aria-pressed="${filter === value}">${name} ${count}</button>`;
  }).join("");
}

function searchGeneral(g, query) {
  return [g.name, g.rawName, g.id, g.status, g.reason]
    .concat((g.skills || []).map((s) => s.name))
    .join(" ")
    .toLowerCase()
    .includes(query);
}

export function generalIntelPage(
  intel,
  { filter = "all", query = "", page = 0 } = {},
) {
  if (!intel) {
    return {
      html: '<div class="empty">这份记录里还没有武将资料，点「立即检测」刷新一下即可。</div>',
      page: 0,
      pages: 1,
      count: 0,
      pageSize: GENERAL_PAGE_SIZE,
    };
  }
  const q = String(query || "").trim().toLowerCase();
  let list;
  if (filter === "uncertain" || filter === "archive")
    list = (intel.generalArchive || []).filter((g) =>
      filter === "uncertain" ? g.category === "uncertain" : g.category === "history",
    );
  else list = intel.unreleased || [];
  if (filter === "soon") list = list.filter((g) => g.soon);
  if (filter === "trial") list = list.filter((g) => g.trial);
  if (q) list = list.filter((g) => searchGeneral(g, q));
  const pages = Math.max(1, Math.ceil(list.length / GENERAL_PAGE_SIZE));
  const current = Math.min(Math.max(0, page), pages - 1);
  const visible = list.slice(
    current * GENERAL_PAGE_SIZE,
    (current + 1) * GENERAL_PAGE_SIZE,
  );
  const empty = !intel.coverage?.hasGeneralTables
    ? "这次没读到武将资料，点「立即检测」刷新一下试试。"
    : "没有符合条件的武将。";
  return {
    html: visible.length
      ? `<div class="intel-grid">${visible.map(generalIntelCard).join("")}</div>`
      : `<div class="empty">${empty}</div>`,
    page: current,
    pages,
    count: list.length,
    pageSize: GENERAL_PAGE_SIZE,
  };
}

export function landlordControls(list, { filter = "", sort = "match-desc", count = 0 } = {}) {
  const scores = [
    ...new Set(
      (list || [])
        .map((row) => row.displayScore)
        .filter((value) => Number.isFinite(value)),
    ),
  ].sort((a, b) => a - b);
  return `<div class="intel-toolbar"><label>标明分 <select data-landlord-filter aria-label="标明分筛选"><option value="">全部</option><option value="missing"${
    filter === "missing" ? " selected" : ""
  }>匹配分未配置</option>${scores
    .map(
      (value) =>
        `<option value="${e(value)}"${String(filter) === String(value) ? " selected" : ""}>${e(value)}</option>`,
    )
    .join(
      "",
    )}</select></label><label>排序 <select data-landlord-sort aria-label="斗地主分数排序">${LANDLORD_SORTS.map(
    ([value, label]) =>
      `<option value="${value}"${sort === value ? " selected" : ""}>${label}</option>`,
  ).join(
    "",
  )}</select></label><span class="muted">共 <b>${e(count)}</b> 名 · 每页 ${LANDLORD_PAGE_SIZE} 名</span></div><details class="intel-score-sources"><summary>分数说明</summary><p>匹配分是游戏实际配对用的分数（没数据的显示「未配置」，0 分照常显示 0）；标明分是游戏里显示的斗地主分数。排序时没数据的武将排在最后。</p></details>`;
}

function searchLandlord(row, query) {
  return [
    row.name,
    row.aliases,
    row.id,
    row.displayScore,
    row.matchScore,
  ]
    .join(" ")
    .toLowerCase()
    .includes(query);
}

function sortLandlord(list, sort) {
  const field = sort.startsWith("display")
    ? "displayScore"
    : sort.startsWith("name")
      ? "name"
      : "matchScore";
  const direction = sort.endsWith("asc") ? 1 : -1;
  return [...list].sort((a, b) => {
    if (field === "name")
      return a.name.localeCompare(b.name, "zh-CN") || a.id - b.id;
    if (a[field] == null || b[field] == null)
      return (a[field] == null) - (b[field] == null) || a.id - b.id;
    return (
      (a[field] - b[field]) * direction ||
      a.name.localeCompare(b.name, "zh-CN") ||
      a.id - b.id
    );
  });
}

export function landlordPage(
  intel,
  { filter = "", sort = "match-desc", query = "", page = 0 } = {},
) {
  const all = intel?.landlord || [];
  const q = String(query || "").trim().toLowerCase();
  let list = all.filter(
    (row) =>
      (!filter ||
        (filter === "missing"
          ? row.matchScore == null
          : String(row.displayScore) === String(filter))) &&
      (!q || searchLandlord(row, q)),
  );
  list = sortLandlord(list, sort);
  const pages = Math.max(1, Math.ceil(list.length / LANDLORD_PAGE_SIZE));
  const current = Math.min(Math.max(0, page), pages - 1);
  const visible = list.slice(
    current * LANDLORD_PAGE_SIZE,
    (current + 1) * LANDLORD_PAGE_SIZE,
  );
  const empty = intel
    ? intel.coverage?.hasLandlordTable
      ? "没有符合条件的武将。"
      : "这次没读到斗地主分数，点「立即检测」刷新一下试试。"
    : "这份记录里还没有武将资料，点「立即检测」刷新一下即可。";
  return {
    html: intel
      ? landlordControls(all, { filter, sort, count: list.length }) +
        (visible.length
          ? `<div class="intel-score-grid">${visible.map(landlordCard).join("")}</div>`
          : `<div class="empty">${empty}</div>`)
      : `<div class="empty">${empty}</div>`,
    page: current,
    pages,
    count: list.length,
    pageSize: LANDLORD_PAGE_SIZE,
  };
}

export function generalIntelReportHTML(intel) {
  if (!intel)
    return '<p class="empty">这份记录里还没有武将资料，点「立即检测」刷新一下即可。</p>';
  if (!intel.coverage?.hasGeneralTables)
    return '<p class="empty">这次没读到武将资料，点「立即检测」刷新一下试试。</p>';
  const unreleased = intel.unreleased || [],
    archive = intel.generalArchive || [];
  return `<p class="muted">资料整理自游戏公开数据，未上线内容仅供参考，不代表官方一定会出。超过半年的体验记录、已上线或没写时间的武将归在下面归档里。</p><h3>未上线 / 体验候选（${unreleased.length}）</h3>${
    unreleased.map(generalIntelCard).join("") ||
    '<p class="empty">未发现未上线或近期体验武将。</p>'
  }<h3>预置与历史归档（${archive.length}）</h3>${
    archive.map(generalIntelCard).join("") ||
    '<p class="empty">没有归档记录。</p>'
  }`;
}

export function landlordReportHTML(intel) {
  if (!intel)
    return '<p class="empty">这份记录里还没有武将资料，点「立即检测」刷新一下即可。</p>';
  if (!intel.coverage?.hasLandlordTable)
    return '<p class="empty">这次没读到斗地主分数，点「立即检测」刷新一下试试。</p>';
  const rows = intel.landlord || [];
  return `<p class="muted">匹配分取自游戏基础数据（没数据的显示「未配置」，0 分照常显示 0），实际对局匹配时游戏还可能动态浮动。</p>${
    rows.length
      ? `<div class="table-wrap"><table><thead><tr><th>武将</th><th>编号</th><th>标明分</th><th>匹配分</th></tr></thead><tbody>${rows
          .map(
            (row) =>
              `<tr><td>${e(row.name)}</td><td>${e(row.id)}</td><td>${scoreHTML(row.displayScore)}</td><td><strong>${scoreHTML(row.matchScore)}</strong></td></tr>`,
          )
          .join("")}</tbody></table></div>`
      : '<p class="empty">斗地主分数表为空。</p>'
  }`;
}

export const INTEL_CSS = `.intel-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,380px),1fr));gap:14px}.intel-general{margin:0;padding:16px}.intel-heading{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.intel-heading h3{margin:0}.intel-soon{border-color:var(--yjcm-stargazer-goldBorder)}.intel-badge{color:var(--yjcm-stargazer-accent);font-size:12px}.intel-skills section{margin-top:10px}.intel-skills p{white-space:pre-wrap;line-height:1.8;font-size:13px;margin:4px 0}.intel-evidence{border-left:3px solid var(--yjcm-stargazer-goldBorder);padding:8px 12px;background:var(--yjcm-stargazer-tag);font-size:12px;line-height:1.7;margin:10px 0}.intel-trials{font-size:12px;margin-top:12px}.intel-time-basis{font-size:12px}.intel-toolbar{display:flex;justify-content:flex-start;align-items:center;gap:12px;flex-wrap:wrap;font-size:12px;margin:0 0 10px}.intel-toolbar>span{margin-left:auto}.intel-toolbar select{border:1px solid var(--yjcm-stargazer-border);border-radius:6px;background:var(--yjcm-stargazer-card);color:var(--yjcm-stargazer-text);padding:6px 10px;font:inherit}.intel-score-sources{font-size:11px;color:var(--yjcm-stargazer-muted);line-height:1.5;margin:0 0 8px}.intel-score-sources summary{cursor:pointer}.intel-score-sources p{margin:4px 0}.intel-score-grid{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:6px;align-content:start}.intel-score-card{box-sizing:border-box;min-width:0;min-height:62px;border:1px solid var(--yjcm-stargazer-border);border-radius:8px;background:var(--yjcm-stargazer-card);padding:5px 8px;display:flex;flex-direction:column;gap:3px;justify-content:space-between}.intel-score-card:hover{border-color:var(--yjcm-stargazer-goldBorder);background:var(--yjcm-stargazer-hover)}.intel-score-missing-card{border-style:dashed}.intel-mini-heading{display:flex;align-items:center;gap:7px;min-width:0}.intel-avatar{box-sizing:border-box;position:relative;display:block;flex:0 0 28px;width:28px;height:28px;overflow:hidden;border:1px solid var(--yjcm-stargazer-border);border-radius:6px;background:var(--yjcm-stargazer-tag)}.intel-avatar-fallback{display:grid;place-items:center;width:100%;height:100%;font-size:12px;color:var(--yjcm-stargazer-accent)}.intel-avatar img{position:absolute;inset:0;display:block;width:100%;height:100%;object-fit:cover}.intel-avatar img[hidden]{display:none}.intel-mini-title{display:flex;align-items:baseline;justify-content:space-between;gap:4px;min-width:0;flex:1}.intel-mini-title b{font-size:12px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}.intel-mini-title small{font-size:10px;color:var(--yjcm-stargazer-muted);white-space:nowrap;flex-shrink:0;opacity:.8}.intel-score-values{display:grid;grid-template-columns:1fr 1fr;gap:8px;align-items:baseline;font-variant-numeric:tabular-nums;line-height:18px}.intel-score-values>div{display:flex;align-items:baseline;gap:6px;min-width:0}.intel-score-values>div:last-child{justify-content:flex-end}.intel-score-values span{font-size:10px;color:var(--yjcm-stargazer-muted);white-space:nowrap}.intel-score-values b{font-size:14px;color:var(--yjcm-stargazer-accent);font-weight:600}.intel-score-values strong{font-size:16px;font-weight:700;color:var(--yjcm-stargazer-text)}.intel-score-missing{color:var(--yjcm-stargazer-muted);font-size:12px;font-weight:400}.intel-pager-tabs{display:flex;gap:4px;flex-wrap:wrap;margin:0 0 12px}.intel-pager-tabs button{padding:5px 9px;font-size:12px;background:transparent;border-color:transparent;color:var(--yjcm-stargazer-muted)}.intel-pager-tabs button[aria-pressed="true"]{background:var(--yjcm-stargazer-tag);color:var(--yjcm-stargazer-accent)}@media(max-width:1100px){.intel-score-grid{grid-template-columns:repeat(4,minmax(0,1fr))}}@media(max-width:760px){.intel-score-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}`;
