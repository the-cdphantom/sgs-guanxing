import { installDrag } from "../drag.mjs";
import { escapeHTML as e } from "../html.mjs";
import { THEME_CSS } from "../theme.mjs";
import { installPageLayer } from "./page-layer.mjs";

export const WINDOW_ID = "yjcm-stargazer-2v2-root";

const WINDOW_CSS = `${THEME_CSS}
:host{display:block}:host([hidden]){display:none}
.window,.window *{box-sizing:border-box}
.window{font:13px/1.55 "Microsoft YaHei",sans-serif;color:var(--yjcm-stargazer-text);background:var(--yjcm-stargazer-bg);border:1px solid var(--yjcm-stargazer-border);border-radius:12px;box-shadow:0 16px 50px #0006;overflow:hidden}
.head{display:flex;align-items:center;gap:8px;padding:9px 12px;background:var(--yjcm-stargazer-card);border-bottom:1px solid var(--yjcm-stargazer-border);cursor:grab;user-select:none}.head:active{cursor:grabbing}
.brand{font-weight:700;color:var(--yjcm-stargazer-accent);white-space:nowrap}.month{font-size:11px;color:var(--yjcm-stargazer-muted);white-space:nowrap}.spacer{flex:1}
.head button{padding:3px 8px;font-size:12px;white-space:nowrap}
button{font:inherit;cursor:pointer;border:1px solid var(--yjcm-stargazer-border);border-radius:6px;background:var(--yjcm-stargazer-button);color:var(--yjcm-stargazer-text);padding:4px 9px}
button:hover{background:var(--yjcm-stargazer-hover)}button:disabled{opacity:.5;cursor:wait}
select{font:inherit;min-width:0;max-width:100%;border:1px solid var(--yjcm-stargazer-border);border-radius:6px;background:var(--yjcm-stargazer-input);color:var(--yjcm-stargazer-text);padding:4px 6px}
.body{padding:10px 12px;max-height:min(62vh,560px);overflow:auto}.window.collapsed .body{display:none}
.selection{margin:0 0 8px;font-size:12px;color:var(--yjcm-stargazer-muted);line-height:1.6}
.controls{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-bottom:8px;font-size:12px;color:var(--yjcm-stargazer-muted)}
.controls label{display:flex;align-items:center;gap:4px}
.meta{font-size:11px;color:var(--yjcm-stargazer-muted);margin:0 0 6px}
.list{list-style:none;margin:0;padding:0}
.row{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:7px 9px;border:1px solid var(--yjcm-stargazer-border);border-radius:8px;margin:6px 0;background:var(--yjcm-stargazer-card)}
.pair{min-width:0;overflow-wrap:anywhere}.pair b{color:var(--yjcm-stargazer-text);font-weight:600}.pair span{color:var(--yjcm-stargazer-muted);margin:0 4px}.pair small{font-size:10px;color:var(--yjcm-stargazer-muted);margin-right:3px}
.metric{text-align:right;flex-shrink:0;font-variant-numeric:tabular-nums}.metric strong{display:block;color:var(--yjcm-stargazer-accent);font-size:16px}.metric small{display:block;color:var(--yjcm-stargazer-muted);font-size:11px}
.low-badge{display:inline-block;margin-top:3px;padding:0 5px;border-radius:4px;background:var(--yjcm-stargazer-tag);color:var(--yjcm-stargazer-warning);font-size:10px}
.notice{margin:6px 0 0;font-size:11px;color:var(--yjcm-stargazer-muted);line-height:1.6}
.empty{padding:10px;border:1px dashed var(--yjcm-stargazer-border);border-radius:8px;color:var(--yjcm-stargazer-muted);font-size:12px}
.error{color:var(--yjcm-stargazer-bad);font-size:12px}
.manual{margin-top:10px;border-top:1px solid var(--yjcm-stargazer-border);padding-top:8px;font-size:12px}
.manual summary{cursor:pointer;color:var(--yjcm-stargazer-accent)}
.manual-grid{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:8px 0}
.manual-grid label{display:flex;flex-direction:column;gap:4px;color:var(--yjcm-stargazer-muted);min-width:0}
.manual-grid .wide{grid-column:1 / -1}
.hint{margin:6px 0 0;color:var(--yjcm-stargazer-muted);font-size:11px;line-height:1.6}
.sample{display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:8px 12px;border-top:1px solid var(--yjcm-stargazer-border);background:var(--yjcm-stargazer-card)}
.sample-status{font-size:11px;color:var(--yjcm-stargazer-muted)}
@media(max-width:520px){.manual-grid{grid-template-columns:1fr}.body{max-height:56vh}}
`;

const MONTH = (value) => {
  const match = /^(\d{4})-(\d{2})$/.exec(String(value || ""));
  return match
    ? `${Number(match[1])}年${Number(match[2])}月`
    : String(value || "月份未知");
};
const percent = (rate) => `${(Number(rate) * 100).toFixed(1)}%`;
const orderText = (order) =>
  order === "first" ? "先手" : order === "second" ? "后手" : "先后手未确认";
const MANUAL_HINT =
  "1 / 3 号位填奇数位，2 / 4 号位填偶数位，你坐哪边就填哪边。表里没收录的新武将暂时查不到。";
const readinessText = (selection) => {
  if (!selection?.active) return "";
  const readiness = selection.readiness;
  if (readiness === "missing-seats")
    return "还没读到座位，可在下面先选先手/后手和奇偶位手动查。";
  if (readiness === "missing-candidates")
    return "将框还没读全，可以把看到的武将填到下面手动查。";
  if (readiness === "unresolved-lock")
    return "锁定的武将还没认清，可以先在下面手动查。";
  return "";
};
const incompleteText = (selection) =>
  readinessText(selection) ||
  "已识别到 2v2 选将，但座位或武将还没读全，可在下面手动选好再查。";

function splitSeats(selection) {
  if (selection?.selfSeat == null) return { odd: null, even: null };
  const selfOdd = selection.selfSeat % 2 === 1;
  return {
    odd: selfOdd ? selection.self : selection.teammate,
    even: selfOdd ? selection.teammate : selection.self,
  };
}

function autoReady(selection) {
  const { odd, even } = splitSeats(selection);
  return !!(
    selection?.active &&
    selection.order &&
    odd?.length &&
    even?.length
  );
}

export function mountTwoVTwo({
  document,
  services,
  theme = () => "auto",
  autoOpen = false,
}) {
  const twoVTwo = services?.twoVTwo;
  if (!twoVTwo) return null;
  const win = document.defaultView;
  let host = null,
    pageLayer = null,
    shadow = null,
    handle = null,
    dragStop = null,
    open = false,
    manualRequested = false,
    collapsed = false,
    listenersBound = false,
    lastSelection = null,
    lastQuery = null,
    lastAutoKey = "",
    requestId = 0,
    dismissed = false;
  const elements = {};

  function ensureHost() {
    if (host) return;
    host = document.createElement("div");
    host.id = WINDOW_ID;
    host.hidden = true;
    host.style.cssText =
      "position:fixed;inset:auto 20px 24px auto;z-index:2147483647;width:min(370px,calc(100vw - 24px))";
    pageLayer = installPageLayer(host);
    shadow = host.attachShadow({ mode: "open" });
    shadow.innerHTML = `<style>${WINDOW_CSS}</style>
<section class="window" role="dialog" aria-label="2v2 组阵推荐">
  <header class="head"><span class="brand">2v2 组阵</span><span class="month">${e(MONTH(twoVTwo.month))}</span><span class="spacer"></span><button data-act="fold">收起</button><button data-act="close">关闭</button></header>
  <div class="body">
    <div class="meta source">数据来源：《22组阵胜率》${e(MONTH(twoVTwo.month))}</div>
    <p class="selection"></p>
    <div class="controls"><label>排序<select data-sort><option value="conservative">综合排序（兼顾场次）</option><option value="rate">纯按胜率</option></select></label><label><input type="checkbox" data-low>显示冷门搭配（≤50 场）</label><button data-act="refresh">刷新</button></div>
    <div class="results"></div>
    <details class="manual"><summary>手动查表 / 补充座次</summary><div class="manual-grid"><label>先后手<select data-manual-order><option value="">请选择</option><option value="first">先手</option><option value="second">后手</option></select></label><label>奇数位武将<select data-manual-odd></select></label><label>偶数位武将<select data-manual-even></select></label></div><button data-act="manual-search">查表</button><p class="hint">${MANUAL_HINT}</p></details>
  </div>
  <div class="sample"><button data-act="sample">导出 2v2 排查文件</button><span class="sample-status"></span></div>
</section>`;
    document.body.append(host);
    for (const name of [
      "sort",
      "low",
      "manual-order",
      "manual-odd",
      "manual-even",
      "results",
      "selection",
      "sample-status",
      "manual",
      "window",
    ]) {
      const key = name.replace(/-([a-z])/g, (_, char) => char.toUpperCase());
      elements[key] = shadow.querySelector(
        name === "window"
          ? ".window"
          : name === "manual"
            ? ".manual"
            : name === "results"
              ? ".results"
              : name === "selection"
                ? ".selection"
                : name === "sample-status"
                  ? ".sample-status"
                  : name === "manual-order"
                    ? "[data-manual-order]"
                    : name === "manual-odd"
                      ? "[data-manual-odd]"
                      : name === "manual-even"
                        ? "[data-manual-even]"
                        : `[data-${name}]`,
      );
    }
    const catalogOptions =
      '<option value="">请选择</option>' +
      twoVTwo.catalog
        .map((name) => `<option value="${e(name)}">${e(name)}</option>`)
        .join("");
    elements.manualOdd.innerHTML = catalogOptions;
    elements.manualEven.innerHTML = catalogOptions;
    handle = shadow.querySelector(".head");
    if (!listenersBound) {
      listenersBound = true;
      shadow.addEventListener("click", onClick);
      shadow.addEventListener("change", onChange);
      // 浮窗覆盖在游戏画布上，所有操作不得穿透到游戏页面。
      for (const type of [
        "click",
        "change",
        "keydown",
        "keyup",
        "pointerdown",
        "pointermove",
        "pointercancel",
        "pointerup",
        "mousedown",
        "mouseup",
        "wheel",
      ])
        shadow.addEventListener(type, (event) => event.stopPropagation());
    }
  }

  function ensureDrag() {
    if (dragStop || !handle) return;
    dragStop = installDrag(host, handle, {
      load: () => services.preferences.get("2v2-window-position"),
      save: (position) =>
        services.preferences.set("2v2-window-position", position),
      win,
    });
    handle.title = "拖动调整浮窗位置（自动保存）";
  }

  function applyTheme() {
    if (host) host.dataset.theme = theme() || "auto";
  }

  function selectionLine(selection) {
    if (!selection?.active)
      return "未检测到 2v2 选将。进入 2v2 选将后浮窗会自动读取；也可在下方手动查表。";
    const seats = [];
    if (selection.selfSeat != null)
      seats.push(
        `己方 ${selection.selfSeat} 号位（${selection.selfSeat % 2 ? "奇数位" : "偶数位"}）`,
      );
    if (selection.teammateSeat != null)
      seats.push(
        `队友 ${selection.teammateSeat} 号位（${selection.teammateSeat % 2 ? "奇数位" : "偶数位"}）`,
      );
    const label =
      selection.modeName ||
      (selection.poolKind === "shared" ? "2v2 组队共用将框" : "2v2 分将框");
    const sharedCount =
      selection.poolKind === "shared" && Array.isArray(selection.shared)
        ? selection.shared.length
        : null;
    const countText =
      sharedCount != null
        ? `共用 ${sharedCount} 名`
        : `出框武将 ${selection.self?.length ?? 0} / ${selection.teammate?.length ?? 0} 名`;
    const reason = readinessText(selection);
    return `已识别 ${label}${selection.modeId == null ? "" : " · 模式 " + selection.modeId} · ${orderText(selection.order)}${seats.length ? " · " + seats.join(" · ") : ""} · ${countText}${reason ? " · " + reason : ""}`;
  }

  function renderSelection(selection) {
    if (!elements.selection) return;
    elements.selection.textContent = selectionLine(selection);
  }

  function addManualOption(select, name) {
    if (!name || [...select.options].some((option) => option.value === name))
      return;
    const option = document.createElement("option");
    option.value = name;
    option.textContent = name;
    select.append(option);
  }

  function prefillManual(selection) {
    if (!selection?.active) return;
    const hint = shadow.querySelector(".manual .hint");
    const sharedNames = (selection.shared || [])
      .map((card) => card?.name)
      .filter(Boolean);
    if (selection.poolKind === "shared") {
      for (const name of sharedNames) {
        addManualOption(elements.manualOdd, name);
        addManualOption(elements.manualEven, name);
      }
      if (hint)
        hint.textContent = `已读到共用框里的 ${sharedNames.length || selection.shared?.length || 0} 名武将。还没认出座位时，先选先手/后手，再挑奇数位和偶数位武将就能查。`;
    } else if (hint) hint.textContent = MANUAL_HINT;
    if (selection.selfSeat == null) return;
    const { odd, even } = splitSeats(selection);
    if (!elements.manualOrder.value)
      elements.manualOrder.value = selection.order || "";
    if (!elements.manualOdd.value && odd?.[0]?.name)
      elements.manualOdd.value = odd[0].name;
    if (!elements.manualEven.value && even?.[0]?.name)
      elements.manualEven.value = even[0].name;
  }

  function idle(message) {
    elements.results.innerHTML = `<div class="empty">${e(message)}</div>`;
  }

  function renderResult(result) {
    const rows = (result.entries || [])
      .map(
        (entry) =>
          `<li class="row"><div class="pair"><small>奇数位</small><b>${e(entry.odd)}</b><span>+</span><small>偶数位</small><b>${e(entry.even)}</b></div><div class="metric"><strong>${percent(entry.rate)}</strong><small>${e(entry.wins)} / ${e(entry.total)} 场</small>${entry.lowSample ? '<span class="low-badge">低样本</span>' : ""}</div></li>`,
      )
      .join("");
    const notes = [];
    if (result.unknownOdd || result.unknownEven)
      notes.push(
        `有 ${e((result.unknownOdd || 0) + (result.unknownEven || 0))} 名武将表里暂时没有`,
      );
    if (result.missingPairs)
      notes.push(`缺少 ${e(result.missingPairs)} 组月表记录`);
    const lowHint =
      !rows && result.lowSampleCount && !elements.low.checked
        ? `<button data-act="show-low">显示冷门搭配（${e(result.lowSampleCount)} 组 ≤50 场）</button>`
        : "";
    const empty = rows
      ? ""
      : `<div class="empty">${lowHint || "暂无对应样本。"}</div>`;
    elements.results.innerHTML =
      `<div class="meta">数据 ${e(MONTH(result.month))} · ${e(orderText(result.order))} · 共 ${e(result.eligibleCount)} 组搭配${elements.low.checked ? "（含低样本）" : "（＞50 场）"}${result.eligibleCount > (result.entries || []).length ? ` · 显示前 ${e((result.entries || []).length)} 组` : ""}</div>` +
      (rows ? `<ol class="list">${rows}</ol>` : "") +
      empty +
      (notes.length
        ? `<p class="notice">${notes.join("；")}。表里没有的搭配会显示暂无数据。</p>`
        : "");
  }

  function execute(query, kind) {
    const token = ++requestId;
    lastQuery = { kind, query: { ...query } };
    elements.results.innerHTML = '<div class="empty">正在计算推荐…</div>';
    return twoVTwo
      .recommend(query)
      .then((result) => {
        if (token !== requestId || !open) return;
        renderResult(result);
      })
      .catch((error) => {
        if (token !== requestId || !open) return;
        elements.results.innerHTML = `<div class="error">推荐失败：${e(error.message)}</div>`;
      });
  }

  function runAuto(force = false) {
    if (!autoReady(lastSelection)) return;
    const key = JSON.stringify({
      revision: lastSelection.revision,
      order: lastSelection.order,
      self: lastSelection.self,
      teammate: lastSelection.teammate,
    });
    if (!force && key === lastAutoKey) return;
    lastAutoKey = key;
    const { odd, even } = splitSeats(lastSelection);
    prefillManual(lastSelection);
    execute(
      {
        revision: lastSelection.revision,
        order: lastSelection.order,
        odd,
        even,
        includeLow: elements.low.checked,
        sort: elements.sort.value,
        limit: 12,
      },
      "auto",
    );
  }

  function runManual() {
    const order = elements.manualOrder.value,
      odd = elements.manualOdd.value,
      even = elements.manualEven.value;
    if (!order) {
      elements.results.innerHTML =
        '<div class="error">请先选择先手或后手。</div>';
      return;
    }
    if (!odd || !even) {
      elements.results.innerHTML =
        '<div class="error">请先选择奇数位和偶数位武将。</div>';
      return;
    }
    if (odd === even) {
      elements.results.innerHTML =
        '<div class="error">奇数位和偶数位不能选择同一名武将。</div>';
      return;
    }
    execute(
      {
        revision: lastSelection?.revision ?? 0,
        order,
        odd: [odd],
        even: [even],
        includeLow: elements.low.checked,
        sort: elements.sort.value,
        limit: 12,
      },
      "manual",
    );
  }

  function rerun() {
    if (!lastQuery) {
      if (autoReady(lastSelection)) runAuto(true);
      else runManual();
      return;
    }
    if (lastQuery.kind === "auto" && autoReady(lastSelection)) runAuto(true);
    else if (lastQuery.kind === "manual") runManual();
  }

  function show(options = {}) {
    ensureHost();
    applyTheme();
    pageLayer.show();
    open = true;
    dismissed = false;
    ensureDrag();
    if (options.manual) {
      manualRequested = true;
      elements.manual.open = true;
    }
    renderSelection(lastSelection);
    if (autoReady(lastSelection)) runAuto(true);
    else {
      prefillManual(lastSelection);
      elements.manual.open = true;
      idle(
        lastSelection?.active
          ? incompleteText(lastSelection)
          : "尚未检测到 2v2 选将。进入 2v2 选将后浮窗会自动读取；也可在下方手动查表。",
      );
    }
  }

  function hide() {
    if (!host) return;
    open = false;
    pageLayer.hide();
    requestId++;
    lastQuery = null;
    lastAutoKey = "";
    elements?.results && (elements.results.innerHTML = "");
  }

  function close() {
    dismissed = true;
    manualRequested = false;
    hide();
    twoVTwo.release();
  }

  function onSelection(selection) {
    lastSelection = selection;
    if (!selection?.active) {
      dismissed = false;
      if (open && !manualRequested) {
        hide();
        twoVTwo.release();
      } else if (open) {
        renderSelection(selection);
        idle("已离开 2v2 选将；仍可用下方手动查表。");
      }
      return;
    }
    if (!open) {
      if (dismissed || !autoOpen) return;
      show();
      return;
    }
    renderSelection(selection);
    if (autoReady(selection)) runAuto();
    else {
      prefillManual(selection);
      elements.manual.open = true;
      idle(incompleteText(selection));
    }
  }

  function sample() {
    try {
      const status = twoVTwo.downloadSample();
      elements.sampleStatus.textContent =
        status === "selection-matched"
          ? "已保存选将信息"
          : "已保存排查文件，反馈问题时请附一张选将截图";
    } catch (error) {
      elements.sampleStatus.textContent = "采样失败：" + error.message;
    }
  }

  function onClick(event) {
    const action = event.target.closest("[data-act]")?.dataset.act;
    if (!action) return;
    if (action === "fold") {
      collapsed = !collapsed;
      elements.window.classList.toggle("collapsed", collapsed);
      shadow.querySelector('[data-act="fold"]').textContent = collapsed
        ? "展开"
        : "收起";
    } else if (action === "close") close();
    else if (action === "refresh") rerun();
    else if (action === "manual-search") runManual();
    else if (action === "sample") sample();
    else if (action === "show-low") {
      elements.low.checked = true;
      rerun();
    }
  }

  function onChange(event) {
    if (event.target === elements.sort || event.target === elements.low) {
      if (lastQuery) rerun();
    }
  }

  const unsubscribe = twoVTwo.subscribeSelection(onSelection);
  return {
    show,
    hide,
    close,
    syncTheme() {
      applyTheme();
    },
    get open() {
      return open;
    },
    destroy() {
      unsubscribe?.();
      requestId++;
      dragStop?.();
      pageLayer?.destroy();
      host?.remove();
      host = null;
      open = false;
      twoVTwo.release();
    },
  };
}
