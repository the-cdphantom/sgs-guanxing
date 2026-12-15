import {
  buildPeriodDrawSummary,
  canShareSinglePool,
  DEFAULT_SHARE_THEME,
  listActivityPeriods,
  normalizeShareName,
  rateSinglePool,
  selectPoolsForPeriod,
  SHARE_THEMES,
  TITLE_PACKS,
} from "../draw-ledger/luck-rating.mjs";

const SHARE_CSS = `.draw-share-overlay{position:fixed;inset:0;z-index:2147483646;display:grid;place-items:center;background:#100c08cc;padding:16px}.draw-share-overlay[hidden]{display:none}.draw-share-modal{width:min(920px,100%);max-height:calc(100vh - 32px);overflow:auto;border:1px solid #8f7448;border-radius:16px;background:#201a13;color:#f1e3c8;box-shadow:0 24px 80px #000b;font:13px/1.6 "Microsoft YaHei",sans-serif}.draw-share-head{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:14px 18px;border-bottom:1px solid #50432e}.draw-share-head h3{margin:0;font-size:18px;color:#e4c47c}.draw-share-close{border:1px solid #7e6842;border-radius:7px;background:transparent;color:#e4c47c;padding:4px 9px;cursor:pointer}.draw-share-body{display:grid;grid-template-columns:minmax(250px,320px) minmax(0,1fr);gap:14px;padding:14px 18px 18px}.draw-share-controls{display:flex;flex-direction:column;gap:10px;min-width:0}.draw-share-field{display:flex;flex-direction:column;gap:3px;font-size:12px;color:#cbb990}.draw-share-field input,.draw-share-field select{width:100%;box-sizing:border-box;border:1px solid #625136;border-radius:7px;background:#17120d;color:#f1e3c8;padding:6px 8px;font:inherit}.draw-share-options{display:flex;flex-direction:column;gap:5px;font-size:12px}.draw-share-options label{display:flex;align-items:center;gap:6px}.draw-share-actions{display:flex;gap:7px;flex-wrap:wrap}.draw-share-actions button{border:1px solid #8f7448;border-radius:7px;background:#3a2d1d;color:#e4c47c;padding:5px 9px;cursor:pointer;font-size:12px}.draw-share-actions button:disabled{opacity:.45;cursor:default}.draw-share-status{min-height:18px;margin:0;font-size:12px;color:#cbb990}.draw-share-status.error{color:#ffb19f}.draw-share-preview{min-width:0;display:flex;flex-direction:column;gap:8px}.draw-share-preview canvas{width:100%;height:auto;border:1px solid #6c5838;border-radius:10px;background:#f7f1e3}.draw-share-note{font-size:11px;color:#b7a589;margin:0}.draw-share-mode{display:flex;gap:6px;flex-wrap:wrap}.draw-share-mode button{flex:1;border:1px solid #625136;border-radius:7px;background:transparent;color:#cbb990;padding:5px;cursor:pointer;font-size:12px}.draw-share-mode button[aria-pressed="true"]{border-color:#d4af6a;color:#e4c47c;background:#3a2d1d}@media(max-width:700px){.draw-share-body{grid-template-columns:1fr}.draw-share-modal{max-height:calc(100vh - 16px)}.draw-share-overlay{padding:8px}.draw-share-head{padding:10px 12px}.draw-share-body{padding:10px 12px 14px}}`;

const LIGHT = {
  bg: "#f7f1e3", card: "#fffaf0", ink: "#3b2d1f", muted: "#756552",
  line: "#cdbb98", accent: "#8a6332", gold: "#b08a4a", seal: "#8b3a2e",
};
const DARK = {
  bg: "#1b1510", card: "#2a2117", ink: "#f1e3c8", muted: "#b7a589",
  line: "#625136", accent: "#e4c47c", gold: "#d4af6a", seal: "#c97962",
};
const palette = (theme) => (theme === "dark" ? DARK : LIGHT);
const FONT = '"Microsoft YaHei", "PingFang SC", sans-serif';

function rounded(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}
function fitFont(ctx, text, maxWidth, size, min = 16) {
  let font = size;
  while (font > min) {
    ctx.font = `600 ${font}px ${FONT}`;
    if (ctx.measureText(text).width <= maxWidth) break;
    font -= 1;
  }
  return font;
}
function wrapped(ctx, text, maxWidth, maxLines = 2) {
  const chars = [...String(text || "")];
  const lines = [];
  let line = "";
  for (const char of chars) {
    const next = line + char;
    if (line && ctx.measureText(next).width > maxWidth) {
      lines.push(line);
      line = char;
      if (lines.length === maxLines - 1) break;
    } else line = next;
  }
  if (line && lines.length < maxLines) lines.push(line);
  return lines;
}
function drawText(ctx, text, x, y, color, size, weight = 400) {
  ctx.fillStyle = color;
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.fillText(String(text ?? ""), x, y);
}
function drawFitted(ctx, text, x, y, maxWidth, color, size, weight = 600) {
  const font = fitFont(ctx, text, maxWidth, size, 15);
  ctx.fillStyle = color;
  ctx.font = `${weight} ${font}px ${FONT}`;
  ctx.fillText(String(text || ""), x, y);
}

function wrapDraw(ctx, text, x, y, maxWidth, color, size, lineHeight, maxLines = 3) {
  ctx.fillStyle = color;
  ctx.font = `400 ${size}px ${FONT}`;
  const lines = wrapped(ctx, text, maxWidth, maxLines);
  lines.forEach((line, index) => ctx.fillText(line, x, y + index * lineHeight));
  return y + Math.max(1, lines.length) * lineHeight;
}

function singleHeight(data) {
  const shown = data.hideDetails
    ? Math.min(2, (data.hits || []).length)
    : Math.min(8, (data.hits || []).length);
  return 700 + Math.max(0, shown - 3) * 22 + (data.probability?.tenPullNote ? 20 : 0);
}

function paintSingle(ctx, data, width) {
  const color = palette(data.theme);
  const pad = 40;
  const titleSize = fitFont(ctx, data.title || "", width - pad * 2 - 112, 42, 20);
  const height = singleHeight(data);
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = color.bg;
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = color.card;
  rounded(ctx, 20, 20, width - 40, height - 40, 16);
  ctx.fill();
  ctx.strokeStyle = color.line;
  ctx.stroke();
  drawText(ctx, "观星问计 · 抽卡战绩", pad, 58, color.accent, 14, 600);
  if (data.playerHeading) {
    drawFitted(ctx, data.playerHeading, pad, 84, width - pad * 2, color.ink, 18, 600);
  }
  drawText(ctx, data.poolName, pad, data.playerHeading ? 114 : 96, color.ink, 25, 700);
  drawText(ctx, data.periodLabel, pad, data.playerHeading ? 136 : 118, color.muted, 12);
  const bannerY = data.playerHeading ? 156 : 138;
  ctx.fillStyle = color.bg;
  rounded(ctx, pad, bannerY, width - pad * 2, 92, 12);
  ctx.fill();
  ctx.strokeStyle = color.gold;
  ctx.stroke();
  drawFitted(ctx, data.title, pad + 18, bannerY + 44, width - pad * 2 - 116, color.accent, titleSize, 700);
  ctx.fillStyle = color.seal;
  rounded(ctx, width - pad - 92, bannerY + 18, 72, 56, 8);
  ctx.fill();
  ctx.textAlign = "center";
  drawText(ctx, data.seal, width - pad - 56, bannerY + 54, "#fff8e8", 22, 700);
  ctx.textAlign = "left";
  const quoteY = wrapDraw(ctx, data.quote || "", pad + 18, bannerY + 74, width - pad * 2 - 130, color.muted, 12, 17, 2);
  let y = Math.max(bannerY + 118, quoteY + 12);
  drawText(ctx, `共记录 ${data.totalDraws} ${data.unit}`, pad, y, color.ink, 18, 700);
  if ((data.badges || []).length) {
    const badgeText = data.badges.map((badge) => badge.text).join(" · ");
    y += 22;
    y = wrapDraw(ctx, badgeText, pad, y, width - pad * 2, color.accent, 13, 17, 2);
  }
  y += 20;
  const stats = data.stats || [];
  for (const item of stats.slice(0, 4)) {
    drawText(ctx, item.label || "", pad, y, color.muted, 12);
    drawText(ctx, item.value || "", pad + 120, y, color.ink, 14, 600);
    if (item.sub) drawText(ctx, item.sub, pad + 250, y, color.muted, 11);
    y += 24;
  }
  if (data.probability?.percentText && data.showBasis) {
    drawText(ctx, `官网概率参考：${data.probability.percentText}`, pad, y, color.muted, 12);
    y += 22;
  }
  const mainHits = (data.hits || []).slice(
    0,
    data.hideDetails ? 2 : 8,
  );
  const extraHits = (data.extraHits || []).slice(0, data.hideDetails ? 2 : 4);
  if (mainHits.length || extraHits.length) {
    drawText(ctx, "关键出货", pad, y, color.accent, 13, 700);
    y += 20;
    for (const hit of mainHits) {
      drawFitted(
        ctx,
        `${hit.name} × ${hit.quantity} · ${hit.rangeText}`,
        pad,
        y,
        width - pad * 2,
        color.ink,
        13,
        400,
      );
      y += 22;
    }
    for (const hit of extraHits) {
      drawFitted(
        ctx,
        `${hit.name} × ${hit.quantity} · ${hit.rangeText}`,
        pad,
        y,
        width - pad * 2,
        color.muted,
        12,
        400,
      );
      y += 20;
    }
    if (
      data.hideDetails &&
      ((data.hits || []).length > mainHits.length ||
        (data.extraHits || []).length > extraHits.length)
    ) {
      drawText(ctx, "只展示关键出货，取消勾选可看完整流水。", pad, y, color.muted, 10);
      y += 18;
    }
  }
  if (data.probability?.tenPullNote) {
    y = wrapDraw(
      ctx,
      data.probability.tenPullNote,
      pad,
      y,
      width - pad * 2,
      color.muted,
      10,
      14,
      2,
    );
  }
  if (data.showBasis && data.basis) {
    y = wrapDraw(ctx, data.basis, pad, y + 6, width - pad * 2, color.muted, 11, 16, 3);
  }
  const footerY = height - 42;
  drawText(ctx, data.brandFooter, pad, footerY, color.accent, 12, 600);
  if (data.options?.showDate) {
    ctx.textAlign = "right";
    drawText(
      ctx,
      "生成于 " + new Date().toLocaleDateString("zh-CN"),
      width - pad,
      footerY,
      color.muted,
      10,
    );
    ctx.textAlign = "left";
  }
}

function paintSummary(ctx, data, width) {
  const color = palette(data.theme);
  const pad = 40;
  const rated = data.ratedPools || [];
  const factual = data.factualPools || [];
  const height = 560 + Math.min(rated.length, 4) * 86 + Math.min(factual.length, 7) * 36;
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = color.bg;
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = color.card;
  rounded(ctx, 20, 20, width - 40, height - 40, 16);
  ctx.fill();
  ctx.strokeStyle = color.line;
  ctx.stroke();
  drawText(ctx, "观星问计 · 本期活动抽卡总结", pad, 58, color.accent, 14, 600);
  if (data.playerHeading) drawFitted(ctx, data.playerHeading, pad, 86, width - pad * 2, color.ink, 18, 600);
  drawText(ctx, data.periodLabel, pad, data.playerHeading ? 116 : 96, color.ink, 25, 700);
  let y = data.playerHeading ? 150 : 130;
  const totals = data.totals || {};
  drawText(ctx, `共 ${totals.poolCount || 0} 个池 · ${totals.totalActions || 0} 次操作 · 关键出货 ${totals.keyHitCount || 0} 次`, pad, y, color.muted, 13);
  y += 30;
  drawText(ctx, "一、官方概率欧非定级池", pad, y, color.accent, 15, 700);
  y += 24;
  if (!rated.length) {
    drawText(ctx, "本期没有可定级的纳贤 / 祈福 / 锦绣 / 宝玉盒子记录。", pad, y, color.muted, 12);
    y += 24;
  }
  for (const item of rated.slice(0, 4)) {
    ctx.fillStyle = color.bg;
    rounded(ctx, pad, y - 15, width - pad * 2, 72, 8);
    ctx.fill();
    drawFitted(ctx, `${item.poolName} · ${item.title}`, pad + 10, y + 8, width - pad * 2 - 120, color.accent, 16, 700);
    ctx.textAlign = "right";
    drawText(ctx, `${item.totalDraws} ${item.unit} · ${item.seal}`, width - pad - 10, y + 8, color.muted, 11);
    ctx.textAlign = "left";
    const hitText = (item.hits || []).slice(0, 2).map((hit) => `${hit.name} ${hit.rangeText}`).join(" · ") || "暂无主奖记录";
    drawFitted(ctx, hitText, pad + 10, y + 32, width - pad * 2 - 20, color.ink, 12);
    y += 86;
  }
  y += 6;
  drawText(ctx, "二、其他活动统计", pad, y, color.accent, 15, 700);
  y += 24;
  if (!factual.length) {
    drawText(ctx, "本期没有其他活动记录。", pad, y, color.muted, 12);
    y += 24;
  }
  for (const item of factual.slice(0, 7)) {
    drawFitted(ctx, `${item.poolName} · ${item.cardTag}：${item.summaryLine}`, pad, y, width - pad * 2, color.ink, 12);
    y += 36;
  }
  const footerY = height - 42;
  drawText(ctx, data.brandFooter, pad, footerY, color.accent, 12, 600);
  if (data.options?.showDate) {
    ctx.textAlign = "right";
    drawText(
      ctx,
      "生成于 " + new Date().toLocaleDateString("zh-CN"),
      width - pad,
      footerY,
      color.muted,
      10,
    );
    ctx.textAlign = "left";
  }
}

export function createDrawShare({ document, container, ledger, pools = [], onStatus }) {
  if (!document || !container || !ledger) return null;
  const win = document.defaultView;
  const overlay = document.createElement("div");
  overlay.className = "draw-share-overlay";
  overlay.hidden = true;
  const style = document.createElement("style");
  style.textContent = SHARE_CSS;
  const modal = document.createElement("section");
  modal.className = "draw-share-modal";
  modal.setAttribute("role", "dialog");
  modal.setAttribute("aria-label", "抽卡战绩分享");
  modal.innerHTML =
    '<div class="draw-share-head"><h3>抽卡战绩分享</h3><button type="button" class="draw-share-close" data-share-close>关闭</button></div><div class="draw-share-body"><div class="draw-share-controls"><div class="draw-share-mode"><button type="button" data-share-mode="single">当前池单张卡</button><button type="button" data-share-mode="period">本期活动总结</button></div><label class="draw-share-field">自定义署名（选填，最多 16 字）<input data-share-name maxlength="16" autocomplete="off" placeholder="留空则不显示"></label><label class="draw-share-field">本期周期<select data-share-period></select></label><div class="draw-share-field">称号风格<select data-share-pack></select></div><div class="draw-share-field">配色<select data-share-theme></select></div><div class="draw-share-options"><label><input type="checkbox" data-share-details> 只晒关键出货</label><label><input type="checkbox" data-share-basis> 显示概率说明</label><label><input type="checkbox" data-share-date> 显示生成日期</label></div><div class="draw-share-actions"><button type="button" data-share-save>保存 PNG 图片</button><button type="button" data-share-copy>一键复制图片</button><button type="button" data-share-text>复制文字总结</button><button type="button" data-share-txt>导出文本</button></div><p class="draw-share-status"></p></div><div class="draw-share-preview"><canvas width="760" height="620" aria-label="战绩图预览"></canvas></div></div>';
  overlay.append(style, modal);
  container.append(overlay);
  const $ = (selector) => modal.querySelector(selector);
  const canvas = $("canvas");
  const status = $(".draw-share-status");
  const modeButtons = [...modal.querySelectorAll("[data-share-mode]")];
  const nameInput = $("[data-share-name]");
  const periodSelect = $("[data-share-period]");
  const packSelect = $("[data-share-pack]");
  const themeSelect = $("[data-share-theme]");
  const detailsInput = $("[data-share-details]");
  const basisInput = $("[data-share-basis]");
  const dateInput = $("[data-share-date]");
  const saveButton = $("[data-share-save]");
  const copyButton = $("[data-share-copy]");
  const textButton = $("[data-share-text]");
  const txtButton = $("[data-share-txt]");
  let mode = "single";
  let current = null;
  let periods = [];
  let summary = null;
  let single = null;
  let rendered = null;
  let statusError = false;
  let renderToken = 0;
  let nameDirty = false;
  let nameTimer = null;
  setExportState(false, false);

  packSelect.replaceChildren(
    ...Object.values(TITLE_PACKS).map((pack) => {
      const option = document.createElement("option");
      option.value = pack.id;
      option.textContent = pack.label;
      return option;
    }),
  );
  themeSelect.replaceChildren(
    ...SHARE_THEMES.map((theme) => {
      const option = document.createElement("option");
      option.value = theme;
      option.textContent = theme === "light" ? "素雅宣纸（浅色）" : "观星暗金（深色）";
      return option;
    }),
  );
  detailsInput.checked = true;
  basisInput.checked = true;
  dateInput.checked = false;
  themeSelect.value = DEFAULT_SHARE_THEME;
  try {
    nameInput.value = win.localStorage.getItem("yjcm-share-name") || "";
  } catch {
    nameInput.value = "";
  }

  function setStatus(text, error = false) {
    status.textContent = text;
    status.classList.toggle("error", error);
    statusError = error;
    onStatus?.(text, error);
  }
  function options() {
    return {
      titlePack: packSelect.value,
      theme: themeSelect.value,
      customName: normalizeShareName(nameInput.value),
      hideDetails: detailsInput.checked,
      showBasis: basisInput.checked,
      showDate: dateInput.checked,
    };
  }
  function syncMode() {
    for (const button of modeButtons)
      button.setAttribute("aria-pressed", String(button.dataset.shareMode === mode));
    periodSelect.disabled = mode !== "period";
  }
  function setExportState(hasImage, hasText) {
    saveButton.disabled = !hasImage;
    copyButton.disabled = !hasImage;
    textButton.disabled = !hasText;
    txtButton.disabled = !hasText;
  }
  function clearRendered() {
    rendered = null;
    const ctx = canvas.getContext("2d");
    ctx?.clearRect(0, 0, canvas.width, canvas.height);
    setExportState(false, false);
  }
  function draw() {
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      clearRendered();
      setStatus("当前浏览器不能生成本地图片，请换 Chrome / Edge 再试。", true);
      return;
    }
    const width = 760;
    if (mode === "summary" || mode === "period") {
      if (!summary || summary.empty) {
        clearRendered();
        setStatus("这个周期还没有抽卡记录，换一个周期或先去抽卡。", true);
        return;
      }
      const logicalHeight = 560 + Math.min(summary.ratedPools.length, 4) * 86 + Math.min(summary.factualPools.length, 7) * 36;
      canvas.width = width * 2;
      canvas.height = logicalHeight * 2;
      ctx.setTransform(2, 0, 0, 2, 0, 0);
      paintSummary(ctx, summary, width);
      rendered = { kind: "summary", data: summary, height: logicalHeight };
    } else {
      if (!single || !single.eligible) {
        clearRendered();
        setStatus(single?.reason || "当前池没有可生成的战绩图。", true);
        return;
      }
      const logicalHeight = singleHeight(single);
      canvas.width = width * 2;
      canvas.height = logicalHeight * 2;
      ctx.setTransform(2, 0, 0, 2, 0, 0);
      paintSingle(ctx, single, width);
      rendered = { kind: "single", data: single, height: logicalHeight };
    }
    canvas.style.height = "auto";
    setExportState(true, mode === "period" || mode === "summary");
    setStatus("预览已生成，可保存或复制。");
  }
  async function loadPeriod(key) {
    const keys = selectPoolsForPeriod(pools, key).map((pool) => pool.key);
    const details = (await Promise.all(keys.map((poolKey) => ledger.readPool(poolKey)))).filter(Boolean);
    return buildPeriodDrawSummary(details, {
      ...options(),
      periodLabel: periods.find((item) => item.key === key)?.label || "本期活动",
    });
  }
  async function refresh() {
    const myToken = ++renderToken;
    nameDirty = false;
    const opts = options();
    periodSelect.disabled = mode !== "period";
    setStatus("正在生成本地预览…");
    try {
      if (mode === "period") {
        const key = periodSelect.value;
        if (!key) {
          summary = null;
          clearRendered();
          setStatus("这个周期还没有可导出的记录。", true);
          return;
        }
        const next = await loadPeriod(key);
        if (myToken !== renderToken) return;
        summary = next;
        packSelect.disabled = false;
        draw();
      } else {
        const next = rateSinglePool(current, opts);
        if (myToken !== renderToken) return;
        single = next;
        if (single.eligible) {
          single = {
            ...single,
            hideDetails: opts.hideDetails,
            showBasis: opts.showBasis,
          };
        }
        packSelect.disabled = !single.eligible;
        if (!single.eligible) {
          clearRendered();
          setStatus(single.reason, true);
          return;
        }
        draw();
      }
    } catch (error) {
      if (myToken !== renderToken) return;
      clearRendered();
      setStatus(error?.message || "生成失败，请稍后再试。", true);
    }
  }
  async function open({ detail, selectedPool, poolList, initialMode }) {
    current = detail;
    pools = Array.isArray(poolList) ? poolList : pools;
    periods = listActivityPeriods(pools);
    periodSelect.replaceChildren(
      ...periods.map((item) => {
        const option = document.createElement("option");
        option.value = item.key;
        option.textContent = item.label;
        return option;
      }),
    );
    const check = canShareSinglePool(detail?.pool || selectedPool);
    mode =
      initialMode === "period" && periods.length
        ? "period"
        : check.eligible || !periods.length
          ? "single"
          : "period";
    if (!check.eligible && !periods.length) setStatus(check.reason, true);
    syncMode();
    overlay.hidden = false;
    await refresh();
  }
  function close() {
    overlay.hidden = true;
  }
  async function blobOf() {
    return new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
  }
  async function savePng() {
    if (nameDirty) await refresh();
    if (!rendered) {
      setStatus("还没有可保存的图片，请先选好卡面。", true);
      return;
    }
    const blob = await blobOf();
    if (!blob) {
      setStatus("图片生成失败，请稍后再试。", true);
      return;
    }
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `观星问计-${mode === "period" ? "本期总结" : single?.poolName || "抽卡战绩"}.png`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setStatus("图片已保存。");
  }
  async function copyImage() {
    if (nameDirty) await refresh();
    if (!rendered) {
      setStatus("还没有可复制的图片，请先选好卡面。", true);
      return;
    }
    const blob = await blobOf();
    if (!blob || !win.navigator.clipboard || typeof win.ClipboardItem !== "function") {
      setStatus("当前浏览器不能复制图片，请点“保存 PNG 图片”。", true);
      return;
    }
    try {
      await win.navigator.clipboard.write([new win.ClipboardItem({ "image/png": blob })]);
      setStatus("图片已复制。");
    } catch {
      setStatus("复制失败，请点“保存 PNG 图片”手动保存。", true);
    }
  }
  async function copyText() {
    if (nameDirty) await refresh();
    if (!rendered) {
      setStatus("还没有可复制的总结，请先生成一版。", true);
      return;
    }
    const text = mode === "period" ? summary?.textSummary : "";
    if (!text) {
      setStatus("单池卡没有文字总结，请切到“本期活动总结”。", true);
      return;
    }
    try {
      await win.navigator.clipboard.writeText(text);
      setStatus("文字总结已复制。");
    } catch {
      setStatus("复制失败，请用“导出文本”。", true);
    }
  }
  async function exportText() {
    if (nameDirty) await refresh();
    if (!rendered) {
      setStatus("还没有可导出的总结，请先生成一版。", true);
      return;
    }
    const text = mode === "period" ? summary?.textSummary : "";
    if (!text) {
      setStatus("单池卡没有文字总结，请切到“本期活动总结”。", true);
      return;
    }
    const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "观星问计-本期抽卡总结.txt";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setStatus("文字总结已导出。");
  }
  function rememberName() {
    try {
      win.localStorage.setItem("yjcm-share-name", normalizeShareName(nameInput.value));
    } catch {}
  }
  overlay.addEventListener("click", (event) => {
    if (event.target === overlay) close();
    if (event.target.closest("[data-share-close]")) close();
    if (event.target.closest("[data-share-save]")) void savePng();
    if (event.target.closest("[data-share-copy]")) void copyImage();
    if (event.target.closest("[data-share-text]")) void copyText();
    if (event.target.closest("[data-share-txt]")) void exportText();
    if (event.target.closest("[data-share-mode]")) {
      mode = event.target.closest("[data-share-mode]").dataset.shareMode;
      syncMode();
      void refresh();
    }
  });
  overlay.addEventListener("keydown", (event) => {
    event.stopPropagation();
    if (event.key === "Escape") {
      event.preventDefault();
      close();
    }
  });
  overlay.addEventListener("keyup", (event) => event.stopPropagation());
  nameInput.addEventListener("input", () => {
    nameDirty = true;
    win.clearTimeout(nameTimer);
    nameTimer = win.setTimeout(() => void refresh(), 120);
  });
  nameInput.addEventListener("change", () => {
    rememberName();
    nameDirty = true;
    void refresh();
  });
  for (const input of [packSelect, themeSelect, periodSelect, detailsInput, basisInput, dateInput])
    input.addEventListener("change", () => void refresh());
  return {
    open,
    close,
    destroy() {
      win.clearTimeout(nameTimer);
      overlay.remove();
    },
    get state() {
      return { mode, rendered, statusError, single, summary };
    },
  };
}
