import { THEME_CSS, normalizeTheme } from "./theme.mjs";
import { chinaTime, plain } from "./core.mjs";
import { groupEvents, rewardGroups } from "./events.mjs";
import { escapeHTML } from "./html.mjs";
import {
  INTEL_CSS,
  generalIntelReportHTML,
  landlordReportHTML,
} from "./intel-view.mjs";
export { escapeHTML };
const e = escapeHTML;
export const CSS = `${THEME_CSS}
:host{all:initial;color:var(--yjcm-stargazer-text);font:14px/1.6 "Microsoft YaHei",sans-serif;color-scheme:var(--yjcm-stargazer-scheme)}*{box-sizing:border-box}button,input,select{font:inherit}button{cursor:pointer;border:1px solid var(--yjcm-stargazer-goldBorder);border-radius:7px;background:var(--yjcm-stargazer-button);color:var(--yjcm-stargazer-accent);padding:7px 12px}button:hover{background:var(--yjcm-stargazer-hover)}button:disabled{opacity:.45;cursor:wait}input,select{background:var(--yjcm-stargazer-input);color:var(--yjcm-stargazer-text);border:1px solid var(--yjcm-stargazer-border);border-radius:6px;padding:7px}h1,h2,h3,p{margin:0 0 12px}h1{font-size:26px;color:var(--yjcm-stargazer-accent)}h2{font-size:19px;margin-top:22px}small,.muted{color:var(--yjcm-stargazer-muted)}.header{display:flex;justify-content:space-between;gap:16px;align-items:center}.toolbar{display:flex;gap:8px;flex-wrap:wrap;margin:15px 0}.stats{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin:18px 0}.stat{background:var(--yjcm-stargazer-stat);padding:12px;border:1px solid var(--yjcm-stargazer-border);border-radius:10px}.stat b{display:block;color:var(--yjcm-stargazer-accent);font-size:25px}.notice{border-left:3px solid var(--yjcm-stargazer-goldBorder);padding:10px 14px;background:var(--yjcm-stargazer-notice);color:var(--yjcm-stargazer-noticeText)}.error{color:var(--yjcm-stargazer-bad);white-space:pre-wrap}.source{overflow-wrap:anywhere;font-size:12px}.card{border:1px solid var(--yjcm-stargazer-border);border-radius:10px;background:var(--yjcm-stargazer-card);margin:10px 0;padding:14px}.card h3{font-size:16px}.tag{display:inline-block;border-radius:5px;background:var(--yjcm-stargazer-tag);color:var(--yjcm-stargazer-accent);padding:1px 7px;font-size:12px;margin-right:8px}.time{color:var(--yjcm-stargazer-time)}.refs{color:var(--yjcm-stargazer-muted);margin:8px 0}.empty{color:var(--yjcm-stargazer-muted);padding:22px;border:1px dashed var(--yjcm-stargazer-border);border-radius:10px}summary{cursor:pointer;color:var(--yjcm-stargazer-accent)}pre{white-space:pre-wrap;overflow-wrap:anywhere;background:var(--yjcm-stargazer-code);padding:10px;max-height:350px;overflow:auto;font-size:12px}details{margin-top:8px}label{display:flex;gap:7px;align-items:center}section{margin:16px 0}.search{min-width:220px;flex:1}.content{overflow:auto;max-height:65vh;padding-right:6px}.status{color:var(--yjcm-stargazer-good);white-space:pre-wrap}.pager{display:flex;align-items:center;gap:12px;margin:12px 0}.general{border-color:var(--yjcm-stargazer-goldBorder)}@media(max-width:600px){.stats{grid-template-columns:repeat(2,1fr)}.header{align-items:flex-start}h1{font-size:22px}}
`;
export function eventCard(row) {
  return `<article class="card"><h3><span class="tag">${e(row.category)}</span>${e(row.group && row.group !== row.name ? row.group + " · " : "")}${e(row.name)}</h3><div class="time">${e(row.startRaw)} → ${e(row.endRaw || "结束时间未提供")} · ${e(row.status)}</div>${row.description ? `<p>${e(row.description)}</p>` : ""}<div class="refs">${row.references.map((r) => e(r.name) + (r.num !== null ? " × " + e(r.num) : "")).join(" · ")}</div>${(row.rewardPools || []).map((p) => `<details><summary>奖池预览（共 ${p.items.length} 种道具，仅看内容、不代表概率）</summary><p>${p.items.map((i) => e(i.name) + " × " + e(i.min ?? "?") + (i.max !== i.min ? "–" + e(i.max ?? "?") : "")).join("、")}</p></details>`).join("")}<small class="source">${e(row.file)} / ${e(row.table)} · ${e(row.id)}</small><details><summary>查看原始配置与字段来源</summary><pre>${e(JSON.stringify(row.row, null, 2))}</pre></details></article>`;
}
export function diffCard(row, kind) {
  return `<article class="card"><h3><span class="tag">${e(kind)}</span>${e(plain(row.row?.GeneralName || row.row?.ItemName || row.row?.Name || row.row?.TaskName || row.id))}</h3><small>${e(row.file)} / ${e(row.table)} · ${e(row.id)}</small><details><summary>${row.fields ? `查看 ${row.fields.length} 处字段变化` : "查看原始记录"}</summary><pre>${e(JSON.stringify(row.fields || row.row, null, 2))}</pre></details></article>`;
}
export function generalCard(g) {
  return `<article class="card general"><h3>${e(g.name)} <span class="tag">${e(g.status)}</span></h3><p>体力：${e(g.hp ?? "未提供")} · ${e(g.id)}</p>${g.skills.map((s) => `<p><b>${e(s.name)}</b>：${e(s.description)}</p>`).join("")}<small>${e(g.file)} / ${e(g.table)}</small></article>`;
}
export function summaryHTML(r) {
  const p = r.period;
  if (r.configFallback) {
    const note = "本次使用官网保底配置 " + r.source;
    r = { ...r, officialWarning: [note, r.officialWarning].filter(Boolean).join(" ") };
  }
  return `<div class="notice">${p?.current ? `当期：${e(p.current.startRaw)} → ${e(p.current.endRaw)}<br>下期检索：${e(chinaTime(p.nextStart))} → ${e(chinaTime(p.nextEnd))}（北京时间） · <a href="${e(p.current.url)}" target="_blank" rel="noopener noreferrer">官网公告</a>` : p ? "按游戏配置筛选" : "请重新检测更新报告"}<br>${e(p?.message || "")}${r.officialWarning ? `<br><span class="warning">${e(r.officialWarning)}</span>` : ""}</div><div class="stats"><div class="stat"><b>${(r.activityGroups?.ongoing || []).length}</b>当期小活动</div><div class="stat"><b>${(r.activityGroups?.upcoming || []).length}</b>下期预告</div><div class="stat"><b>${r.ongoing.filter((x) => x.verification?.status?.includes("差异")).length}</b>待核对差异</div><div class="stat"><b>${r.files}</b>配置文件</div></div><details><summary>检测：${e(chinaTime(Date.parse(r.generatedAt)))}（北京时间）· 数据说明</summary><p class="muted">${e(r.notice)}<br>${r.baseline ? "首次检测完成，以后再检测就能自动对比新变动。" : `新增 ${r.counts.added} / 修改 ${r.counts.modified} / 删除 ${r.counts.removed}`}<br>公告采集：${e(r.officialFetchedAt ? chinaTime(Date.parse(r.officialFetchedAt)) : "未取得")}</p><p class="source muted">来源：${e(r.source)}<br>SHA-256：${e(r.hash)}</p></details>`;
}
export const TABLE_CSS = `a{color:var(--yjcm-stargazer-link)}.table-wrap{overflow:auto;border:1px solid var(--yjcm-stargazer-border);border-radius:10px}table{width:100%;border-collapse:collapse;margin:0;background:var(--yjcm-stargazer-table)}th,td{border:0;border-bottom:1px solid var(--yjcm-stargazer-border);padding:12px 16px;text-align:left;vertical-align:top;overflow-wrap:anywhere}th{background:var(--yjcm-stargazer-thead);color:var(--yjcm-stargazer-muted);font-weight:500;white-space:nowrap}tbody tr:last-child td{border-bottom:0}.event-table{min-width:660px;table-layout:fixed}.event-table th:nth-child(1){width:27%}.event-table th:nth-child(2){width:36%}.event-table th:nth-child(3){width:23%}.event-table th:nth-child(4){width:14%}.catalog-table th:nth-child(1){width:24%}.catalog-table th:nth-child(2){width:17%}.catalog-table th:nth-child(3){width:43%}.catalog-table th:nth-child(4){width:16%}.warning{color:var(--yjcm-stargazer-warning)}.check-good{color:var(--yjcm-stargazer-good)}.check-bad{color:var(--yjcm-stargazer-bad)}.category-title{font-size:16px;color:var(--yjcm-stargazer-text);padding:2px 0 8px;margin-top:24px}.official-note{font-size:12px;color:var(--yjcm-stargazer-muted)}.card{scroll-margin-top:12px}.card summary{font-size:12px}.date-cell{font-size:12px}.event-card{border:0;background:transparent;padding:0;margin:0 0 24px}.event-card h3{display:flex;align-items:center;gap:9px;font-size:15px;color:var(--yjcm-stargazer-text);font-weight:600}.event-card .tag{font-size:11px;font-weight:400;background:var(--yjcm-stargazer-tag);color:var(--yjcm-stargazer-muted);margin:0}.event-card .group-time{font-size:12px;color:var(--yjcm-stargazer-muted);margin:0 0 10px}.event-card td .row-detail{margin-top:5px;color:var(--yjcm-stargazer-muted)}.event-card td small{font-size:12px;color:var(--yjcm-stargazer-muted)}.event-card .price{color:var(--yjcm-stargazer-accent);font-variant-numeric:tabular-nums}.evidence-label{font-size:12px;white-space:normal}`;
export function eventGroup(group) {
  const commerce = group.entries.every((row) => row.commerce);
  const sameTime = group.entries.every(
    (row) =>
      row.start === group.entries[0].start && row.end === group.entries[0].end,
  );
  const first = group.entries[0];
  const time =
    sameTime && first
      ? `${first.startRaw} — ${first.endRaw}`
      : "各档位时间见详情";
  const detail = (row) =>
    `<details class="row-detail"><summary>详情</summary><p>${e(row.description || row.condition)}</p><p>${e(row.startRaw)} — ${e(row.endRaw)} · ${e(row.status)}</p>${row.commerce?.requirements ? `<p>购买条件：${e(row.commerce.requirements)}</p>` : ""}<pre>${e(JSON.stringify({ record: row.row, conditions: row.conditionRows }, null, 2))}</pre></details>`;
  const evidence = (row) =>
    `<span class="evidence-label ${row.verification?.status?.includes("差异") ? "check-bad" : row.verification?.status === "条件/奖励一致" ? "check-good" : "muted"}">${e(row.verification?.status || "未核实")}</span><details class="row-detail"><summary>依据</summary>${e(row.verification?.detail || "暂无公告")}${row.verification?.url ? `<br><a href="${e(row.verification.url)}" target="_blank" rel="noopener noreferrer">查看公告</a>` : ""}</details>`;
  return `<article class="card event-card"><h3>${e(group.name)}<span class="tag">${e(group.category)}</span><small>${group.entries.length} 项</small></h3><p class="group-time">${e(time)}${first?.evidenceType === "announcement" ? " · 官网公告条目" : ""}</p><div class="table-wrap"><table class="event-table ${commerce ? "catalog-table" : ""}"><thead><tr>${(commerce ? ["商品", "售价 / 币种", "商品内容 / 限购", "依据"] : ["条件 / 档位", "奖励 / 内容", "次数 / 时段", "核对"]).map((h) => `<th>${h}</th>`).join("")}</tr></thead><tbody>${group.entries
    .map((row) => {
      if (commerce)
        return `<tr><td>${e(row.name)}${detail(row)}</td><td class="price">${e(row.commerce.price)}${row.commerce.originalPrice ? `<br><small>原价 ${e(row.commerce.originalPrice)}</small>` : ""}</td><td>${e(row.commerce.content)}<br><small>${e(row.limit)}${row.commerce.requirements ? " · " + e(row.commerce.requirements) : ""}</small></td><td>${evidence(row)}</td></tr>`;
      return `<tr><td>${e(row.condition || row.name)}${detail(row)}</td><td>${rewardGroups(
        row,
      )
        .map(
          (g) =>
            `<div>${g.label !== "奖励" ? `<small>${e(g.label)}</small><br>` : ""}${e(g.text).replace(/\n/g, "<br>")}</div>`,
        )
        .join(
          "",
        )}${(row.rewardPools || []).map((p) => `<details class="row-detail"><summary>奖池预览 · ${p.items.length} 项</summary>${p.items.map((i) => e(i.name) + " × " + e(i.min ?? "?") + (i.max !== i.min ? "–" + e(i.max ?? "?") : "")).join("、")}</details>`).join("")}</td><td>${e(row.limit)}${!sameTime ? `<br><small>${e(row.startRaw)}<br>至 ${e(row.endRaw)}</small>` : ""}${/待开放|下期/.test(row.status) ? `<br><small>${e(row.status)}</small>` : ""}</td><td>${evidence(row)}</td></tr>`;
    })
    .join("")}</tbody></table></div></article>`;
}
export function activityTables(groups) {
  let last = "";
  return groups
    .map((g) => {
      const heading =
        g.category !== last
          ? `<h2 class="category-title">${e(g.category)}</h2>`
          : "";
      last = g.category;
      return heading + eventGroup(g);
    })
    .join("");
}
export function officialSection(s) {
  return `<article class="card"><h3><span class="tag">${e(s.category)}</span>${e(s.name)}</h3><p class="time">${e(s.startRaw)} → ${e(s.endRaw)}</p>${
    s.facts.length
      ? `<div class="table-wrap"><table><thead><tr><th>条件 / 门槛</th><th>公告奖励 / 限制</th></tr></thead><tbody>${s.facts
          .map((f) => {
            const [condition, ...reward] =
              f.split(/可领取奖励[：:]|可获得奖励[：:]/);
            return `<tr><td>${e(condition.replace(/[，,]$/, ""))}</td><td>${e(reward.join("") || "见条件")}</td></tr>`;
          })
          .join("")}</tbody></table></div>`
      : ""
  }${s.tables.map((t) => `<div class="table-wrap"><table><thead><tr>${t.headers.map((h) => `<th>${e(h)}</th>`).join("")}</tr></thead><tbody>${t.rows.map((r) => `<tr>${r.map((c) => `<td>${e(c)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`).join("")}${(s.notes || []).map((note) => `<p>${e(note)}</p>`).join("")}<p class="official-note">整理自官网公告，具体奖励以游戏内实际开放为准。</p></article>`;
}
export function reportHTML(r, { theme = "auto" } = {}) {
  return `<!doctype html><html lang="zh-CN" data-theme="${normalizeTheme(theme)}"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>观星问计 · 当期与下期活动</title><style>body{margin:0;background:var(--yjcm-stargazer-bg);color:var(--yjcm-stargazer-text);font:14px/1.6 "Microsoft YaHei",sans-serif}main{max-width:1400px;margin:12px auto;padding:12px 18px}${CSS.replace(":host{all:initial", "body{all:initial")}${TABLE_CSS}${INTEL_CSS}</style><main><h1>观星问计 <small>当期 / 下期</small></h1><details class="report-info"><summary>本次检测说明（点击展开）</summary>${summaryHTML(r)}</details><nav class="toolbar"><a href="#current">当期配置</a> · <a href="#next">下期预告</a> · <a href="#official">官网当期表格</a> · <a href="#intel">未上线武将</a> · <a href="#landlord">斗地主图鉴</a></nav><h2 id="current">当期活动</h2>${activityTables(r.activityGroups?.ongoing || groupEvents(r.ongoing)) || '<p class="empty">暂无当期配置。</p>'}<h2 id="next">下期预告</h2>${activityTables(r.activityGroups?.upcoming || groupEvents(r.upcoming)) || '<p class="empty">下期活动还没放出数据，等游戏更新后再检测。</p>'}<h2 id="official">官网当期表格</h2><p class="muted">按小活动分别整理，配置有差异时请对照公告。</p>${(
    r.period?.current?.sections || []
  )
    .filter((s) => s.end >= Date.parse(r.generatedAt))
    .map(officialSection)
    .join(
      "",
    )}<h2 id="intel">未上线 / 体验 / 预置武将</h2>${generalIntelReportHTML(r.generalIntel)}<h2 id="landlord">斗地主头像图鉴与匹配分</h2>${landlordReportHTML(r.generalIntel)}<details><summary>新增武将与配置变化</summary>${r.newGenerals.map(generalCard).join("") || "<p>未发现配置新增武将。</p>"}${[
    ["added", "新增"],
    ["modified", "修改"],
    ["removed", "删除"],
  ]
    .map(([k, label]) => r.diff[k].map((d) => diffCard(d, label)).join(""))
    .join("")}</details></main></html>`;
}
