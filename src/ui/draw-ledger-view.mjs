import { createDrawShare } from "./draw-share-card.mjs";
import { rateSinglePool } from "../draw-ledger/luck-rating.mjs";
import { FAMILIES } from "../draw-ledger/catalog.mjs";
import { artType, badgeLetter, createDrawArt, depthReference, depthTone, drawDepth, poolArtId } from "./draw-art.mjs";
import { createRankView, RANK_CSS } from "./rank-view.mjs";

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

export const DRAW_CSS = `.draw-ledger,.draw-share-modal,.draw-art-dialog{--paper:#fffcf5;--wash:#f8f1e4;--base:#f3eadb;--line:#dfd1b8;--gold:#b08846;--ink:#2a2118;--muted:#766654;--seal:#b43b2b;--accent:#b43b2b;--accentInk:#fff9f0;--early:#2e6476;--mid:#a67c37;--late:#b43b2b;--serif:"Noto Serif SC","Songti SC","STSong",SimSun,serif;color:var(--ink);font:13px/1.6 "PingFang SC","Microsoft YaHei",sans-serif;font-variant-numeric:tabular-nums}
:host([data-theme=dark]) .draw-ledger,.draw-share-modal[data-tone=dark],:host([data-theme=dark]) .draw-art-dialog{--paper:#1a1510;--wash:#221b14;--base:#2a2218;--line:#493a28;--gold:#9c793b;--ink:#f3e8d4;--muted:#b8a68e;--seal:#bf4130;--accent:#dfb665;--accentInk:#1b1308;--early:#5694a4;--mid:#d9a44a;--late:#cb5947}
.draw-ledger{display:grid;gap:12px;min-width:0;padding:12px;background:var(--paper);border:1px solid var(--gold);border-radius:9px;box-shadow:inset 0 0 0 3px var(--base),inset 0 0 0 4px var(--line)}
.draw-ledger button,.draw-share-modal button,.draw-art-dialog button{border:1px solid var(--line)!important;background:var(--wash)!important;color:var(--ink)!important;border-radius:6px;padding:6px 10px;font-size:12px;white-space:normal}
.draw-ledger button:hover,.draw-share-modal button:hover{border-color:var(--gold)!important}.draw-ledger button:focus-visible,.draw-share-modal button:focus-visible{outline:2px solid var(--accent);outline-offset:2px}.draw-ledger .draw-primary,.draw-share-modal .draw-primary{background:var(--seal)!important;border-color:var(--seal)!important;color:#fff9f0!important;font-weight:700}
.draw-ledger small,.draw-share-modal small{color:var(--muted)}.draw-ledger input,.draw-ledger select,.draw-share-modal input,.draw-share-modal select{accent-color:var(--seal);background:var(--paper);color:var(--ink);border-color:var(--line);min-width:0}
.draw-status,.draw-actions,.draw-title,.draw-badges,.draw-section-head,.draw-batch-head,.draw-pager{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.draw-status{border-bottom:1px solid var(--line);padding-bottom:10px}.draw-title{font:700 18px var(--serif)}.draw-brand,.draw-seal{display:grid;place-items:center;background:var(--seal);color:#fff9f0;border-radius:6px;border:2px double #fff9f0aa;font:700 16px var(--serif);width:32px;height:32px;flex:none}.draw-capture{display:flex;align-items:center;gap:6px;padding:3px 8px;border:1px solid var(--line);border-radius:20px;background:var(--wash);font-size:11px;color:var(--muted)}.dot{width:7px;height:7px;border-radius:50%;background:var(--early)}.dot.waiting{background:var(--mid)}.dot.unsupported{background:var(--late)}.draw-actions{margin-left:auto}.draw-actions .draw-clear{color:var(--seal)!important}.draw-status .extra{color:var(--muted);font-size:11px}
.draw-categories{display:flex;flex-wrap:wrap;gap:3px;border-bottom:1px solid var(--line);padding-bottom:5px}.draw-ledger .draw-categories button{background:transparent!important;border-color:transparent!important;color:var(--muted)!important;border-radius:0;padding:5px 8px}.draw-ledger .draw-categories [aria-selected=true]{border-bottom:2px solid var(--accent)!important;color:var(--accent)!important;font-weight:700}.draw-category-select{display:none;width:100%}.draw-body{display:grid;grid-template-columns:minmax(170px,24%) minmax(0,1fr);gap:12px;align-items:start}.draw-pools,.draw-main{min-width:0;display:flex;flex-direction:column;gap:9px}.draw-main{container-type:inline-size}.draw-pools{max-height:65vh;overflow:auto;padding:2px}.draw-group-title{font-size:11px;color:var(--muted);border-bottom:1px dashed var(--line);padding:5px 1px}.draw-ledger .draw-pool{display:flex;align-items:center;gap:8px;text-align:left;padding:8px;width:100%;min-width:0}.draw-ledger .draw-pool[aria-pressed=true]{background:var(--paper)!important;border-color:var(--gold)!important;box-shadow:inset 3px 0 var(--seal)}.draw-pool-info{min-width:0;flex:1}.draw-pool b{display:block;overflow-wrap:anywhere;font-size:13px}.draw-badges{gap:4px;margin-top:4px}.draw-pill{border:1px solid var(--line);border-radius:4px;background:var(--paper);padding:1px 5px;font-size:10px;color:var(--muted)}.draw-pill.gold{color:var(--mid);border-color:var(--gold)}.draw-rail-tip{padding:8px;border:1px dashed var(--line);background:var(--wash);border-radius:6px;font-size:11px;color:var(--muted)}
.draw-card{position:relative;background:var(--wash);border:1px solid var(--line);border-radius:8px;padding:12px;min-width:0}.draw-card h3{font:700 15px/1.4 var(--serif);margin:0 0 8px;color:var(--ink)}.draw-card:not(.draw-hero)>h3:before,.draw-section-head h3:before{content:"";display:inline-block;width:4px;height:14px;background:var(--seal);border-radius:3px;margin-right:7px;vertical-align:middle}.draw-hero{display:grid;grid-template-columns:minmax(0,1.2fr) minmax(185px,.9fr);gap:12px;align-items:center;background:var(--paper);border-color:var(--gold);box-shadow:inset 0 0 0 3px var(--base),inset 0 0 0 4px var(--line);overflow:hidden}.draw-hero-left,.draw-luck{position:relative;min-width:0}.draw-splash{position:absolute;inset:0;pointer-events:none;overflow:hidden}.draw-splash img{position:absolute;right:0;top:0;width:70%;height:100%;object-fit:cover;object-position:center 20%;opacity:.18;mask-image:linear-gradient(90deg,transparent,#000 45%,#000 80%,transparent)}.draw-hero-head{display:flex;align-items:center;gap:9px;margin-bottom:8px}.draw-hero-head h3{font-size:19px;margin:3px 0;overflow-wrap:anywhere}.draw-meta,.draw-note{font-size:11px;color:var(--muted);line-height:1.6}.draw-note{margin:7px 0 0}.draw-stats{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px}.draw-stats div{padding:7px;border:1px solid var(--line);background:var(--paper);border-radius:6px;overflow-wrap:anywhere;min-width:0}.draw-stats b{display:block;font:700 18px/1.3 var(--serif);color:var(--accent)}.draw-stats small{display:block;font-size:10px}.draw-luck{border:1px solid var(--gold);background:var(--paper);border-radius:8px;padding:10px;display:grid;gap:8px}.draw-luck-head{display:flex;gap:8px;align-items:center}.draw-luck-head div{min-width:0}.draw-seal{width:42px;height:42px;font-size:16px}.draw-luck-title{font:700 17px var(--serif);overflow-wrap:anywhere}.draw-tier{margin-left:auto}.draw-rail{display:grid;grid-template-columns:repeat(6,1fr);gap:4px}.draw-rail span{border:1px solid var(--line);border-radius:4px;text-align:center;font-weight:bold;color:var(--muted)}.draw-rail .active{color:#fff9f0;background:var(--seal);border-color:var(--seal)}
.draw-thumb{position:relative;display:inline-grid;place-items:center;width:var(--size,40px);height:var(--size,40px);border:1px solid var(--gold);border-radius:6px;background:var(--base);color:var(--accent)!important;font:700 18px var(--serif);flex:none;overflow:hidden;vertical-align:middle}.draw-thumb:before{content:attr(data-letter)}.draw-thumb img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}.draw-thumb[data-art-preview]{cursor:pointer}.draw-thumb:focus-visible{outline:2px solid var(--accent)}.draw-qty,.draw-type{position:absolute;bottom:1px;right:1px;background:#211b14e8;color:#fff9f0;font:700 9px/1.3 sans-serif;padding:1px 3px;border-radius:3px;max-width:100%}.draw-type{bottom:auto;right:auto;top:1px;left:1px;background:var(--seal);font-size:9px}.draw-list{list-style:none;margin:0;padding:0;display:grid;gap:7px}.draw-hit{display:grid;grid-template-columns:auto minmax(0,1fr) minmax(100px,.8fr);align-items:center;gap:9px;padding:8px;border:1px solid var(--line);background:var(--paper);border-radius:6px}.draw-hit b,.draw-hit small{display:block;overflow-wrap:anywhere}.draw-hit small{font-size:11px}.draw-progress{height:10px;background:var(--base);border:1px solid var(--line);border-radius:5px;overflow:hidden}.draw-progress i{display:block;height:100%;background:var(--early);border-radius:4px}.draw-progress i.mid{background:var(--mid)}.draw-progress i.late{background:var(--late)}.draw-depth-note{margin-top:4px;text-align:right;color:var(--muted);font-size:10px}.draw-section-head{justify-content:space-between;margin-bottom:6px}.draw-section-head h3{margin:0}.draw-filter{display:flex;gap:3px}.draw-filter [aria-pressed=true]{color:var(--accent)!important;border-color:var(--gold)!important}
.draw-batch{background:var(--paper);border:1px solid var(--line);border-radius:7px;margin:7px 0;padding:9px}.draw-batch-head{justify-content:space-between;font-size:12px;color:var(--muted)}.draw-batch-head b{color:var(--ink)}.draw-items{display:flex;gap:6px;flex-wrap:wrap;margin-top:7px}.draw-items>span{display:inline-flex;align-items:center;gap:6px;padding:5px;border:1px solid var(--line);border-radius:6px;background:var(--wash);min-width:0;max-width:100%;font-size:12px;overflow-wrap:anywhere}.draw-items>span.key{border-color:var(--seal);color:var(--accent);font-weight:700}.draw-convert{display:flex;align-items:center;gap:4px;font-size:10px;color:var(--muted)}.draw-key .draw-thumb,.draw-convert .draw-thumb{font-size:12px}.draw-keys{display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:6px;max-height:240px;overflow:auto;margin-top:6px}.draw-key{display:flex;align-items:center;gap:4px;padding:5px;background:var(--paper);border-radius:5px;border:1px solid var(--line);font-size:11px;min-width:0}.draw-key label{display:flex;flex:1;flex-wrap:wrap;gap:5px;min-width:0}.draw-key .draw-min{flex-basis:100%;font-size:10px}.draw-key button{padding:2px 5px}.draw-prob{display:grid;gap:3px;font-size:12px}.draw-prob-head,.draw-prob-row{display:grid;grid-template-columns:minmax(85px,1.5fr) repeat(3,minmax(46px,.7fr));align-items:center;gap:5px;padding:4px;border-bottom:1px solid var(--line)}.draw-prob-row span:not(:first-child){text-align:right}.draw-prob-row span:first-child{display:flex;align-items:center;gap:4px}.draw-pager{justify-content:flex-end;font-size:12px;color:var(--muted)}.draw-empty,.draw-loading{padding:14px;color:var(--muted);overflow-wrap:anywhere}.draw-error{color:var(--late);margin:0}.draw-art-dialog{max-width:min(90vw,740px);max-height:90vh;background:var(--paper);border:1px solid var(--gold);border-radius:8px;padding:10px}.draw-art-dialog::backdrop{background:#100c08cc}.draw-art-dialog img{display:block;max-height:72vh;max-width:100%;object-fit:contain;margin:auto}.draw-art-dialog .draw-thumb{display:grid;width:100%;height:auto;min-height:80px;font-size:40px}
@container(max-width:560px){.draw-hero{grid-template-columns:1fr}.draw-hit{grid-template-columns:auto minmax(0,1fr)}.draw-hit-depth{grid-column:1/-1}}@media(max-width:760px){.draw-body{grid-template-columns:1fr}.draw-categories{display:none}.draw-category-select{display:block}.draw-actions{margin-left:0}.draw-pools{max-height:210px}.draw-ledger{padding:8px}.draw-stats b{font-size:16px}.draw-prob-head,.draw-prob-row{font-size:10px}.draw-hero{grid-template-columns:1fr}}${RANK_CSS}`;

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

export function createDrawLedgerView({ document, ledger, download, rankLedger }) {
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
    keyOnly = false,
    artwork = {},
    highlights = {},
    highlightsRevision = null,
    highlightsCategory = "",
    art = createDrawArt(document),
    artToken = 0,
    settingsOpen = false,
    clearStep = 0,
    dirty = true,
    shown = false,
    rankOpen = false,
    rankView,
    unsubscribeRank = null;

  function restoreScroll(fn) {
    const scroll = container?.scrollTop;
    fn();
    if (container && scroll != null) container.scrollTop = scroll;
  }

  async function openShare(initialMode) {
    if (!share) return;
    if (rankOpen && dirty) {
      const my = ++token;
      const epoch = rankLedger.getState().accountEpoch;
      try {
        const latest = await ledger.listPools();
        if (!shown || my !== token || epoch !== rankLedger.getState().accountEpoch) return;
        pools = latest;
      } catch {
        if (shown && my === token) {
          const message = root.querySelector(".draw-error");
          message.textContent = "抽卡记录读取失败，请重试。";
          message.hidden = false;
        }
        return;
      }
    }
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
    const entries = rankLedger ? [{ key: "rank", label: "帅点记录" }, ...DRAW_CATEGORIES] : DRAW_CATEGORIES;
    root.innerHTML = `<div class="draw-status"><div class="draw-title"><span class="draw-brand">观</span>观星问计 · 抽卡手卷</div><span class="draw-capture"><span class="dot"></span><span class="capture"></span></span><span class="extra"></span><span class="draw-actions"><button type="button" class="draw-primary" data-draw="summary">本期活动总结</button><button type="button" data-draw="export">导出记录</button><button type="button" data-draw="clear" class="draw-clear">清空记录</button></span></div><p class="draw-error" hidden></p><div class="draw-categories" role="tablist" aria-label="活动大类">${entries.map((entry) => `<button type="button" role="tab" data-draw-category="${entry.key}" aria-selected="false">${entry.label}</button>`).join("")}</div><select class="draw-category-select" aria-label="活动大类">${entries.map((entry) => `<option value="${entry.key}">${entry.label}</option>`).join("")}</select><div class="draw-body"><aside class="draw-pools" aria-label="抽卡池"></aside><div class="draw-main"></div></div><section class="draw-rank" hidden><div class="draw-rank-body" data-rank-body></div></section>`;
    rankView = rankLedger && createRankView({root, document, rankLedger, download, formatDrawTime});
    share = createDrawShare({
      document,
      container: root,
      ledger,
      pools,
      art,
      getArtwork: () => artwork,
      rankLedger,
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
    rankView?.hide();
    root?.remove();
    if (container) container.replaceChildren();
    clearStep = 0;
    settingsOpen = false;
    rankOpen = false;
    shell();
    dirty = true;
  }

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function thumb(id, name, size, quantity, type, zoom = false) {
    const node = element("span", "draw-thumb");
    node.style.setProperty("--size", size + "px");
    node.setAttribute("aria-label", name || "奖品");
    node.dataset.artId = String(id ?? "");
    // The CSS fallback letter is presentation only, so it does not alter names.
    node.dataset.letter = badgeLetter(name);
    art.mount(node, artwork[id]?.icon);
    if (quantity != null) node.append(element("span", "draw-qty", "×" + quantity));
    if (type) node.append(element("span", "draw-type", type));
    if (zoom && artwork[id]?.preview) {
      node.dataset.artPreview = "true";
      node.tabIndex = 0;
      node.setAttribute("role", "button");
      node.title = "查看完整立绘";
      node.onclick = () => previewArt(id, name);
      node.onkeydown = event => {
        if (["Enter", " "].includes(event.key)) { event.preventDefault(); node.click(); }
      };
    }
    return node;
  }

  function previewArt(id, name) {
    root.querySelector(".draw-art-dialog")?.remove();
    const dialog = element("dialog", "draw-art-dialog");
    const image = element("div");
    image.append(thumb(null, name, 70));
    const close = element("button", null, "关闭");
    close.onclick = () => dialog.close();
    dialog.append(element("h3", null, name), image, close);
    dialog.addEventListener("keydown", event => event.stopPropagation());
    dialog.addEventListener("close", () => dialog.remove(), { once: true });
    root.append(dialog);
    dialog.showModal();
    void art.load(artwork[id]?.preview).then(img => {
      if (!img || !dialog.isConnected) return;
      const copy = element("img");
      copy.alt = name;
      copy.src = img.src;
      image.replaceChildren(copy);
    });
  }

  function activePoolArt(pool) {
    return poolArtId(pool, artwork, highlights[pool.key]?.prizes || pool.keyRules?.prizes);
  }

  function refreshArtwork() {
    const my = ++artToken;
    if (pools.length && ledger.getArtwork) void Promise.resolve(ledger.getArtwork()).then(value => {
      if (my !== artToken || !shown || !root?.isConnected) return;
      if (!value || artwork === value) return;
      artwork = value;
      render();
    }).catch(() => {});
  }

  function refreshHighlights() {
    if (highlightsRevision === state.revision && highlightsCategory === category) return;
    const my = token;
    const group = category, revision = state.revision;
    const keys = categoryPools().map(pool => pool.key);
    if (keys.length && ledger.poolHighlights) void ledger.poolHighlights(keys).then(value => {
      if (my !== token || !shown || !root?.isConnected) return;
      highlights = { ...highlights, ...value };
      highlightsRevision = revision;
      highlightsCategory = group;
      renderPools();
    }).catch(() => {});
  }

  function renderStatus() {
    for (const node of root.querySelectorAll('.draw-capture:not([data-rank-badge]),.extra,[data-draw="clear"],[data-draw="export"]'))
      node.hidden = rankOpen;
    root.querySelector(".draw-title").lastChild.textContent = rankOpen ? "观星问计 · 帅点记录" : "观星问计 · 抽卡手卷";
    root.querySelector('[data-draw=summary]').textContent = rankOpen ? "分享本期战报" : "本期活动总结";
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
    errorNode.hidden = rankOpen || !error;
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
            : `「${categoryLabel(category)}」还没有记录。正常抽奖发奖后会自动记下来；记录只存在你这台电脑里，不会替你抽。`,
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
        const info = element("span", "draw-pool-info");
        info.append(element("b", null, pool.name));
        const badges = element("span", "draw-badges");
        badges.append(element("span", "draw-pill", poolCountText(pool)));
        if (isRecruitPool(pool)) badges.append(element("span", "draw-pill",
          depthReference(pool) ? depthReference(pool) + " 抽保底" : "保底待核实"));
        const count = highlights[pool.key]?.count;
        badges.append(element("span", "draw-pill gold", count == null
          ? `${pool.batchCount} 批` : `出货 ${count} 次`));
        info.append(badges);
        button.append(thumb(activePoolArt(pool), pool.name, 46), info);
        button.addEventListener("click", () => selectPool(pool.key));
        list.append(button);
      }
    }
    list.append(element("div", "draw-rail-tip", "记录仅保存在本机。按活动分类及时间查阅，点击主推头像可查看可用立绘。"));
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
      const name = element("span", null, item.name); name.prepend(thumb(item.id, item.name, 24)); row.append(name);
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
      ].join("|");
      const row = rows.get(key);
      if (row) {
        row.quantity += Number(item.quantity) || 0;
        row.replacedQuantity =
          (Number(row.replacedQuantity) || 0) +
          (Number(item.replacedQuantity) || 0);
        row.key = Boolean(row.key || item.key);
        row.replacedKey = Boolean(row.replacedKey || item.replacedKey);
      } else
        rows.set(key, {
          ...item,
          quantity: Number(item.quantity) || 0,
          replacedQuantity: Number(item.replacedQuantity) || 0,
        });
    }
    return [...rows.values()];
  }

  function renderDetail() {
    const main = root.querySelector(".draw-main");
    main.replaceChildren();
    if (!selected) {
      main.append(
        element(
          "div",
          "draw-empty",
          `「${categoryLabel(category)}」还没有记录。正常抽奖发奖后会自动记下来；记录只存在你这台电脑里，不会替你抽。`,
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
    const card = element("div", "draw-card draw-hero");
    const hero = element("div", "draw-hero-left");
    const header = element("div", "draw-hero-head");
    const title = element("div");
    const artId = poolArtId(pool, artwork, [...(pool.keyRules?.prizes || []), ...detail.keyHits.map(hit => hit.id)]);
    const splashId = artwork[artId]?.preview ? artId : (pool.keyRules?.prizes || []).find(id => artwork[id]?.preview);
    const splash = element("div", "draw-splash");
    art.mount(splash, artwork[splashId]?.preview);
    card.append(splash);
    title.append(
      element(
        "div",
        "draw-meta",
        `${familyName(pool.family)} · ${detailPeriod(pool)}`,
      ),
    );
    title.append(element("h3", null, pool.name));
    const portrait = thumb(artId, pool.name, 54, null, null, true);
    if (splashId && splashId !== artId) {
      portrait.dataset.artPreview = "true";
      portrait.tabIndex = 0;
      portrait.setAttribute("role", "button");
      portrait.title = "查看完整立绘";
      portrait.onclick = () => previewArt(splashId, pool.name);
      portrait.onkeydown = event => {
        if (["Enter", " "].includes(event.key)) { event.preventDefault(); portrait.click(); }
      };
    }
    header.append(portrait, title);
    hero.append(header);
    card.append(hero);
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
    if (statPairs.length < 3) statPairs.push([
      new Set(detail.keyHits.map(hit => hit.batchId)).size, "关键出货批次",
    ]);
    for (const [value, label] of statPairs) {
      const item = element("div");
      item.append(element("b", null, String(value)));
      item.append(element("small", null, label));
      stats.append(item);
    }
    hero.append(stats);
    hero.append(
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
    const luck = element("div", "draw-luck");
    const rating = rateSinglePool(detail);
    if (recruit) hero.append(element("small", "draw-meta",
      depthReference(pool) ? `本池保底参考：${depthReference(pool)} 抽` : "本池保底档位未知"));
    if (rating.eligible) {
      const top = element("div", "draw-luck-head");
      const info = element("div");
      info.append(element("small", null, "气运评级"),
        element("div", "draw-luck-title", rating.title));
      top.append(element("span", "draw-seal", rating.seal), info,
        element("span", "draw-pill draw-tier", rating.meterIndex == null ? "待定级" : rating.tier + " 阶"));
      const rail = element("div", "draw-rail");
      [..."SABCDE"].forEach((tier, i) => rail.append(element("span", rating.meterIndex === i ? "active" : "", tier)));
      luck.append(top, rail);
      const shareButton = element("button", "draw-share-button draw-primary", "分享抽卡记录");
      shareButton.type = "button";
      shareButton.dataset.draw = "share";
      shareButton.addEventListener("click", () => openShare("single"));
      luck.append(shareButton);
    } else if (!generalRecruit && !resource && !pool.month && pool.periodStart != null && pool.periodEnd != null) {
      luck.append(element("b", null, "本期抽卡总结"), element("small", null, rating.reason));
      const button = element("button", null, "查看本期活动总结");
      button.onclick = () => openShare("period");
      luck.append(button);
    }
    if (luck.childElementCount) card.append(luck);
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
        const reference = pool.keyRules?.prizes?.includes(hit.id) && depthReference(pool);
        const depth = drawDepth(hit.lastDraw, reference || pool.totalDraws);
        const bar = element("div", "draw-hit-depth");
        const track = element("div", "draw-progress");
        const fill = element("i", depthTone(depth));
        fill.style.width = depth * 100 + "%";
        track.append(fill);
        bar.append(track, element("div", "draw-depth-note",
          (reference ? `保底参考 ${hit.lastDraw}/${reference} 抽` : "记录进度 " + Math.round(depth * 100) + "%")));
        row.append(thumb(hit.id, hit.name, 54, hit.quantity,
          hit.compensationQuantity > 0 ? "返还" : artType(artwork[hit.id]), true), left, bar);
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
      label.append(checkbox, thumb(item.id, item.name, 24), element("span", null, item.name));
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
    const historyHead = element("div", "draw-section-head");
    historyHead.append(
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
    if (!generalRecruit && !resource) {
      const filter = element("div", "draw-filter");
      for (const [value, label] of [[false, "全部流水"], [true, "仅看关键出货"]]) {
        const button = element("button", null, label);
        button.setAttribute("aria-pressed", String(keyOnly === value));
        button.onclick = () => { keyOnly = value; historyPage = 0; render(); };
        filter.append(button);
      }
      historyHead.append(filter);
    }
    history.append(historyHead);
    const batches = keyOnly && !generalRecruit && !resource
      ? detail.batches.filter(batch => batch.items.some(item => item.key || item.replacedKey))
      : detail.batches;
    const pageSize = 10;
    const pages = Math.max(1, Math.ceil(batches.length / pageSize));
    historyPage = Math.min(Math.max(0, historyPage), pages - 1);
    const visible = batches.slice(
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
          element("span", tokens > 0 ? "key" : null, `转换将符 × ${tokens}`),
        );
        items.firstChild.prepend(thumb(790004, "将符", 40));
        for (const item of batch.items || []) {
          if (item.id !== 790004 || !item.replacedId || item.replacedId === item.id) continue;
          const convert = element("span", "draw-convert");
          convert.append(thumb(item.replacedId, item.replacedName, 18),
            element("span", null, `由 ${item.replacedName} 转换`));
          items.firstChild.append(convert);
        }
        if (!tokens) items.append(element("span", "muted", "没转出将符"));
      } else for (const item of jade ? mergedBoxItems(batch.items) : batch.items) {
          const text = `${item.name} × ${item.quantity}`;
          const tile = element("span", item.key ? "key" : "");
          const label = element("span", null, text);
          tile.append(thumb(item.id, item.name, 40, item.quantity, null, true), label);
          if (item.replacedId)
            {
              const convert = element("span", "draw-convert" + (item.replacedKey ? " key" : ""));
              convert.append(thumb(item.replacedId, item.replacedName, 18), element("span", null,
                `由原奖品 ${item.replacedName} × ${item.replacedQuantity} 转换`));
              label.append(convert);
            }
          items.append(tile);
        }
      box.append(items);
      history.append(box);
    }
    if (!batches.length)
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
        `${historyPage + 1} / ${pages} 页 · ${batches.length} 次`,
      ),
      next,
    );
    history.append(pager);
    main.append(history);
  }

  function renderRank() {
    root.querySelector(".draw-rank").hidden = !rankOpen;
    if (rankOpen && shown) rankView?.show();
    else rankView?.hide();
  }

  function render() {
    if (!root || !shown) return;
    rankOpen = category === "rank";
    root.querySelector(".draw-body").hidden = rankOpen;
    restoreScroll(() => {
      renderStatus();
      renderCategories();
      if (!rankOpen) {
        renderPools();
        renderDetail();
      }
      renderRank();
    });
  }

  function selectCategory(key) {
    if (!(key === "rank" && rankLedger) && !DRAW_CATEGORIES.some((entry) => entry.key === key)) return;
    if (rankOpen && key !== "rank") {
      rankOpen = false;
      rankView?.hide();
    }
    if (key === category && (selected || rankOpen)) return;
    if (key === "rank") dirty ||= loading;
    category = key;
    token++;
    loading = false;
    clearStep = 0;
    settingsOpen = false;
    historyPage = 0;
    keyOnly = false;
    detail = null;
    error = "";
    if (key === "rank") {
      selected = null;
      render();
      void Promise.resolve(rankLedger.refresh?.()).catch(() => {});
      return;
    }
    const visible = categoryPools();
    if (dirty || (!visible.length && !pools.length)) {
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
      if (detail) highlights[key] = { count: new Set(detail.keyHits.map(hit => hit.batchId)).size,
        prizes: [...new Set([...(detail.pool.keyRules?.prizes || []), ...detail.keyHits.map(hit => hit.id)])] };
      loading = false;
      if (!value) error = "没有找到这个池子的记录。";
      render();
      refreshHighlights();
      refreshArtwork();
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
    keyOnly = false;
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
    if (!shown || !root?.isConnected) dirty ||= changed;
    else if (changed && !rankOpen) void loadPools({ preserveDetail: true });
    else if (changed) dirty = true;
    else renderStatus();
  });
  if (rankLedger) {
    unsubscribeRank = rankLedger.subscribe?.((state) => rankView?.update(state));
  }

  return {
    show(target) {
      container = target;
      const reopened = !shown;
      shown = true;
      ensureShell();
      render();
      if (dirty && !rankOpen) void loadPools();
      else if (reopened && !rankOpen) {
        refreshArtwork();
        refreshHighlights();
      }
      if (rankLedger && rankOpen && reopened) {
        void Promise.resolve(rankLedger.refresh?.()).catch(() => {});
      }
    },
    refresh() {
      if (shown && root?.isConnected && !rankOpen) void loadPools();
      else dirty = true;
    },
    hide() {
      if (!shown) return;
      shown = false;
      dirty ||= loading;
      loading = false;
      token++;
      artToken++;
      rankView?.hide();
      share?.close();
      root?.querySelector(".draw-art-dialog")?.close();
      art.suspend();
    },
    destroy() {
      token++;
      artToken++;
      rankView?.hide();
      art.destroy();
      unsubscribe?.();
      unsubscribeRank?.();
      unsubscribeRank = null;
      share?.destroy();
      share = null;
      root?.remove();
      root = null;
      container = null;
    },
  };
}
