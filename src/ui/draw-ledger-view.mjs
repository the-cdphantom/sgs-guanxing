import { createDrawShare } from "./draw-share-card.mjs";
import { canShareSinglePool } from "../draw-ledger/luck-rating.mjs";
import { FAMILIES } from "../draw-ledger/catalog.mjs";

export const DRAW_CATEGORIES = Object.freeze([
  { key: "recruit", label: "纳贤" },
  { key: "general-recruit", label: "武将／将星招募" },
  { key: "skin", label: "锦绣" },
  { key: "pray", label: "祈福" },
  { key: "wheel", label: "转盘／夺宝" },
  { key: "jade-box", label: "宝玉盒子" },
  { key: "resource-box", label: "资源宝箱" },
  { key: "other", label: "其他活动" },
  { key: "pending", label: "待归期" },
]);

export function poolCategory(pool) {
  if (!pool) return "other";
  if (
    pool.family === "general-ticket" ||
    pool.family === "general-star" ||
    pool.category === "general-recruit"
  )
    return "general-recruit";
  if (pool.periodStart == null && !pool.month) return "pending";
  if (pool.category === "recruit" || pool.family === "recruit")
    return "recruit";
  if (pool.family === "skin") return "skin";
  if (pool.family === "pray") return "pray";
  if (
    pool.family === "wheel" ||
    pool.family === "wheel-new" ||
    pool.family === "wheel-phoenix"
  )
    return "wheel";
  if (pool.family === "jade-box") return "jade-box";
  if (pool.family === "resource-box") return "resource-box";
  return pool.periodStart == null ? "pending" : "other";
}

const categoryLabel = (key) =>
  DRAW_CATEGORIES.find((entry) => entry.key === key)?.label || "其他活动";

export const DRAW_CSS = `.draw-ledger{display:grid;gap:12px;min-width:0;font-size:13px}.draw-categories{display:flex;gap:4px;flex-wrap:wrap;border-bottom:1px solid var(--yjcm-stargazer-border);padding-bottom:8px}.draw-categories button{padding:7px 11px;border:1px solid transparent;border-radius:7px;background:transparent;color:var(--yjcm-stargazer-muted);font-size:12px}.draw-categories button[aria-selected="true"]{background:var(--yjcm-stargazer-tag);border-color:var(--yjcm-stargazer-goldBorder);color:var(--yjcm-stargazer-accent)}.draw-categories button:focus-visible{outline:2px solid var(--yjcm-stargazer-accent);outline-offset:2px}.draw-category-select{display:none;width:100%;padding:8px 10px;border:1px solid var(--yjcm-stargazer-border);border-radius:7px;background:var(--yjcm-stargazer-input);color:var(--yjcm-stargazer-text);font:inherit}.draw-status{display:flex;align-items:center;gap:10px;flex-wrap:wrap;color:var(--yjcm-stargazer-muted);font-size:12px}.draw-status .dot{width:7px;height:7px;border-radius:50%;background:var(--yjcm-stargazer-accent)}.draw-status .dot.waiting{background:var(--yjcm-stargazer-warning)}.draw-status .dot.unsupported{background:var(--yjcm-stargazer-bad)}.draw-actions{display:flex;gap:8px;flex-wrap:wrap;margin-left:auto}.draw-share-button{margin-top:10px;padding:5px 10px;border:1px solid var(--yjcm-stargazer-goldBorder);border-radius:7px;background:var(--yjcm-stargazer-button);color:var(--yjcm-stargazer-accent);font-size:12px;cursor:pointer}.draw-body{display:grid;grid-template-columns:minmax(180px,260px) minmax(0,1fr);gap:12px;min-height:0}.draw-pools{display:flex;flex-direction:column;gap:10px;min-width:0;max-height:min(62vh,680px);overflow:auto;padding-right:2px}.draw-group-title{font-size:11px;color:var(--yjcm-stargazer-muted);padding:4px 2px;border-bottom:1px solid var(--yjcm-stargazer-border);margin-top:2px}.draw-pool{display:flex;flex-direction:column;gap:2px;width:100%;text-align:left;padding:7px 9px;border:1px solid var(--yjcm-stargazer-border);border-radius:8px;background:var(--yjcm-stargazer-card);color:var(--yjcm-stargazer-text);cursor:pointer}.draw-pool:hover{background:var(--yjcm-stargazer-hover)}.draw-pool[aria-pressed="true"]{border-color:var(--yjcm-stargazer-goldBorder);box-shadow:0 0 0 1px var(--yjcm-stargazer-goldBorder)}.draw-pool b{font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.draw-pool small{font-size:11px;color:var(--yjcm-stargazer-muted)}.draw-main{min-width:0;display:flex;flex-direction:column;gap:12px}.draw-card{border:1px solid var(--yjcm-stargazer-border);border-radius:10px;background:var(--yjcm-stargazer-card);padding:12px 14px;min-width:0}.draw-card h3{margin:0 0 6px;font-size:16px}.draw-card h4{margin:10px 0 6px;font-size:13px}.draw-meta{font-size:12px;color:var(--yjcm-stargazer-muted);line-height:1.8}.draw-note{font-size:11px;color:var(--yjcm-stargazer-muted);line-height:1.7;margin-top:6px}.draw-stats{display:flex;gap:18px;flex-wrap:wrap;margin:8px 0}.draw-stats div{min-width:78px}.draw-stats b{display:block;font-size:20px;color:var(--yjcm-stargazer-accent)}.draw-stats small{font-size:11px;color:var(--yjcm-stargazer-muted)}.draw-list{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:6px}.draw-hit{display:flex;justify-content:space-between;gap:10px;padding:6px 8px;border-left:3px solid var(--yjcm-stargazer-goldBorder);background:var(--yjcm-stargazer-tag);border-radius:0 6px 6px 0}.draw-hit b{color:var(--yjcm-stargazer-accent)}.draw-hit small{display:block;color:var(--yjcm-stargazer-muted);font-size:11px}.draw-batch{border:1px solid var(--yjcm-stargazer-border);border-radius:8px;padding:8px 10px;margin:6px 0}.draw-batch-head{display:flex;justify-content:space-between;gap:8px;font-size:12px;color:var(--yjcm-stargazer-muted)}.draw-batch-head b{color:var(--yjcm-stargazer-text)}.draw-items{display:flex;flex-wrap:wrap;gap:4px 10px;margin-top:5px;font-size:12px}.draw-items span{color:var(--yjcm-stargazer-text)}.draw-items .key{color:var(--yjcm-stargazer-accent);font-weight:600}.draw-prob{display:flex;flex-direction:column;gap:3px;font-size:12px;margin-top:6px}.draw-prob-head,.draw-prob-row{display:grid;grid-template-columns:minmax(120px,1.5fr) repeat(3,minmax(70px,.7fr));gap:8px;padding:4px 7px;border-radius:4px}.draw-prob-head{color:var(--yjcm-stargazer-muted);font-size:11px;border-bottom:1px solid var(--yjcm-stargazer-border)}.draw-prob-row:nth-child(even){background:var(--yjcm-stargazer-tag)}.draw-prob-row span:not(:first-child){text-align:right;font-variant-numeric:tabular-nums}.draw-keys{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:5px 12px;max-height:240px;overflow:auto;margin-top:6px}.draw-key{display:flex;align-items:center;gap:6px;font-size:12px;min-width:0}.draw-key label{display:flex;align-items:center;flex-wrap:wrap;gap:5px;min-width:0;flex:1;cursor:pointer}.draw-key span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.draw-key .draw-min{flex-basis:100%;margin-left:17px;font-size:10px;color:var(--yjcm-stargazer-muted);white-space:nowrap}.draw-key button{font-size:11px;padding:2px 6px}.draw-pager{display:flex;align-items:center;gap:8px;margin-top:8px;font-size:12px;color:var(--yjcm-stargazer-muted)}.draw-empty{padding:24px;border:1px dashed var(--yjcm-stargazer-border);border-radius:10px;color:var(--yjcm-stargazer-muted);line-height:1.9}.draw-clear{background:transparent;color:var(--yjcm-stargazer-bad);border-color:var(--yjcm-stargazer-bad)}.draw-error{color:var(--yjcm-stargazer-bad);font-size:12px}.draw-loading{color:var(--yjcm-stargazer-muted);padding:12px}@media(max-width:760px){.draw-body{grid-template-columns:1fr}.draw-pools{max-height:220px}.draw-actions{width:100%;margin-left:0}.draw-categories{display:none}.draw-category-select{display:block}.draw-prob-head,.draw-prob-row{grid-template-columns:minmax(96px,1.4fr) repeat(3,minmax(52px,.7fr));gap:4px;font-size:11px}}`;

const familyName = (family) => FAMILIES[family] || "抽奖";
const percent = (rate) => `${(Number(rate) * 100).toFixed(1)}%`;
export const isJadeBox = (family) => family === "jade-box";
export const isResourceBox = (family) => family === "resource-box";
const isBoxFamily = (family) => isJadeBox(family) || isResourceBox(family);
const isGeneralRecruitPool = (pool) =>
  pool?.family === "general-ticket" ||
  pool?.family === "general-star" ||
  pool?.category === "general-recruit";
const isRecruitPool = (pool) =>
  pool?.family === "recruit" || pool?.category === "recruit";
const drawUnit = (family) =>
  isJadeBox(family) ? "盒" : isResourceBox(family) ? "箱" : "抽";

export function formatDrawTime(value) {
  const date = new Date(Number(value) + 8 * 3600000);
  if (!Number.isFinite(date.getTime())) return "时间未知";
  return date.toISOString().slice(0, 16).replace("T", " ");
}

const detailPeriod = (pool) =>
  pool.month
    ? `按月 · ${pool.month}`
    : pool.periodStart == null
      ? "待归期 · " + (pool.pendingDay || "日期未知")
      : formatDrawTime(pool.periodStart) +
        " — " +
        formatDrawTime(pool.periodEnd);

export function drawRangeText(hit, family = "") {
  const unit = drawUnit(family);
  return hit.exact
    ? `第 ${hit.firstDraw} ${unit}`
    : `第 ${hit.firstDraw}–${hit.lastDraw} ${unit}（${
        isBoxFamily(family) ? "本次连开内" : "这次十连内"
      }）`;
}

export function drawGapText(hit, family = "") {
  return hit.drawsSincePrevious == null
    ? ""
    : `距上次同道具 ${hit.drawsSincePrevious} ${drawUnit(family)}`;
}

export function batchRangeText(batch, family = "") {
  const unit = drawUnit(family);
  return batch.firstDraw === batch.lastDraw
    ? `第 ${batch.firstDraw} ${unit}`
    : `第 ${batch.firstDraw}–${batch.lastDraw} ${unit}`;
}

export function poolCountText(pool, count = pool?.totalDraws ?? 0) {
  return isJadeBox(pool?.family)
    ? `共开 ${count} 盒`
    : isResourceBox(pool?.family)
      ? `共开 ${count} 箱`
      : `共记录 ${count} 抽`;
}

export function groupPools(pools) {
  const groups = new Map();
  for (const pool of pools || []) {
    const monthly = Boolean(pool.month);
    const pending = pool.periodStart == null && !monthly;
    const key = monthly
      ? "month:" + pool.month
      : pending
        ? "pending:" + (pool.pendingDay || "unknown")
        : pool.periodStart + ":" + pool.periodEnd;
    if (!groups.has(key))
      groups.set(key, {
        key,
        pending,
        start: monthly
          ? Date.parse(pool.month + "-01T00:00:00Z")
          : pending
            ? -Infinity
            : pool.periodStart,
        end: pending || monthly ? -Infinity : pool.periodEnd,
        label: monthly
          ? "按月 · " + pool.month
          : pending
            ? "待归期 · " + (pool.pendingDay || "日期未知")
            : formatDrawTime(pool.periodStart).slice(0, 10) +
              " — " +
              formatDrawTime(pool.periodEnd).slice(0, 10),
        pools: [],
      });
    groups.get(key).pools.push(pool);
  }
  return [...groups.values()]
    .map((group) => ({
      ...group,
      pools: group.pools.sort(
        (a, b) => b.lastAt - a.lastAt || a.key.localeCompare(b.key),
      ),
    }))
    .sort((a, b) => b.start - a.start || a.label.localeCompare(b.label));
}

const captureLabel = {
  waiting: "等待游戏就绪…",
  listening: "正在记录",
  unsupported: "还没连上游戏（刷新一下游戏试试）",
};

export function createDrawLedgerView({ document, ledger, download }) {
  let root = null,
    share = null,
    container = null,
    unsubscribe = null,
    categoryTabs = null,
    categorySelect = null,
    pools = [],
    category = null,
    selectedByCategory = new Map(),
    selected = null,
    detail = null,
    state = ledger.getState?.() || {
      capture: "waiting",
      revision: 0,
      unrecognized: 0,
      error: null,
    },
    loading = false,
    error = "",
    token = 0,
    historyPage = 0,
    settingsOpen = false,
    clearStep = 0,
    dirty = true;

  function restoreScroll(fn) {
    const scroll = container?.scrollTop;
    fn();
    if (container && scroll != null) container.scrollTop = scroll;
  }

  function openShare(initialMode) {
    if (!share) return;
    void share.open({
      detail,
      selectedPool: pools.find((pool) => pool.key === selected) || null,
      poolList: pools,
      initialMode,
    });
  }

  function shell() {
    root = document.createElement("section");
    root.className = "draw-ledger";
    root.setAttribute("aria-label", "抽卡记录");
    root.innerHTML = `<div class="draw-status"><span class="dot"></span><span class="capture"></span><span class="extra"></span><span class="draw-actions"><button type="button" data-draw="summary">本期总结</button><button type="button" data-draw="export">导出记录</button><button type="button" data-draw="clear" class="draw-clear">清空记录</button></span></div><p class="draw-error" hidden></p><div class="draw-categories" role="tablist" aria-label="活动大类">${DRAW_CATEGORIES.map((entry) => `<button type="button" role="tab" data-draw-category="${entry.key}" aria-selected="false">${entry.label}</button>`).join("")}</div><select class="draw-category-select" aria-label="活动大类">${DRAW_CATEGORIES.map((entry) => `<option value="${entry.key}">${entry.label}</option>`).join("")}</select><div class="draw-body"><aside class="draw-pools" aria-label="抽卡池"></aside><div class="draw-main"></div></div>`;
    share = createDrawShare({
      document,
      container: root,
      ledger,
      pools,
    });
    categoryTabs = root.querySelector(".draw-categories");
    categorySelect = root.querySelector(".draw-category-select");
    categoryTabs.addEventListener("click", (event) => {
      const key = event.target.closest("[data-draw-category]")?.dataset.drawCategory;
      if (key) selectCategory(key);
    });
    categoryTabs.addEventListener("keydown", (event) => {
      if (!["ArrowLeft", "ArrowRight"].includes(event.key)) return;
      const buttons = [...categoryTabs.querySelectorAll("[data-draw-category]")];
      const index = buttons.indexOf(
        categoryTabs.querySelector('[aria-selected="true"]'),
      );
      if (index < 0) return;
      event.preventDefault();
      const next =
        buttons[(index + (event.key === "ArrowRight" ? 1 : -1) + buttons.length) % buttons.length];
      next.focus();
      selectCategory(next.dataset.drawCategory);
    });
    categorySelect.addEventListener("change", () =>
      selectCategory(categorySelect.value),
    );
    root
      .querySelector('[data-draw="export"]')
      .addEventListener("click", exportLedger);
    root
      .querySelector('[data-draw="clear"]')
      .addEventListener("click", clearLedger);
    root
      .querySelector('[data-draw="summary"]')
      .addEventListener("click", () => openShare("period"));
    container.append(root);
  }

  function ensureShell() {
    if (root?.isConnected && root.parentNode === container) return;
    share?.destroy();
    share = null;
    root?.remove();
    if (container) container.replaceChildren();
    clearStep = 0;
    settingsOpen = false;
    shell();
    dirty = true;
  }

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function renderStatus() {
    const capture = root.querySelector(".capture");
    const dot = root.querySelector(".dot");
    capture.textContent = captureLabel[state.capture] || "正在准备";
    dot.className = "dot " + (state.capture || "");
    const extras = [];
    if (state.unrecognized)
      extras.push(`有 ${state.unrecognized} 笔发奖没认出来`);
    if (state.error) extras.push(state.error);
    root.querySelector(".extra").textContent = extras.join(" · ");
    const errorNode = root.querySelector(".draw-error");
    errorNode.hidden = !error;
    errorNode.textContent = error;
    const clear = root.querySelector('[data-draw="clear"]');
    clear.textContent =
      clearStep === 1 ? "确认清空（不可恢复）" : "清空记录";
    const exportButton = root.querySelector('[data-draw="export"]');
    exportButton.disabled = loading;
  }

  function categoryPools() {
    return pools.filter((pool) => poolCategory(pool) === category);
  }

  function renderCategories() {
    if (!categoryTabs || !categorySelect) return;
    for (const button of categoryTabs.querySelectorAll("[data-draw-category]")) {
      const active = button.dataset.drawCategory === category;
      button.setAttribute("aria-selected", String(active));
      button.tabIndex = active ? 0 : -1;
    }
    categorySelect.value = category || "recruit";
  }

  function renderPools() {
    const list = root.querySelector(".draw-pools");
    list.replaceChildren();
    const visiblePools = categoryPools();
    if (!visiblePools.length) {
      list.append(
        element(
          "p",
          "draw-loading",
          loading
            ? "正在读取抽卡记录…"
            : `「${categoryLabel(category)}」还没有记录。正常抽奖发奖后会自动记下来；记录只存在你这台电脑里，不读账号也不会替你抽。`,
        ),
      );
      return;
    }
    for (const group of groupPools(visiblePools)) {
      list.append(element("div", "draw-group-title", group.label));
      for (const pool of group.pools) {
        const button = element("button", "draw-pool");
        button.type = "button";
        button.dataset.poolKey = pool.key;
        button.setAttribute("aria-pressed", String(pool.key === selected));
        button.append(element("b", null, pool.name));
        button.append(
          element(
            "small",
            null,
            `${poolCountText(pool)} · ${pool.batchCount} 次 · ${formatDrawTime(pool.lastAt)}`,
          ),
        );
        button.addEventListener("click", () => selectPool(pool.key));
        list.append(button);
      }
    }
  }

  function resourceProbabilityCard(stats) {
    const card = element("div", "draw-card");
    card.append(element("h3", null, "各物品开出情况"));
    card.append(
      element(
        "p",
        "draw-note",
        stats.excluded === 0
          ? `已统计 ${stats.sample} 箱开箱数据（本地参考比例）。`
          : `共 ${stats.sample} 箱参与比例计算，另有 ${stats.excluded} 箱对不上箱数只记了数量。`,
      ),
    );
    if (!stats.items.length) {
      card.append(element("p", "draw-note", "还没有可统计的开箱记录。"));
      return card;
    }
    const table = element("div", "draw-prob");
    const head = element("div", "draw-prob-head");
    for (const label of ["物品", "实际获得", "开出箱数", "样本比例"])
      head.append(element("span", null, label));
    table.append(head);
    for (const item of stats.items) {
      const row = element("div", "draw-prob-row");
      row.append(element("span", null, item.name));
      row.append(element("span", null, String(item.quantity)));
      row.append(element("span", null, String(item.hits)));
      row.append(
        element(
          "span",
          null,
          item.rate == null ? "样本不足" : percent(item.rate),
        ),
      );
      table.append(row);
    }
    card.append(table);
    return card;
  }

  function mergedBoxItems(items) {
    const rows = new Map();
    for (const item of items || []) {
      const key = [
        item.id,
        item.replacedId ?? "",
        item.replacedName ?? "",
        item.replacedKey ? "1" : "0",
      ].join("|");
      const row = rows.get(key);
      if (row) {
        row.quantity += Number(item.quantity) || 0;
        row.replacedQuantity =
          (Number(row.replacedQuantity) || 0) +
          (Number(item.replacedQuantity) || 0);
        row.key = Boolean(row.key || item.key);
      } else
        rows.set(key, {
          ...item,
          quantity: Number(item.quantity) || 0,
          replacedQuantity: Number(item.replacedQuantity) || 0,
        });
    }
    return [...rows.values()];
  }

  function renderDetail() {    const main = root.querySelector(".draw-main");
    main.replaceChildren();
    if (!selected) {
      main.append(
        element(
          "div",
          "draw-empty",
          `「${categoryLabel(category)}」还没有记录。正常抽奖发奖后会自动记下来；记录只存在你这台电脑里，不读账号也不会替你抽。`,
        ),
      );
      return;
    }
    if (loading && !detail) {
      main.append(element("div", "draw-loading", "正在读取这个池子的流水…"));
      return;
    }
    if (!detail) {
      main.append(element("div", "draw-empty", "没有找到这个池子的记录。"));
      return;
    }
    const pool = detail.pool;
    const card = element("div", "draw-card");
    card.append(element("h3", null, pool.name));
    card.append(
      element(
        "div",
        "draw-meta",
        `${familyName(pool.family)} · ${detailPeriod(pool)}`,
      ),
    );
    const jade = isJadeBox(pool.family);
    const resource = isResourceBox(pool.family);
    const recruit = isRecruitPool(pool);
    const generalRecruit = isGeneralRecruitPool(pool);
    const recruitStats = detail.recruitStats || {
      draws: pool.totalDraws,
      convertedTokens: 0,
      tokensPerDraw: null,
    };
    const resourceStats = detail.resourceBoxStats || {
      opened: pool.totalDraws,
      sample: 0,
      excluded: 0,
      items: [],
    };
    const stats = element("div", "draw-stats");
    const statPairs = generalRecruit
      ? [
          [recruitStats.draws, "总抽数"],
          [recruitStats.convertedTokens, "转换将符"],
          [
            recruitStats.tokensPerDraw == null
              ? "暂无"
              : Number(recruitStats.tokensPerDraw).toFixed(1),
            "平均每抽将符",
          ],
        ]
      : recruit
        ? [
            [pool.totalDraws, "共记录抽数"],
            [pool.batchCount, "抽奖次数"],
          ]
        : resource
        ? [
            [resourceStats.opened, "总开箱数"],
            [pool.batchCount, "开箱次数"],
            [resourceStats.sample, "有效样本箱数"],
          ]
        : jade
          ? [
              [pool.totalDraws, "共开盒数"],
              [pool.batchCount, "开盒次数"],
            ]
          : [
              [pool.totalDraws, "共记录抽数"],
              [pool.batchCount, "抽奖次数"],
            ];
    for (const [value, label] of statPairs) {
      const item = element("div");
      item.append(element("b", null, String(value)));
      item.append(element("small", null, label));
      stats.append(item);
    }
    card.append(stats);
    card.append(
      element(
        "p",
        "draw-note",
        generalRecruit
          ? "只算装插件以后的抽数；将符只算重复武将转出来的实得数量，直接送的将符和转成将印的不算。平均每抽将符 = 转换将符 ÷ 总抽数，没抽过时不显示。"
          : recruit
            ? "只算装插件以后的纳贤抽数，不等于游戏历史或保底进度。主推武将和重复转换按当期名单统计，十连只显示在这次十连的范围内。"
            : resource
            ? "只算装插件以后的开箱数。下面比例是根据你自己的开箱算出的参考值，不是官方概率；少数对不上箱数的记录只记数量，不拿来算比例。"
            : jade
              ? "只算装插件以后实际打开的盒数（买了没开、普通礼包和累计领奖不算）。连开没法区分单盒顺序，只显示在本次连开的范围内。"
              : "只算装插件以后的抽数，不等于游戏历史或保底。十连没法知道具体第几发出货，只显示在这次十连的范围内。",
      ),
    );
    if (canShareSinglePool(pool).eligible) {
      const shareButton = element("button", "draw-share-button", "分享抽卡记录");
      shareButton.type = "button";
      shareButton.dataset.draw = "share";
      shareButton.addEventListener("click", () => openShare("single"));
      card.append(shareButton);
    }
    if (generalRecruit) {
      main.append(card);
    } else if (resource) {
      main.append(card, resourceProbabilityCard(resourceStats));
    } else {
    const hits = element("div", "draw-card");
    hits.append(element("h3", null, "关键道具出货"));
    if (detail.keyHits.length) {
      const list = element("ul", "draw-list");
      for (const hit of detail.keyHits) {
        const row = element("li", "draw-hit");
        const left = element("div");
        left.append(element("b", null, `${hit.name} × ${hit.quantity}`));
        left.append(element("small", null, drawRangeText(hit, pool.family)));
        const gap = drawGapText(hit, pool.family);
        if (gap) left.append(element("small", null, gap));
        if (hit.replacedQuantity > 0)
          left.append(
            element("small", null, `其中 ${hit.replacedQuantity} 个重复转换`),
          );
        if (hit.compensationQuantity > 0)
          left.append(
            element(
              "small",
              null,
              `其中 ${hit.compensationQuantity} 个来自返还`,
            ),
          );
        row.append(left);
        list.append(row);
      }
      hits.append(list);
    } else {
      hits.append(
        element(
          "p",
          "draw-note",
          "还没有关键道具出货。可在下方勾选或取消关键道具。",
        ),
      );
    }
    main.append(card, hits);

    const settings = element("details", "draw-card");
    settings.open = settingsOpen;
    settings.addEventListener("toggle", () => {
      settingsOpen = settings.open;
    });
    settings.append(
      element(
        "summary",
        null,
        `关键道具设置（${detail.itemOptions.length} 种道具）`,
      ),
    );
    if (detail.itemOptions.some((item) => item.defaultMinQuantity > 1)) {
      settings.append(
        element(
          "p",
          "draw-note",
          "单次给够数量才算重点出货，比如一次给 ≥100 同心结才算，两次 50 不凑一起算。",
        ),
      );
    }
    const grid = element("div", "draw-keys");
    for (const item of detail.itemOptions) {
      const row = element("div", "draw-key");
      const label = element("label");
      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.checked = Boolean(item.key);
      checkbox.dataset.keyItem = String(item.id);
      checkbox.addEventListener("change", () =>
        setKeyItem(item.id, checkbox.checked),
      );
      label.append(checkbox, element("span", null, item.name));
      if (item.defaultMinQuantity > 1)
        label.append(
          element(
            "small",
            "draw-min",
            `默认：单条 ≥${item.defaultMinQuantity} 个`,
          ),
        );
      row.append(label);
      if (item.override !== null) {
        const restore = element("button", null, "默认");
        restore.type = "button";
        restore.dataset.restoreKey = String(item.id);
        restore.addEventListener("click", () => setKeyItem(item.id, null));
        row.append(restore);
      }
      grid.append(row);
    }
    settings.append(grid);
    main.append(settings);
    }

    const history = element("div", "draw-card");
    history.append(
      element(
        "h3",
        null,
        generalRecruit
          ? "招募流水"
          : jade
            ? "开盒流水"
            : resource
              ? "开箱流水"
              : "抽奖流水",
      ),
    );
    const pageSize = 10;
    const pages = Math.max(1, Math.ceil(detail.batches.length / pageSize));
    historyPage = Math.min(Math.max(0, historyPage), pages - 1);
    const visible = detail.batches.slice(
      historyPage * pageSize,
      (historyPage + 1) * pageSize,
    );
    for (const batch of visible) {
      const box = element("div", "draw-batch");
      const head = element("div", "draw-batch-head");
      head.append(
        element(
          "b",
          null,
          batchRangeText(batch, pool.family),
        ),
      );
      head.append(element("span", null, formatDrawTime(batch.at)));
      box.append(head);
      const items = element("div", "draw-items");
      if (generalRecruit) {
        const tokens = Number(batch.convertedTokens) || 0;
        items.append(
          element(
            "span",
            tokens > 0 ? "key" : null,
            `转换将符 × ${tokens}`,
          ),
        );
        if (!tokens) items.append(element("span", "muted", "没转出将符"));
      } else
        for (const item of jade ? mergedBoxItems(batch.items) : batch.items) {
          const text = `${item.name} × ${item.quantity}`;
          items.append(
            element("span", item.key ? "key" : null, text),
          );
          if (item.replacedId)
            items.append(
              element(
                "span",
                item.replacedKey ? "key" : "muted",
                `由原奖品 ${item.replacedName} × ${item.replacedQuantity} 转换`,
              ),
            );
        }
      box.append(items);
      history.append(box);
    }
    if (!detail.batches.length)
      history.append(
        element(
          "p",
          "draw-note",
          generalRecruit
            ? "还没有招募流水。"
            : jade
              ? "还没有开盒流水。"
              : resource
                ? "还没有开箱流水。"
                : "还没有抽奖流水。",
        ),
      );
    const pager = element("div", "draw-pager");
    const prev = element("button", null, "上一页");
    prev.type = "button";
    prev.disabled = historyPage === 0;
    prev.addEventListener("click", () => {
      historyPage--;
      render();
    });
    const next = element("button", null, "下一页");
    next.type = "button";
    next.disabled = historyPage >= pages - 1;
    next.addEventListener("click", () => {
      historyPage++;
      render();
    });
    pager.append(
      prev,
      element(
        "span",
        null,
        `${historyPage + 1} / ${pages} 页 · ${detail.batches.length} 次`,
      ),
      next,
    );
    history.append(pager);
    main.append(history);
  }

  function render() {
    if (!root) return;
    restoreScroll(() => {
      renderStatus();
      renderCategories();
      renderPools();
      renderDetail();
    });
  }

  function selectCategory(key) {
    if (!DRAW_CATEGORIES.some((entry) => entry.key === key)) return;
    if (key === category && selected) return;
    category = key;
    token++;
    loading = false;
    clearStep = 0;
    settingsOpen = false;
    historyPage = 0;
    detail = null;
    error = "";
    const visible = categoryPools();
    if (!visible.length && !pools.length) {
      void loadPools();
      return;
    }
    const remembered = selectedByCategory.get(key);
    selected = visible.some((pool) => pool.key === remembered)
      ? remembered
      : (visible[0]?.key ?? null);
    render();
    if (selected) void loadPool(selected);
  }

  async function loadPool(key, { preserve = false } = {}) {
    const my = ++token;
    const target = pools.find((pool) => pool.key === key);
    if (target && poolCategory(target) !== category)
      category = poolCategory(target);
    const sameDetail =
      preserve && detail?.pool?.key === key && detail?.pool?.key === selected;
    if (key !== selected) {
      clearStep = 0;
      settingsOpen = false;
    }
    selected = key;
    selectedByCategory.set(category, key);
    if (!sameDetail) {
      detail = null;
      historyPage = 0;
    }
    loading = true;
    error = "";
    render();
    try {
      const value = await ledger.readPool(key);
      if (my !== token) return;
      detail = value;
      loading = false;
      if (!value) error = "没有找到这个池子的记录。";
      render();
    } catch (err) {
      if (my !== token) return;
      loading = false;
      error = "读取抽卡记录失败：" + err.message;
      render();
    }
  }

  async function loadPools({ preserveDetail = false } = {}) {
    const my = ++token;
    loading = true;
    error = "";
    render();
    try {
      let next = await ledger.listPools();
      if (my !== token) return;
      // 首次打开时偶发读到空列表（例如另一个标签页刚写入尚未可见），
      // 再给本地库一次很短的确认机会，避免把已有账本显示成“还没有记录”。
      if (!Array.isArray(next) || !next.length) {
        await new Promise((resolve) => setTimeout(resolve, 120));
        if (my !== token) return;
        const retry = await ledger.listPools();
        if (my !== token) return;
        if (Array.isArray(retry) && retry.length) next = retry;
      }
      pools = Array.isArray(next) ? next : [];
      dirty = false;
      if (!category) {
        category =
          DRAW_CATEGORIES.map((entry) => entry.key).find((key) =>
            pools.some((pool) => poolCategory(pool) === key),
          ) || "recruit";
      }
      const visible = categoryPools();
      const remembered = selectedByCategory.get(category);
      if (!visible.some((pool) => pool.key === remembered)) {
        settingsOpen = false;
        clearStep = 0;
      }
      selected = visible.some((pool) => pool.key === remembered)
        ? remembered
        : (visible[0]?.key ?? null);
      if (!selected) {
        detail = null;
        loading = false;
        render();
        return;
      }
      selectedByCategory.set(category, selected);
      await loadPool(selected, { preserve: preserveDetail });
    } catch (err) {
      if (my !== token) return;
      loading = false;
      error = "读取抽卡记录失败：" + err.message;
      render();
    }
  }

  function selectPool(key) {
    if (key === selected && detail) return;
    clearStep = 0;
    settingsOpen = false;
    historyPage = 0;
    void loadPool(key);
  }

  async function setKeyItem(id, value) {
    if (!selected) return;
    const item = detail?.itemOptions.find((entry) => entry.id === id);
    const previous = item
      ? { override: item.override, key: item.key }
      : null;
    if (item) {
      item.override = value;
      item.key = value === null ? item.defaultKey : value;
      render();
    }
    try {
      // setKeyItem 会让 service 触发 revision 订阅，由订阅统一刷新一次；
      // 这里不再额外 readPool，避免同一次勾选读两遍、详情闪烁。
      await ledger.setKeyItem(selected, id, value);
    } catch (err) {
      if (item && previous) {
        item.override = previous.override;
        item.key = previous.key;
      }
      error = "保存关键道具设置失败：" + err.message;
      render();
    }
  }

  async function exportLedger() {
    if (clearStep) {
      clearStep = 0;
      render();
    }
    try {
      const data = await ledger.exportLedger();
      const date = formatDrawTime(Date.now()).slice(0, 10);
      download(
        `观星问计-抽卡记录-${date}.json`,
        JSON.stringify(data, null, 2),
        "application/json",
      );
    } catch (err) {
      error = "导出抽卡记录失败：" + err.message;
      render();
    }
  }

  async function clearLedger() {
    if (clearStep !== 1) {
      clearStep = 1;
      render();
      return;
    }
    try {
      await ledger.clear();
      clearStep = 0;
      settingsOpen = false;
      pools = [];
      selected = null;
      detail = null;
      await loadPools();
    } catch (err) {
      error = "清空抽卡记录失败：" + err.message;
      render();
    }
  }

  unsubscribe = ledger.subscribe?.((next) => {
    // A storage failure also emits a status. Reading again on that notification
    // would enqueue another failed read forever and block all browser events.
    const changed = next.revision !== state.revision;
    state = next;
    if (!root?.isConnected) dirty ||= changed;
    else if (changed) void loadPools({ preserveDetail: true });
    else renderStatus();
  });

  return {
    show(target) {
      container = target;
      ensureShell();
      render();
      if (dirty) void loadPools();
    },
    refresh() {
      if (root?.isConnected) void loadPools();
      else dirty = true;
    },
    destroy() {
      token++;
      unsubscribe?.();
      share?.destroy();
      share = null;
      root?.remove();
      root = null;
      container = null;
    },
  };
}
