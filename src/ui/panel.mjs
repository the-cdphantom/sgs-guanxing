import { installTheme } from "../theme.mjs";
import { observeDOM, optional } from "../browser-access.mjs";
import { installDrag } from "../drag.mjs";
import { reportMarkdown, chinaTime } from "../core.mjs";
import { escapeHTML as e } from "../html.mjs";
import {
  CSS,
  activityTables,
  officialSection,
  TABLE_CSS,
  diffCard,
  generalCard,
  summaryHTML,
  reportHTML,
} from "../report.mjs";
import { exportActivityImages } from "../image-export.mjs";
import { sectionCategory } from "../catalog.mjs";
import {
  INTEL_CSS,
  generalIntelPage,
  generalIntelTabs,
  landlordPage,
} from "../intel-view.mjs";
import { mountTwoVTwo } from "./two-v-two-window.mjs";
import { mountAvatarOverlay } from "./two-v-two-avatars.mjs";
import { DRAW_CSS, createDrawLedgerView } from "./draw-ledger-view.mjs";
import {
  MATCH_AUDIO_CSS,
  mountMatchAudioSettings,
} from "./match-audio-settings.mjs";
import { installPageLayer } from "./page-layer.mjs";
import { UPDATE_CSS, mountUpdateSettings } from "./update-settings.mjs";
import { updateChoice } from "../updates/channels.mjs";

const CATEGORIES = [
  "活动商店",
  "充值",
  "消费",
  "纳贤",
  "珍宝",
  "祈福",
  "皮肤返场",
  "皮肤夺宝",
  "砸蛋",
  "兑换",
  "签筒",
  "福利任务",
  "其他活动",
];

const thanks = "特别鸣谢 " + [
  ["gosong", "https://space.bilibili.com/400468557?spm_id_from=333.1007.tianma.1-1-1.click"],
  ["馆叔", "https://space.bilibili.com/10334325?spm_id_from=333.1387.follow.user_card.click"],
  ["暗鹊", "https://tieba.baidu.com/home/main?id=tb.1.aad09dce.6OAHcxqFfw4d5Bs0CSw0OQ"],
].map(([name, url]) =>
  `<a href="${url}" target="_blank" rel="noopener noreferrer">@${name}</a>`
).join(" ");
const notes = {
  ongoing: thanks,
  upcoming: "此身抱薪，可负丹鼎，五十四年春秋昭炎汉长明",
  intel: "君同日月，国若山河，吾不敢舍昼夜",
  landlord: "这千里凉州，我董卓便是天",
  draws: "行文论七子，建安有贤，千秋之幸",
  audio: "三界无公道，四海我独行",
};

export const ROOT_ID = "yjcm-stargazer-root";
export function mount({ document, gameDocument = document, services }) {
  const win = document.defaultView;
  let state = null,
    report = null,
    busy = false,
    imageBusy = false,
    changesReport = null,
    tab = "ongoing",
    query = "",
    kind = "",
    page = 0,
    lastChanges = false,
    generalFilter = "all",
    landlordFilter = "",
    landlordSort = "match-desc";
  const host = document.createElement("div");
  host.id = ROOT_ID;
  host.style.cssText =
    "position:fixed;inset:auto 20px 24px auto;z-index:2147483647;width:max-content";
  const pageLayer = installPageLayer(host);
  const shadow = host.attachShadow({ mode: "open" });
  shadow.innerHTML = `<style>${CSS}${TABLE_CSS}${INTEL_CSS}${DRAW_CSS}${MATCH_AUDIO_CSS}${UPDATE_CSS}
.launch{box-shadow:0 4px 24px #0008;padding:10px 17px;white-space:nowrap;position:relative}
.update-dot{position:absolute;top:3px;right:3px;width:8px;height:8px;border-radius:50%;background:#d94a4a;pointer-events:none;box-shadow:0 0 0 2px var(--yjcm-stargazer-bg)}
.update-dot[hidden]{display:none!important}
.tools>summary{position:relative}
.panel{position:fixed;inset:18px max(18px,calc((100vw - 1500px)/2));background:var(--yjcm-stargazer-bg);border:1px solid var(--yjcm-stargazer-border);border-radius:16px;padding:0;box-shadow:0 20px 80px #0007;display:grid;grid-template-rows:auto auto auto minmax(0,1fr) auto;gap:0;overflow:hidden}
/* 锁定五行轨道：分类栏 display:none 时内容区仍占第 4 行，底部翻页栏固定在第 5 行。 */
.panel>.header{grid-row:1}.panel>.filters{grid-row:2}.panel>.category-tabs{grid-row:3}.panel>.content{grid-row:4}.panel>.footer{grid-row:5}
.panel[hidden]{display:none}.panel.expanded{inset:0;border-radius:0}
.panel .header{gap:12px;min-width:0;padding:18px 24px;background:var(--yjcm-stargazer-card);border-bottom:1px solid var(--yjcm-stargazer-border)}.panel h1{font-size:19px;color:var(--yjcm-stargazer-text);margin:0;white-space:nowrap}.panel .heading{display:flex;align-items:center;gap:12px;min-width:0;flex-wrap:wrap}.brand-mark{display:grid;place-items:center;width:34px;height:34px;border-radius:10px;background:var(--yjcm-stargazer-tag);color:var(--yjcm-stargazer-accent);font-size:22px}.brand-copy{min-width:0}
.period-line{display:block;font-size:12px;color:var(--yjcm-stargazer-muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.top-actions{display:flex;align-items:center;gap:8px;flex-shrink:0}
.panel button,.panel input,.panel select,.tools>summary,.image-tools>summary{padding:7px 12px;border-color:var(--yjcm-stargazer-border);font-size:13px}.panel button{background:var(--yjcm-stargazer-card);color:var(--yjcm-stargazer-text)}.panel .scope-tabs button,.panel .category-tabs button{background:transparent;border-color:transparent;color:var(--yjcm-stargazer-muted)}.panel .scope-tabs button[aria-pressed="true"],.panel .category-tabs button[aria-pressed="true"]{background:var(--yjcm-stargazer-tag);color:var(--yjcm-stargazer-accent)}.scope-tabs{display:flex;gap:5px;flex-wrap:wrap}.panel .filters{margin:0;padding:14px 24px 8px;min-width:0;align-items:center;justify-content:space-between}.panel .search{min-width:100px;max-width:300px;font-size:13px;background:var(--yjcm-stargazer-card);padding:8px 12px}.panel .category-tabs{display:flex;gap:4px;flex-wrap:wrap;padding:4px 24px 14px}.panel .category-tabs[hidden]{display:none}.panel .category-tabs button{padding:5px 9px;font-size:12px}.panel>.content{min-height:0;max-height:none;overflow:auto;overscroll-behavior:contain;padding:0 24px 18px}.panel .scope-selects{display:none}
.panel .content>.category-title:first-child{margin-top:0}.panel .card h3{margin-bottom:6px}.panel .content>.event-card{padding:0;margin:0 0 24px}.panel .content>.category-title{margin-bottom:6px}.panel .content>.event-card .group-time{margin-bottom:10px}.panel .content>.empty{margin-top:8px}
.panel .footer{display:flex;align-items:center;gap:12px;min-width:0;background:var(--yjcm-stargazer-card);padding:10px 24px;border-top:1px solid var(--yjcm-stargazer-border)}.panel .pager{margin:0;gap:8px;flex-shrink:0}.panel .pager button{padding:4px 8px;background:transparent;color:var(--yjcm-stargazer-muted)}.panel .page{font-size:12px;color:var(--yjcm-stargazer-muted)}.panel .status{margin:0;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:12px;flex:1;text-align:right;color:var(--yjcm-stargazer-muted)}.panel .status.error{color:var(--yjcm-stargazer-bad)}
.tools,.image-tools{margin:0}.tools>summary,.image-tools>summary{list-style:none;border:1px solid transparent;border-radius:8px;color:var(--yjcm-stargazer-text);cursor:pointer}.tools>summary::-webkit-details-marker,.image-tools>summary::-webkit-details-marker{display:none}.tools[open]>summary{background:var(--yjcm-stargazer-hover)}.image-tools>summary{background:var(--yjcm-stargazer-button);color:var(--yjcm-stargazer-accent);border-color:var(--yjcm-stargazer-goldBorder)}.image-menu{position:absolute;z-index:3;top:70px;right:100px;width:230px;background:var(--yjcm-stargazer-card);border:1px solid var(--yjcm-stargazer-border);border-radius:10px;padding:6px;box-shadow:0 12px 32px #0003}.image-menu button{display:block;width:100%;text-align:left;background:transparent;border:0}.image-menu button[hidden]{display:none}.image-menu small{display:block;padding:6px 12px;color:var(--yjcm-stargazer-muted);font-size:11px}
.tools-body{position:absolute;z-index:3;top:70px;right:24px;width:min(560px,calc(100% - 32px));max-height:calc(100% - 90px);overflow:auto;padding:18px;background:var(--yjcm-stargazer-card);border:1px solid var(--yjcm-stargazer-border);border-radius:12px;box-shadow:0 15px 45px #0004}.tools-body>.toolbar{margin:0 0 14px}.settings{margin-bottom:14px}.url{width:100%}.tools-body .stats{margin:12px 0}.tools-body .stat{padding:8px}.tools-body .stat b{font-size:20px}.tools-body .notice{font-size:12px}
.expanded .period-line{display:none}
.author-links{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:0;padding:0;border:0}.author-links :is(a,button){font-size:12px;line-height:1.4;white-space:nowrap;text-decoration:none;color:var(--yjcm-stargazer-link);background:var(--yjcm-stargazer-card);border:1px solid var(--yjcm-stargazer-border);border-radius:999px;padding:4px 10px}.author-links :is(a,button):hover{border-color:var(--yjcm-stargazer-goldBorder);background:var(--yjcm-stargazer-hover);text-decoration:none}

.foot-notes{flex:1;min-width:0;text-align:right;font-size:12px;line-height:1.6;color:var(--yjcm-stargazer-muted)}
.page-note a{white-space:nowrap;color:var(--yjcm-stargazer-link);text-decoration:none}
.page-note a:hover{text-decoration:underline}
.community{position:fixed;inset:0;margin:auto;padding:0;max-width:94vw;max-height:96vh;border:1px solid var(--yjcm-stargazer-border);border-radius:14px;background:var(--yjcm-stargazer-card);color:var(--yjcm-stargazer-text);box-shadow:0 20px 70px #0006}
.community::backdrop{background:#100e0bc9}
.community img{display:block;width:auto;height:auto;max-width:min(92vw,440px);max-height:calc(94vh - 60px)}
.community div{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 12px}
@media(max-width:650px){.foot-notes{flex-basis:100%}.panel{inset:4px;border-radius:12px}.panel .header{padding:12px;flex-wrap:wrap;gap:10px}.period-line{max-width:220px}.top-actions{gap:4px}.panel h1{font-size:16px}.panel .filters{padding:12px 12px 8px;gap:10px}.panel .search{max-width:none;flex-basis:100%}.scope-tabs{display:none}.panel .scope-selects{display:flex;flex:1 1 100%;gap:6px}.panel .scope-selects .tab,.panel .scope-selects .kind{width:100%}.panel .category-tabs{padding:2px 12px 12px}.panel>.content{padding:0 12px 12px}.panel .footer{padding:8px 12px;gap:4px;flex-wrap:wrap}.panel .status{flex-basis:100%;text-align:left}.image-menu{top:110px;right:16px}.tools-body{top:110px;right:12px}}
</style><button class="launch" type="button" aria-label="观星问计">✦ 观星问计<span class="update-dot" data-update-dot="launch" hidden aria-hidden="true"></span></button>
<div class="panel" hidden role="dialog" aria-label="观星问计活动表格">
  <div class="header"><div class="heading"><span class="brand-mark" aria-hidden="true">✦</span><div class="brand-copy"><h1>观星问计</h1><span class="period-line">一将成名 · 等待检测</span></div><nav class="author-links" aria-label="作者信息"><a href="https://space.bilibili.com/323588945" target="_blank" rel="noopener noreferrer">作者@CDphantom</a><a href="https://ifdian.net/a/CDphantom" target="_blank" rel="noopener noreferrer">支持作者</a><button type="button" data-act="join-group" aria-haspopup="dialog">加入交流群</button></nav></div><div class="top-actions">
    <button data-act="scan">立即检测</button><button data-act="open-2v2">2v2 组阵</button><details class="image-tools"><summary>导出图片</summary><div class="image-menu"><button data-act="images-category">导出所选类别</button><button data-act="images-all">当期全部图片</button><button data-act="images-current">当期全部图片</button><button data-act="images-next">下期全部图片</button><small>完整类别 · 长表分页 · PNG / ZIP</small></div></details>
    <details class="tools"><summary>更多<span class="update-dot" data-update-dot="tools" hidden aria-hidden="true"></span></summary><div class="tools-body">
      <div class="toolbar"><button data-act="html">导出报告</button><button data-act="md">导出 Markdown</button><button data-act="snapshot">保存记录</button><button data-act="import">导入旧记录对比</button><button data-act="changes">最近变化</button><button data-act="diagnostics">导出排查信息</button><button data-act="sample-2v2">导出 2v2 排查文件</button></div>
      <div class="toolbar"><button data-act="expand" aria-pressed="false">展开阅读</button><select class="theme" aria-label="配色模式"><option value="auto">跟随系统</option><option value="light">浅色模式</option><option value="dark">深色模式</option></select><button data-scope="official">官网当期表格</button><button data-scope="intel">武将资料</button><button data-scope="landlord">斗地主图鉴</button><button data-scope="draws">抽卡记录</button><button data-scope="audio">对局音效</button><button data-scope="generals">新增武将</button><button data-scope="diff">更新变动</button></div>
      <details class="settings"><summary>检测设置与历史记录</summary><label>游戏数据地址（一般留空即可）</label><input class="url" aria-label="游戏数据地址" placeholder="默认自动识别"><div class="toolbar"><label><input type="checkbox" data-setting="scanOnOpen">每次打开游戏都扫描</label><label><input type="checkbox" data-setting="auto">定时自动检测</label><label>间隔（分钟）<input data-setting="minutes" type="number" min="5" max="1440" value="30" style="width:85px"></label><button data-act="save">保存设置</button></div><p class="muted">默认需要手动点「立即检测」，也可勾选定时自动查，或进游戏 30 秒后自动查一次。</p><select class="history" aria-label="历史记录"><option value="">历史记录</option></select> <button data-act="history">下载这份记录</button></details>
      <details class="report-info"><summary>本次检测说明</summary><div class="summary"></div></details>
      <div class="update-settings"></div>
    </div></details><button data-act="close" aria-label="关闭面板">关闭</button>
  </div></div>
  <div class="toolbar filters"><div class="scope-tabs" aria-label="活动期数"><button data-scope="ongoing" aria-pressed="true">当期活动</button><button data-scope="upcoming" aria-pressed="false">下期预告</button><button data-scope="intel" aria-pressed="false">武将资料</button><button data-scope="landlord" aria-pressed="false">斗地主图鉴</button><button data-scope="draws" aria-pressed="false">抽卡记录</button><button data-scope="audio" aria-pressed="false">对局音效</button><span class="extra-scope muted" hidden></span></div><input class="search" type="search" placeholder="搜索武将、道具、商品" aria-label="搜索"><div class="scope-selects"><select class="tab" aria-label="内容范围"><option value="ongoing">当期活动</option><option value="upcoming">下期预告</option><option value="official">官网当期表格</option><option value="intel">武将资料</option><option value="landlord">斗地主图鉴</option><option value="draws">抽卡记录</option><option value="audio">对局音效</option><option value="generals">新增武将</option><option value="diff">全部更新变动</option></select><select class="kind" aria-label="活动类别"><option value="">全部类别</option>${CATEGORIES.map((k) => `<option>${k}</option>`).join("")}</select></div></div>
  <div class="category-tabs" aria-label="活动分类"></div>
  <div class="content" tabindex="0" aria-label="活动内容"></div>
  <div class="footer"><div class="pager"><button data-act="prev" disabled>上一页</button><span class="page"></span><button data-act="next" disabled>下一页</button></div><div class="foot-notes"><p class="status" role="status" aria-live="polite">正在准备…</p><div class="page-note"></div></div></div>
</div>
<dialog class="community" aria-label="观星问计交流群">
  <img alt="观星问计交流群二维码，QQ群号 1129737830">
  <div>QQ群 1129737830 <button type="button" data-act="close-group">关闭</button></div>
</dialog>`;
  document.body.append(host);
  pageLayer.show();
  const $ = (sel) => shadow.querySelector(sel),
    status = (s, error = false) => {
      const message = !error && /^已载入缓存/.test(s) ? "" : s;
      $(".status").textContent = message;
      $(".status").title = message || "";
      $(".status").className = error ? "status error" : "status";
    };
  const audioHost = document.createElement("div");
  audioHost.className = "match-audio-host";
  const audioSettings = services.matchAudio
    ? mountMatchAudioSettings({
        document,
        container: audioHost,
        service: services.matchAudio,
      })
    : null;
  const updateSettings = services.updates
    ? mountUpdateSettings({
        document,
        container: $(".update-settings"),
        service: services.updates,
      })
    : null;
  const theme = installTheme(host, $(".theme"), {
    load: () => services.preferences.get("theme"),
    save: (value) => services.preferences.set("theme", value),
    media: optional(() => win.matchMedia?.("(prefers-color-scheme: dark)")),
    onError: (err) => status("配色保存失败：" + err.message, true),
  });
  const twoVTwoWindow = mountTwoVTwo({
    document,
    services,
    theme: () => host.dataset.theme,
  });
  const avatarOverlay = mountAvatarOverlay({
    document: gameDocument,
    services,
    canRelease: () => !twoVTwoWindow?.open,
  });
  const themeObserver = observeDOM(win, () => twoVTwoWindow?.syncTheme(), host, {
    attributes: true,
    attributeFilter: ["data-theme"],
  });
  const download = (name, bytes, type = "application/octet-stream") => {
    const url = URL.createObjectURL(new Blob([bytes], { type })),
      a = document.createElement("a");
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  };
  const drawView = services.drawLedger
    ? createDrawLedgerView({
        document,
        ledger: services.drawLedger,
        download,
        rankLedger: services.rankLedger,
      })
    : null;
  function render() {
    if ($(".panel").hidden) return;
    if (tab !== "draws") drawView?.hide();
    updateNavigation();
    updateImageButtons();
    if (tab === "audio") {
      $(".summary").innerHTML = "";
      $(".period-line").textContent = "对局音效 · 冥赵云";
      $(".period-line").title = "";
      $(".page").textContent = "";
      $('[data-act="prev"]').disabled = true;
      $('[data-act="next"]').disabled = true;
      $(".content").replaceChildren();
      if (audioSettings) $(".content").append(audioHost);
      else
        $(".content").innerHTML =
          '<div class="draw-empty">当前页面没有接通对局音效。</div>';
      updateHistory();
      return;
    }
    if (tab === "draws") {
      $(".summary").innerHTML = "";
      $(".period-line").textContent = "抽卡记录（仅存本机）";
      $(".period-line").title = "";
      $(".page").textContent = "";
      $('[data-act="prev"]').disabled = true;
      $('[data-act="next"]').disabled = true;
      if (drawView) drawView.show($(".content"));
      else
        $(".content").innerHTML =
          '<div class="draw-empty">当前页面没有接通抽卡记录。</div>';
      updateHistory();
      return;
    }
    const r = lastChanges ? changesReport : report;
    if (!r) {
      $(".summary").innerHTML = "";
      $(".period-line").textContent = "一将成名 · 等待检测";
      $(".period-line").title = "";
      $(".content").innerHTML =
        '<div class="empty">还没检测过活动。点右上角「立即检测」，就能读取当前活动，之后更新还能自动对比变化。</div>';
      $(".page").textContent = "";
      $('[data-act="prev"]').disabled = true;
      $('[data-act="next"]').disabled = true;
      updateHistory();
      return;
    }
    $(".summary").innerHTML = summaryHTML(r);
    const currentPeriod = r.period?.current;
    const issue = tab === "upcoming" ? r.period?.next : currentPeriod;
    const date = issue
      ? `${issue.startRaw.slice(5, 10)} — ${issue.endRaw.slice(5, 10)}`
      : "未对照官网公告";
    $(".period-line").textContent = `${date} · 当期 ${r.activityGroups?.ongoing?.length || 0} / ${r.period?.next ? "下期" : "下期候选"} ${r.activityGroups?.upcoming?.length || 0}`;
    $(".period-line").title = [r.officialWarning, r.period?.message].filter(Boolean).join(" ");
    if (tab === "intel" || tab === "landlord") {
      renderIntel(r);
      updateHistory();
      return;
    }
    let rows =
      tab === "generals"
        ? r.newGenerals
        : tab === "diff"
          ? [
              ...r.diff.added.map((d) => ({ ...d, _kind: "新增" })),
              ...r.diff.modified.map((d) => ({ ...d, _kind: "修改" })),
              ...r.diff.removed.map((d) => ({ ...d, _kind: "删除" })),
            ]
          : tab === "official"
            ? (r.period?.current?.sections || [])
                .map((s) => ({ ...s, category: sectionCategory(s) }))
                .filter((s) => s.end >= Date.parse(r.generatedAt))
            : r.activityGroups?.[tab] || [];
    rows = rows.filter(
      (row) =>
        (!kind ||
          tab === "generals" ||
          tab === "diff" ||
          row.category === kind) &&
        (!query ||
          JSON.stringify(row).toLowerCase().includes(query.toLowerCase())),
    );
    const pageSize = tab === "official" ? 8 : 12;
    const pages = Math.max(1, Math.ceil(rows.length / pageSize));
    page = Math.min(page, pages - 1);
    const visible = rows.slice(page * pageSize, (page + 1) * pageSize);
    $(".content").innerHTML =
      tab === "ongoing" || tab === "upcoming"
        ? activityTables(visible) ||
          `<p class="empty">${kind || query ? "请试试清除搜索或分类。" : tab === "upcoming" ? "暂未发现下期预告，配置更新后可重新检测。" : "暂未发现当期活动，请稍后重新检测。"}</p>`
        : rows
            .slice(page * pageSize, (page + 1) * pageSize)
            .map((row) =>
              tab === "generals"
                ? generalCard(row)
                : tab === "diff"
                  ? diffCard(row, row._kind)
                  : officialSection(row),
            )
            .join("") ||
          '<div class="empty">暂时没看到符合条件的内容（还没放出来不代表下期没有活动）。</div>';
    $(".page").textContent =
      `${page + 1} / ${pages} 页 · ${rows.length} ${tab === "diff" || tab === "generals" ? "条记录" : "个小活动"}${lastChanges ? " · 最近一次变化" : ""}`;
    $('[data-act="prev"]').disabled = page === 0;
    $('[data-act="next"]').disabled = page >= pages - 1;
    updateHistory();
  }
  function updateHistory() {
    $(".history").innerHTML =
      '<option value="">历史记录</option>' +
      (state?.history || [])
        .map(
          (h, i) =>
            `<option value="${i}">${e(chinaTime(Date.parse(h.at)))} · ${h.hash.slice(0, 8)}</option>`,
        )
        .join("");
  }
  function renderIntel(r) {
    const intel = r.generalIntel;
    const result =
      tab === "intel"
        ? generalIntelPage(intel, {
            filter: generalFilter,
            query,
            page,
          })
        : landlordPage(intel, {
            filter: landlordFilter,
            sort: landlordSort,
            query,
            page,
          });
    page = result.page;
    const filterTabs =
      tab === "intel"
        ? `<div class="intel-pager-tabs" aria-label="武将资料筛选">${generalIntelTabs(intel, generalFilter)}</div>`
        : "";
    $(".content").innerHTML = filterTabs + result.html;
    $(".page").textContent =
      `${page + 1} / ${result.pages} 页 · ${result.count} 条记录${lastChanges ? " · 最近一次变化" : ""}`;
    $('[data-act="prev"]').disabled = page === 0;
    $('[data-act="next"]').disabled = page >= result.pages - 1;
  }
  function updateNavigation() {
    $(".page-note").innerHTML = notes[tab] ?? (tab === "generals" ? notes.intel : thanks);
    const shown = lastChanges ? changesReport : report;
    const activityTab = tab === "ongoing" || tab === "upcoming";
    const rows =
      tab === "official"
        ? (shown?.period?.current?.sections || []).map((s) => ({
            ...s,
            category: sectionCategory(s),
          }))
        : shown?.activityGroups?.[tab] || [];
    const found = new Set(rows.map((row) => row.category));
    if (shown && (activityTab || tab === "official") && !found.has(kind)) kind = "";
    const categories = [
      ...CATEGORIES,
      ...[...found].filter((c) => !CATEGORIES.includes(c)),
    ];
    $(".kind").innerHTML =
      '<option value="">全部类别</option>' +
      categories.map((c) => `<option>${e(c)}</option>`).join("");
    $(".kind").value = kind;
    $(".tab").value = tab;
    // 活动分类只服务活动与官网表格；其它视图必须清空按钮，不能只靠 hidden。
    const showCategories = activityTab || tab === "official";
    $(".category-tabs").hidden = !showCategories;
    $(".category-tabs").innerHTML = showCategories
      ? ["", ...categories.filter((c) => found.has(c) || !shown)]
          .map(
            (c) =>
              `<button data-category="${e(c)}" aria-pressed="${kind === c}">${e(c || "全部活动")}</button>`,
          )
          .join("")
      : "";
    for (const button of shadow.querySelectorAll(".scope-tabs [data-scope]"))
      button.setAttribute("aria-pressed", String(tab === button.dataset.scope));
    $(".extra-scope").hidden =
      activityTab ||
      tab === "intel" ||
      tab === "landlord" ||
      tab === "draws" ||
      tab === "audio";
    $(".extra-scope").textContent =
      {
        official: "官网当期表格",
        intel: "未上线 / 体验 / 预置资料",
        landlord: "斗地主头像图鉴",
        draws: "抽卡记录",
        audio: "对局音效",
        generals: "新增武将",
        diff: "更新变动",
      }[tab] || "";
  }
  function updateImageButtons() {
    const activityTab = tab === "ongoing" || tab === "upcoming";
    for (const button of shadow.querySelectorAll('[data-act^="images-"]')) {
      const contextual = ["images-category", "images-all"].includes(
        button.dataset.act,
      );
      button.hidden =
        (contextual && !activityTab) ||
        (button.dataset.act === "images-current" && tab === "ongoing") ||
        (button.dataset.act === "images-next" && tab === "upcoming");
      button.disabled =
        imageBusy ||
        busy ||
        !report ||
        (button.dataset.act === "images-category" && !kind);
    }
    $('[data-act="images-all"]').textContent =
      tab === "upcoming" ? "下期全部图片" : "当期全部图片";
  }
  async function exportImages(action) {
    if (imageBusy) return;
    if (busy) throw new Error("请等待当前检测结束再导出图片");
    if (!report) throw new Error("请先完成一次检测");
    const scope =
      action === "images-current"
        ? "ongoing"
        : action === "images-next"
          ? "upcoming"
          : tab;
    const category = action === "images-category" ? kind : "";
    if (action === "images-category" && !category)
      throw new Error("请先选择消费、充值、纳贤等活动类别");
    imageBusy = true;
    $('[data-act="scan"]').disabled = true;
    updateImageButtons();
    try {
      const result = await exportActivityImages(report, {
        scope,
        category,
        dark: host.dataset.theme === "dark",
        onProgress: status,
      });
      download(result.name, result.bytes, result.type);
      status(
        `已导出 ${result.categoryCount} 类活动，共 ${result.imageCount} 张图片${result.type === "application/zip" ? "（ZIP）" : "（PNG）"}。`,
      );
    } finally {
      imageBusy = false;
      $('[data-act="scan"]').disabled = false;
      updateImageButtons();
    }
  }
  async function scan() {
    if (imageBusy) return;
    await services.scan({ trigger: "manual" });
  }
  function importBaseline() {
    if (busy || imageBusy) throw new Error("请等待当前检测或图片导出结束");
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".json,.gz";
    input.onchange = async () => {
      const file = input.files[0];
      if (!file) return;
      try {
        if (file.size > 40 * 1024 * 1024) throw new Error("快照文件过大");
        await services.importSnapshot(
          new Uint8Array(await file.arrayBuffer()),
          (snapshot) =>
            win.confirm(
              "用 " +
                chinaTime(Date.parse(snapshot.capturedAt)) +
                " 这份记录来对比以后活动的变化吗？",
            ),
        );
      } catch (error) {
        status(error.message, true);
      }
    };
    input.click();
  }
  shadow.addEventListener("click", async (ev) => {
    ev.stopPropagation();
    const scope = ev.target.closest("[data-scope]")?.dataset.scope;
    const categoryButton = ev.target.closest(".category-tabs [data-category]");
    if (scope) {
      tab = scope;
      page = 0;
      $(".tools").open = false;
      $(".image-tools").open = false;
      render();
      return;
    }
    if (categoryButton) {
      kind = categoryButton.dataset.category;
      page = 0;
      render();
      return;
    }
    const generalFilterButton = ev.target.closest("[data-general-filter]");
    if (generalFilterButton) {
      generalFilter = generalFilterButton.dataset.generalFilter;
      page = 0;
      render();
      return;
    }
    const action = ev.target.closest("[data-act]")?.dataset.act;
    if (ev.target === $(".community") || action === "close-group") {
      $(".community").close();
      return;
    }
    if (!action) return;
    try {
      const shown = lastChanges ? changesReport : report;
      if (action === "join-group") {
        const dialog = $(".community");
        const image = dialog.querySelector("img");
        if (!image.hasAttribute("src")) image.src = __COMMUNITY_IMAGE__;
        dialog.showModal();
      } else if (action.startsWith("images-")) await exportImages(action);
      else if (action === "diagnostics") {
        download(
          "观星问计-适配信息.json",
          JSON.stringify(services.diagnostics(), null, 2),
          "application/json",
        );
        status("排查信息已导出（不含账号、登录状态或隐私内容）。");
      } else if (action === "close") hide();
      else if (action === "expand") {
        const expanded = $(".panel").classList.toggle("expanded");
        $('[data-act="expand"]').textContent = expanded
          ? "退出展开"
          : "展开阅读";
        $('[data-act="expand"]').setAttribute("aria-pressed", String(expanded));
        $(".tools").open = false;
      } else if (action === "scan") await scan();
      else if (action === "prev" || action === "next") {
        page += action === "prev" ? -1 : 1;
        render();
        $(".content").scrollTop = 0;
      } else if (action === "changes") {
        if (busy) throw new Error("请等待当前后台任务完成");
        if (!state?.lastChanges) {
          status("还没有记录到快照变化。");
          return;
        }
        if (!lastChanges && !changesReport)
          changesReport = await services.loadChanges();
        lastChanges = !lastChanges;
        page = 0;
        render();
      } else if (action === "open-2v2") {
        if (!twoVTwoWindow) throw new Error("2v2 组阵服务未启用");
        avatarOverlay?.clearHover();
        hide();
        twoVTwoWindow.show({ manual: true });
      } else if (action === "sample-2v2") {
        if (!services.twoVTwo) throw new Error("2v2 组阵服务未启用");
        const sampleStatus = services.twoVTwo.downloadSample();
        status(
          sampleStatus === "selection-matched"
            ? "2v2 排查文件已保存（已读到选将信息）。"
            : "2v2 排查文件已保存，反馈问题时请附一张选将截图。",
        );
      } else if (action === "html" || action === "md") {
        if (!shown) throw new Error("请先完成一次检测");
        download(
          "观星问计-" +
            shown.generatedAt.slice(0, 10) +
            (action === "html" ? ".html" : ".md"),
          action === "html"
            ? reportHTML(shown, { theme: theme.mode })
            : reportMarkdown(shown),
          action === "html"
            ? "text/html;charset=utf-8"
            : "text/markdown;charset=utf-8",
        );
      } else if (action === "snapshot" || action === "history") {
        if (!state) throw new Error("还没有保存过记录");
        const i = $(".history").value;
        const bytes =
          action === "history" && i !== ""
            ? state.history[Number(i)].snapshot
            : state.snapshot;
        download("观星问计快照.json.gz", bytes);
      } else if (action === "import") await importBaseline();
      else if (action === "save") {
        const url = $(".url").value.trim(),
          minutes = Number($('[data-setting="minutes"]').value);
        await services.saveSettings({
          url,
          minutes,
          auto: $('[data-setting="auto"]').checked,
          scanOnOpen: $('[data-setting="scanOnOpen"]').checked,
        });
      }
    } catch (err) {
      status(err.message, true);
    }
  });
  const stopDrag = installDrag(host, $(".launch"), {
    load: () => services.preferences.get("launcher-position"),
    save: (pos) => services.preferences.set("launcher-position", pos),
    win,
  });
  const launchButton = $(".launch");
  const launchDot = $('[data-update-dot="launch"]');
  const toolsSummary = $(".tools > summary");
  const toolsDot = $('[data-update-dot="tools"]');
  const defaultLaunchTitle = launchButton.title || "点击打开；拖动调整位置（自动保存）";
  function applyUpdateDot(updateState) {
    const candidate = updateState?.candidate || "";
    const hasUpdate = Boolean(
      updateState &&
        !updateChoice(updateState.channel).url &&
        updateState.status === "available",
    );
    launchDot.hidden = !hasUpdate;
    toolsDot.hidden = !hasUpdate;
    const label = hasUpdate
      ? `观星问计（发现新版${candidate ? " v" + candidate : ""}）`
      : "观星问计";
    launchButton.setAttribute("aria-label", label);
    launchButton.title = hasUpdate ? label : defaultLaunchTitle;
    toolsSummary.title = hasUpdate && candidate ? `更多（发现新版 v${candidate}）` : "";
  }
  let unsubscribeUpdates = null;
  try {
    if (typeof services.updates?.subscribe === "function")
      unsubscribeUpdates = services.updates.subscribe(applyUpdateDot) || null;
  } catch {
    applyUpdateDot(null);
  }
  // A page can close a manual popover without removing the DOM node.
  // In that case the native hidden state would conceal the only launcher.
  host.addEventListener("toggle", (event) => {
    if (event.newState === "closed" && host.isConnected && !host.hidden &&
        !optional(() => host.matches(":popover-open")))
      host.removeAttribute("popover");
  });
  function show() {
    avatarOverlay?.clearHover();
    $(".panel").hidden = false;
    render();
    void services.loadCached().catch(() => {});
  }
  function hide() {
    if ($(".community").open) $(".community").close();
    drawView?.hide();
    $(".panel").hidden = true;
  }
  $(".launch").onclick = () => ($(".panel").hidden ? show() : hide());
  $(".tab").onchange = (ev) => {
    tab = ev.target.value;
    page = 0;
    render();
  };
  $(".kind").onchange = (ev) => {
    kind = ev.target.value;
    page = 0;
    render();
  };
  $(".search").oninput = (ev) => {
    query = ev.target.value;
    page = 0;
    render();
  };
  shadow.addEventListener("change", (ev) => {
    const filter = ev.target.closest("[data-landlord-filter]");
    if (filter) {
      landlordFilter = filter.value;
      page = 0;
      render();
      return;
    }
    const sort = ev.target.closest("[data-landlord-sort]");
    if (sort) {
      landlordSort = sort.value;
      page = 0;
      render();
    }
  });
  // 头像加载失败时隐藏图片，露出底层姓名占位，避免报告出现破图。
  shadow.addEventListener(
    "error",
    (ev) => {
      if (ev.target?.tagName === "IMG" && ev.target.closest(".intel-avatar"))
        ev.target.hidden = true;
    },
    true,
  );
  shadow.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape") {
      if ($(".community").open) $(".community").close();
      else if ($(".image-tools").open) $(".image-tools").open = false;
      else if ($(".tools").open) $(".tools").open = false;
      else if ($(".panel").classList.contains("expanded"))
        $('[data-act="expand"]').click();
      else hide();
    }
    ev.stopPropagation();
  });
  for (const type of [
    "keyup",
    "pointerdown",
    "pointermove",
    "pointercancel",
    "pointerup",
    "mousedown",
    "mouseup",
    "wheel",
  ])
    shadow.addEventListener(type, (ev) => ev.stopPropagation());
  let settings;
  updateNavigation();
  const unsubscribe = services.subscribe((next) => {
    busy = next.busy;
    state = next.record;
    if (settings !== next.settings) {
      settings = next.settings;
      $(".url").value = settings.url;
      $('[data-setting="auto"]').checked = settings.auto;
      $('[data-setting="scanOnOpen"]').checked = settings.scanOnOpen;
      $('[data-setting="minutes"]').value = settings.minutes;
    }
    if (report !== next.report) {
      report = next.report;
      changesReport = null;
      lastChanges = false;
      page = 0;
      render();
    }
    $('[data-act="scan"]').disabled = busy || imageBusy;
    updateImageButtons();
    status(next.status, next.error);
  });
  return {
    show,
    hide,
    destroy() {
      unsubscribe();
      unsubscribeUpdates?.();
      themeObserver?.disconnect();
      avatarOverlay?.destroy();
      twoVTwoWindow?.destroy();
      drawView?.destroy();
      audioSettings?.destroy();
      updateSettings?.destroy();
      theme.destroy();
      stopDrag();
      pageLayer.destroy();
      host.remove();
    },
  };
}
