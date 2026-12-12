// B+C 头像旁覆盖层：只读渲染，统一 pointer-events:none，悬停由页面坐标驱动。
import { escapeHTML as e } from "../html.mjs";

export const AVATAR_OVERLAY_ID = "yjcm-stargazer-2v2-avatars";

const CSS = `:host{display:block;pointer-events:none}
.layer{position:fixed;inset:0;overflow:hidden;pointer-events:none;font:11px/1.35 "Microsoft YaHei",sans-serif;color:#f4e7c7}
.label,.highlight,.detail{pointer-events:none;box-sizing:border-box}
.label{position:absolute;display:flex;flex-direction:row;align-items:center;justify-content:space-between;gap:4px;padding:1px 5px;border:1px solid #c8a45a;border-radius:4px;background:rgba(43,30,19,.93);color:#f4e7c7;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;box-shadow:0 2px 8px #0008}
.label b{font-weight:600;color:#f4e7c7;min-width:0;overflow:hidden;text-overflow:ellipsis}.label .rate{color:#e7c77d;font-size:10px;flex-shrink:0}.label small{font-size:10px;color:#c9b48a;overflow:hidden;text-overflow:ellipsis}
.label.wrapped{flex-direction:column;align-items:flex-start;justify-content:center;white-space:normal;height:auto}.label.wrapped b{white-space:normal;overflow:visible;text-overflow:clip;word-break:break-word;line-height:1.35}.label.wrapped .rate{margin-top:1px}
.label.stacked{flex-direction:column;align-items:flex-start;justify-content:center;gap:1px;height:auto;white-space:normal}.label.stacked b{width:100%;white-space:normal;overflow:visible;text-overflow:clip;word-break:break-word}.label.stacked small{width:100%}
.label.best{border-color:#f0cf7a;color:#ffe9ad;box-shadow:0 0 0 1px #f0cf7a66,0 0 10px #d9a44166,0 2px 8px #0008}
.label.muted{color:#c9b48a;border-style:dashed}.label.muted .rate{color:#c9b48a}
.highlight{position:absolute;border:2px solid #f0cf7a;border-radius:8px;box-shadow:0 0 0 2px #f0cf7a55,0 0 14px #d9a44188}
.detail{position:absolute;width:196px;max-width:calc(100vw - 16px);padding:8px 10px;border:1px solid #c8a45a;border-radius:8px;background:rgba(35,24,15,.97);box-shadow:0 8px 24px #0009;font-size:11px;line-height:1.6}
.detail h4{margin:0 0 4px;font-size:12px;color:#ffe9ad;font-weight:600}.detail .row{display:flex;justify-content:space-between;gap:8px;margin-top:2px}.detail .row b{color:#e7c77d;font-weight:600}.detail .muted{color:#c9b48a;margin-top:3px}
.top5{position:absolute;padding:6px 8px;border:1px solid #c8a45a;border-radius:8px;background:rgba(35,24,15,.94);box-shadow:0 8px 24px #0009;pointer-events:none;color:#f4e7c7;box-sizing:border-box}
.top5 h4{margin:0 0 4px;font-size:12px;line-height:19px;color:#ffe9ad;font-weight:600;display:flex;justify-content:space-between;gap:6px}.top5 h4 span{color:#c9b48a;font-size:10px;font-weight:400}
.top5 ol{list-style:none;margin:0;padding:0}.top5 li{display:grid;grid-template-columns:16px minmax(0,1fr) auto;align-items:center;column-gap:4px;height:20px;font-size:11px;line-height:20px;white-space:nowrap;border-radius:3px;padding:0 2px}.top5 li.active{background:rgba(231,199,125,.18)}
.top5 .rank{color:#c9b48a;text-align:right;font-size:10px}.top5 .names{overflow:hidden;text-overflow:ellipsis;min-width:0}.top5 .names b{font-weight:600;color:#f4e7c7}.top5 .names i{font-style:normal;color:#c9b48a;margin:0 3px;font-size:10px}.top5 .metrics{display:flex;justify-content:flex-end;gap:4px;min-width:0}.top5 .rate{color:#e7c77d;text-align:right;font-variant-numeric:tabular-nums}.top5 .games{color:#c9b48a;text-align:right;font-size:10px;font-variant-numeric:tabular-nums}.top5 .empty{font-size:11px;color:#c9b48a;line-height:20px}
.top5.multiline li{grid-template-columns:16px minmax(0,1fr);grid-template-rows:auto auto;row-gap:1px;height:auto;min-height:32px;padding:1px 2px;align-items:start}.top5.multiline .names{grid-column:2;white-space:normal;overflow:visible;text-overflow:clip;word-break:break-word;line-height:16px}.top5.multiline .metrics{grid-column:2;justify-content:flex-end;line-height:16px}
.top5.compact{padding:4px 6px}.top5.compact h4{font-size:11px;line-height:15px;margin-bottom:2px}.top5.compact.multiline li{min-height:28px;row-gap:0;padding:0 2px}.top5.compact.multiline .names,.top5.compact.multiline .metrics{line-height:14px}
.mode{position:absolute;left:50%;top:6px;transform:translateX(-50%);max-width:calc(100vw - 16px);padding:2px 9px;border:1px solid #c8a45a;border-radius:999px;background:rgba(35,24,15,.94);color:#f4e7c7;font-size:11px;line-height:18px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;box-shadow:0 3px 12px #0008;pointer-events:none}
`;

const clamp = (value, min, max) => Math.max(min, Math.min(value, max));
const percent = (rate) => `${(Number(rate) * 100).toFixed(1)}%`;
const contains = (rect, x, y) =>
  !!rect &&
  x >= rect.x &&
  x <= rect.x + rect.width &&
  y >= rect.y &&
  y <= rect.y + rect.height;
const intersects = (a, b) =>
  !(
    a.x + a.width <= b.x ||
    b.x + b.width <= a.x ||
    a.y + a.height <= b.y ||
    b.y + b.height <= a.y
  );

function partnerName(option, side, selfIsOdd) {
  if (side === "self") return selfIsOdd ? option.even : option.odd;
  return selfIsOdd ? option.odd : option.even;
}

export function mountAvatarOverlay({
  document,
  services,
  canRelease = () => true,
}) {
  const twoVTwo = services?.twoVTwo;
  if (!twoVTwo?.subscribeAvatarLayout) return null;
  const win = document.defaultView;
  let host = null,
    shadow = null,
    labelsLayer = null,
    top5 = null,
    modeBadge = null,
    detail = null,
    highlight = null,
    highlight2 = null,
    layout = null,
    selectionState = null,
    result = null,
    lastKey = "",
    token = 0,
    frame = null,
    pointer = { x: -1, y: -1 },
    labelRects = [],
    topRows = [],
    activeTopRow = null;

  function ensureHost() {
    if (host) return;
    host = document.createElement("div");
    host.id = AVATAR_OVERLAY_ID;
    host.hidden = true;
    host.setAttribute("aria-hidden", "true");
    host.style.cssText =
      "position:fixed;inset:0;z-index:2147483540;pointer-events:none;overflow:hidden";
    shadow = host.attachShadow({ mode: "open" });
    shadow.innerHTML = `<style>${CSS}</style><div class="layer"><div class="mode" hidden></div><div class="labels"></div><div class="top5" hidden></div><div class="highlight" hidden></div><div class="highlight second" hidden></div><div class="detail" hidden></div></div>`;
    labelsLayer = shadow.querySelector(".labels");
    top5 = shadow.querySelector(".top5");
    modeBadge = shadow.querySelector(".mode");
    detail = shadow.querySelector(".detail");
    highlight = shadow.querySelector(".highlight:not(.second)");
    highlight2 = shadow.querySelector(".highlight.second");
    document.body.append(host);
  }

  function clearHover() {
    if (detail) detail.hidden = true;
    if (highlight) highlight.hidden = true;
    if (highlight2) highlight2.hidden = true;
    if (activeTopRow) {
      activeTopRow.classList.remove("active");
      activeTopRow = null;
    }
  }

  function clear() {
    clearHover();
    if (labelsLayer) labelsLayer.replaceChildren();
    if (top5) {
      top5.hidden = true;
      top5.replaceChildren();
    }
    labelRects = [];
    topRows = [];
    if (host) host.hidden = !selectionState?.active;
    updateModeBadge();
  }

  function statusText(entry) {
    if (entry.status === "low-sample") return "样本不足";
    if (entry.status === "unmapped") return "同名待区分";
    if (entry.status === "no-record") return "暂无样本";
    return "";
  }

  function makeLabel({ text, hint, width, height = 22, best, muted, stacked }) {
    const node = document.createElement("div");
    node.className =
      "label" +
      (best ? " best" : "") +
      (muted ? " muted" : "") +
      (stacked ? " stacked" : "");
    node.style.width = Math.round(width) + "px";
    if (!stacked) node.style.height = Math.round(height) + "px";
    const title = document.createElement("b");
    title.textContent = text;
    node.append(title);
    if (hint) {
      const detail = document.createElement(stacked ? "small" : "span");
      if (!stacked) detail.className = "rate";
      detail.textContent = hint;
      node.append(detail);
    }
    return node;
  }

  function place(rect, width, height) {
    const candidates = [
      { x: rect.x, y: rect.y + rect.height + 2 },
      { x: rect.x, y: rect.y - height - 2 },
      { x: rect.x, y: rect.y + rect.height - height - 2 },
    ];
    const obstacles = [
      ...(layout?.self || []),
      ...(layout?.teammate || []),
      ...(layout?.shared || []),
    ].map((item) => item.rect);
    obstacles.push(...(layout?.reserved || []));
    for (const candidate of candidates) {
      const box = { ...candidate, width, height };
      if (
        box.x < 4 ||
        box.y < 4 ||
        box.x + box.width > win.innerWidth - 4 ||
        box.y + box.height > win.innerHeight - 4
      )
        continue;
      const blocked = obstacles.some(
        (obstacle) =>
          obstacle &&
          obstacle !== rect &&
          intersects(box, {
            x: obstacle.x - 1,
            y: obstacle.y - 1,
            width: obstacle.width + 2,
            height: obstacle.height + 2,
          }),
      );
      if (!blocked && !labelRects.some((other) => intersects(box, other)))
        return box;
    }
    return null;
  }

  function updateModeBadge() {
    if (!modeBadge) return;
    const selection = selectionState || twoVTwo.getSelection?.() || {};
    if (!selection.active) {
      modeBadge.hidden = true;
      modeBadge.textContent = "";
      return;
    }
    const shared = selection.poolKind === "shared" || layout?.poolKind === "shared";
    const name =
      selection.modeName ||
      result?.modeName ||
      (shared ? "2v2 组队共用将框" : "2v2 分将框");
    const bits = [name];
    if (selection.selfSeat != null) bits.push(`己方 ${selection.selfSeat} 号位`);
    if (selection.teammateSeat != null)
      bits.push(`队友 ${selection.teammateSeat} 号位`);
    if (selection.order)
      bits.push(selection.order === "first" ? "先手" : "后手");
    const readiness =
      selection.readiness ||
      (!selection.order || !selection.selfSeat || !selection.teammateSeat
        ? "missing-seats"
        : "ready");
    const reason =
      readiness === "missing-seats"
        ? "还没读到座位，可点「2v2 组阵」手动查"
        : readiness === "unresolved-lock"
          ? "锁定的武将还没认清，可点「2v2 组阵」手动查"
          : readiness === "missing-candidates"
            ? "将框还没读全，可点「2v2 组阵」手动查"
            : !layout
              ? "正在定位头像…"
              : !result
                ? "正在计算配阵…"
                : "";
    if (reason) bits.push(reason);
    modeBadge.textContent = bits.join(" · ");
    modeBadge.hidden = false;
  }

  function renderLabels() {
    if (!layout || !result) return clear();
    ensureHost();
    const selection = selectionState || twoVTwo.getSelection?.() || {};
    if (
      selection.active &&
      selection.readiness &&
      selection.readiness !== "ready"
    ) {
      clear();
      host.hidden = false;
      updateModeBadge();
      return;
    }
    clearHover();
    host.hidden = false;
    updateModeBadge();
    labelsLayer.replaceChildren();
    labelRects = [];
    const selfIsOdd = selection.selfSeat % 2 === 1;
    const mode = result.mode;
    const descriptors = [];
    const sideEntries = (side) =>
      new Map((result[side] || []).map((entry) => [entry.id, entry]));

    const shared = layout.poolKind === "shared" ? layout.shared || [] : null;
    if (shared) {
      if (mode === "both-locked") {
        const selfEntry = result.self?.[0];
        const option = selfEntry?.options?.[0];
        const card =
          shared.find((item) => item.id === selfEntry?.id) || layout.self?.[0];
        if (option && card)
          descriptors.push({
            rect: card.rect,
            text: option.odd + " + " + option.even,
            hint: `${percent(option.rate)} · ${option.wins} / ${option.total} 场`,
            best: true,
            stacked: true,
            width: Math.max(card.rect.width, 150),
            height: 36,
            force: true,
          });
      } else {
        const side = mode === "self-locked" ? "teammate" : "self";
        const entries = sideEntries(side);
        for (const item of shared) {
          const entry = entries.get(item.id);
          if (!entry) continue;
          const status = statusText(entry);
          const option = entry.options?.[0];
          if (!option && entry.status === "ready") continue;
          descriptors.push({
            rect: item.rect,
            text:
              option
                ? mode === "both-open"
                  ? partnerName(option, "self", selfIsOdd)
                  : entry.best
                    ? "首推"
                    : "配阵"
                : status || "暂无样本",
            hint: option ? percent(option.rate) : "",
            muted: entry.status !== "ready",
            best: entry.best,
            width: Math.max(item.rect.width, mode === "both-open" ? 82 : 68),
            force: true,
          });
        }
      }
    } else if (mode === "both-open") {
      for (const side of ["self", "teammate"]) {
        const entries = sideEntries(side);
        for (const item of layout[side] || []) {
          const entry = entries.get(item.id);
          if (!entry) continue;
          const status = statusText(entry);
          if (entry.status === "no-record") continue;
          const option = entry.options?.[0];
          if (!option && entry.status === "ready") continue;
          descriptors.push({
            rect: item.rect,
            text: option ? partnerName(option, side, selfIsOdd) : status,
            hint: option ? percent(option.rate) : "",
            muted: entry.status !== "ready",
            width: Math.max(item.rect.width, 82),
            force: true,
          });
        }
      }
    } else if (mode === "self-locked" || mode === "teammate-locked") {
      const openSide = mode === "self-locked" ? "teammate" : "self";
      const entries = sideEntries(openSide);
      for (const item of layout[openSide] || []) {
        const entry = entries.get(item.id);
        if (!entry) continue;
        const status = statusText(entry);
        if (entry.status === "no-record") continue;
        const option = entry.options?.[0];
        if (!option && entry.status === "ready") continue;
        descriptors.push({
          rect: item.rect,
          text: option ? (entry.best ? "首推" : "配阵") : status,
          hint: option ? percent(option.rate) : "",
          muted: entry.status !== "ready",
          best: entry.best,
          width: Math.max(item.rect.width, 68),
          force: true,
        });
      }
    } else if (mode === "both-locked") {
      const selfEntry = result.self?.[0],
        teammateEntry = result.teammate?.[0];
      const option = selfEntry?.options?.[0] || teammateEntry?.options?.[0];
      const selfCard = layout.self?.[0];
      if (option && selfCard)
        descriptors.push({
          rect: selfCard.rect,
          text: option.odd + " + " + option.even,
          hint: `${percent(option.rate)} · ${option.wins} / ${option.total} 场`,
          best: true,
          stacked: true,
          width: Math.max(selfCard.rect.width, 150),
          height: 36,
          force: true,
        });
    }

    descriptors.sort((a, b) => Number(!!b.best) - Number(!!a.best));
    for (const descriptor of descriptors) {
      const node = makeLabel(descriptor);
      node.style.left = "0px";
      node.style.top = "0px";
      node.style.visibility = "hidden";
      labelsLayer.append(node);
      if (!descriptor.stacked) {
        const parts = [node, ...node.querySelectorAll("b, .rate")];
        const overflow = parts.some(
          (part) =>
            part.scrollWidth > part.clientWidth + 1 ||
            part.scrollHeight > part.clientHeight + 1,
        );
        if (overflow) {
          node.classList.add("wrapped");
          node.style.height = "";
        }
      }
      const measured = node.getBoundingClientRect();
      const height =
        measured.height > 0
          ? measured.height
          : node.classList.contains("wrapped") || descriptor.stacked
            ? 40
            : 22;
      const box =
        place(descriptor.rect, descriptor.width, height) ||
        (descriptor.force
          ? {
              x: clamp(
                descriptor.rect.x,
                4,
                win.innerWidth - descriptor.width - 4,
              ),
              y: clamp(
                descriptor.rect.y + descriptor.rect.height - height - 2,
                4,
                win.innerHeight - height - 4,
              ),
              width: descriptor.width,
              height,
            }
          : null);
      if (!box) {
        node.remove();
        continue;
      }
      node.style.left = box.x + "px";
      node.style.top = box.y + "px";
      node.style.visibility = "";
      labelRects.push(box);
    }
    renderTop5();
    // 即使没有任何标签，也保留透明宿主以支持头像悬停详情。
    host.hidden = false;
  }

  function renderTop5() {
    if (!top5) return;
    top5.hidden = true;
    top5.classList.remove("multiline", "compact");
    top5.replaceChildren();
    topRows = [];
    const pairs = Array.isArray(result?.topPairs)
      ? result.topPairs.slice(0, 5)
      : undefined;
    const center = layout?.center;
    const canvas = layout?.canvas?.rect;
    if (!Array.isArray(pairs) || !center || !canvas) return;

    const title = document.createElement("h4");
    title.textContent = "当前将框 · 胜率前 5";
    const hint = document.createElement("span");
    hint.textContent = "按胜率";
    title.append(hint);
    top5.append(title);
    if (pairs.length) {
      const list = document.createElement("ol");
      for (const [index, pair] of pairs.entries()) {
        const row = document.createElement("li");
        row.dataset.selfId = String(pair.selfId);
        row.dataset.teammateId = String(pair.teammateId);
        const rank = document.createElement("span");
        rank.className = "rank";
        rank.textContent = String(index + 1);
        const names = document.createElement("span");
        names.className = "names";
        const self = document.createElement("b");
        self.textContent = pair.selfName;
        const cross = document.createElement("i");
        cross.textContent = "×";
        const teammate = document.createElement("b");
        teammate.textContent = pair.teammateName;
        names.append(self, cross, teammate);
        const rate = document.createElement("span");
        rate.className = "rate";
        rate.textContent = percent(pair.rate);
        const games = document.createElement("span");
        games.className = "games";
        games.textContent = `${pair.wins}/${pair.total}`;
        const metrics = document.createElement("span");
        metrics.className = "metrics";
        metrics.append(rate, games);
        row.append(rank, names, metrics);
        list.append(row);
      }
      top5.append(list);
    } else {
      const empty = document.createElement("div");
      empty.className = "empty";
      empty.textContent = "这轮暂时没有够 50 场的搭配";
      top5.append(empty);
    }

    const obstacles = [
      ...(center.obstacles || []),
      ...(layout.self || []).map((item) => item.rect),
      ...(layout.teammate || []).map((item) => item.rect),
      ...(layout.shared || []).map((item) => item.rect),
      ...(layout.reserved || []),
      ...labelRects,
    ];
    if (modeBadge && !modeBadge.hidden) {
      const badgeRect = modeBadge.getBoundingClientRect();
      if (badgeRect.width > 0 && badgeRect.height > 0) obstacles.push(badgeRect);
    }
    const leftLimit = Math.max(canvas.x, 0) + 8;
    const rightLimit = Math.min(canvas.x + canvas.width, win.innerWidth) - 8;
    const topLimit = Math.max(canvas.y, 0) + 8;
    const availableWidth = rightLimit - leftLimit;
    if (availableWidth < 160) return;
    const widthCandidates = [
      320, 300, 280, 260, 240, 220, 208, 200, 192, 184, 176, 168, 160,
    ].filter((candidate) => candidate <= availableWidth);
    const centerRegions = Array.isArray(center.regions)
      ? center.regions
      : [];
    const candidates = [];
    for (const candidateWidth of widthCandidates) {
      top5.classList.remove("multiline", "compact");
      top5.style.width = candidateWidth + "px";
      top5.style.left = "0px";
      top5.style.top = "0px";
      top5.hidden = false;
      host.hidden = false;
      top5.style.visibility = "hidden";
      if (centerRegions.length && candidateWidth <= 200)
        top5.classList.add("compact");
      // 先按单行测量；任意名字溢出时改为「名字一行、胜率/场次一行」。
      const overflow = [...top5.querySelectorAll(".names")].some(
        (names) => names.scrollWidth > names.clientWidth + 1,
      );
      if (overflow) top5.classList.add("multiline");
      const measuredCard = top5.getBoundingClientRect();
      const candidateRowHeight = overflow ? 36 : 20;
      const candidateHeight =
        measuredCard.height > 0
          ? measuredCard.height
          : 36 + (pairs.length || 1) * candidateRowHeight;
      if (
        Math.min(canvas.y + canvas.height, win.innerHeight) -
          candidateHeight -
          8 >=
        topLimit
      )
        candidates.push({
          width: candidateWidth,
          height: candidateHeight,
          rowHeight: candidateRowHeight,
          overflow,
        });
    }
    function bandAt(y, height) {
      const bandTop = y - 2,
        bandBottom = y + height + 2;
      const band = obstacles.filter(
        (obstacle) =>
          obstacle &&
          obstacle.y < bandBottom &&
          obstacle.y + obstacle.height > bandTop,
      );
      // 横跨中线的倒计时/信息条会完全挡住这个纵带。
      if (
        band.some(
          (obstacle) =>
            obstacle.x < center.x &&
            obstacle.x + obstacle.width > center.x,
        )
      )
        return null;
      const bandLeft = Math.max(
        leftLimit,
        ...band
          .filter((obstacle) => obstacle.x + obstacle.width <= center.x + 1)
          .map((obstacle) => obstacle.x + obstacle.width),
      );
      const bandRight = Math.min(
        rightLimit,
        ...band
          .filter((obstacle) => obstacle.x >= center.x - 1)
          .map((obstacle) => obstacle.x),
      );
      return { left: bandLeft, right: bandRight };
    }
    let placed = null,
      chosen = null,
      rowHeight = 20;
    if (centerRegions.length) {
      outerRegion: for (const region of centerRegions) {
        for (const candidate of candidates) {
          const right = Math.min(region.x + region.width, rightLimit);
          const left = Math.max(region.x, leftLimit);
          const bottom = Math.min(
            region.y + region.height,
            Math.min(canvas.y + canvas.height, win.innerHeight),
          );
          const top = Math.max(region.y, topLimit);
          const narrow = region === centerRegions[0] && candidate.width <= 200;
          if (
            right - left < candidate.width + (narrow ? 4 : 8) ||
            bottom - top < candidate.height + 8
          )
            continue;
          const x = clamp(
            (left + right) / 2 - candidate.width / 2,
            left + 4,
            right - candidate.width - 4,
          );
          const ys = [
            ...(region === centerRegions[0] &&
            Number.isFinite(center.portraitMidY)
              ? [center.portraitMidY - candidate.height / 2]
              : []),
            top + 4,
            (top + bottom) / 2 - candidate.height / 2,
            bottom - candidate.height - 4,
          ].map((y) => clamp(y, top, bottom - candidate.height));
          for (const y of new Set(ys)) {
            const box = {
              x,
              y,
              width: candidate.width,
              height: candidate.height,
            };
            const blocked = obstacles.some(
              (obstacle) =>
                obstacle &&
                intersects(
                  {
                    x: box.x - 2,
                    y: box.y - 2,
                    width: box.width + 4,
                    height: box.height + 4,
                  },
                  obstacle,
                ),
            );
            if (!blocked) {
              placed = box;
              chosen = candidate;
              break outerRegion;
            }          }
        }
      }
    } else {
      // 先在中段（双大卡之间的空隙）找位置，宽高按该纵带的实际障碍计算；
      // 实在放不下才尝试贴顶/贴底，避免下方 7 将框窄缝直接压死榜单。
      outer: for (const edge of [false, true]) {
        for (const candidate of candidates) {
          const bottomLimit =
            Math.min(canvas.y + canvas.height, win.innerHeight) -
            candidate.height -
            8;
          const ys = (
            edge
              ? [topLimit, bottomLimit]
              : [
                  canvas.y + canvas.height * 0.14,
                  canvas.y + canvas.height * 0.2,
                  canvas.y + canvas.height * 0.28,
                  canvas.y + canvas.height * 0.36,
                  canvas.y + canvas.height * 0.42,
                  (win.innerHeight - candidate.height) / 2,
                ]
          ).map((y) => clamp(y, topLimit, bottomLimit));
          for (const y of new Set(ys)) {
            const band = bandAt(y, candidate.height);
            if (!band || band.right - band.left < candidate.width + 8) continue;
            const x = clamp(
              (band.left + band.right) / 2 - candidate.width / 2,
              band.left + 4,
              band.right - candidate.width - 4,
            );
            const box = {
              x,
              y,
              width: candidate.width,
              height: candidate.height,
            };
            const blocked = obstacles.some(
              (obstacle) =>
                obstacle &&
                intersects(
                  {
                    x: box.x - 2,
                    y: box.y - 2,
                    width: box.width + 4,
                    height: box.height + 4,
                  },
                  obstacle,
                ),
            );
            if (!blocked) {
              placed = box;
              chosen = candidate;
              break outer;
            }
          }
        }
      }
    }
    if (placed) {
      top5.classList.toggle("multiline", chosen.overflow);
      top5.classList.toggle(
        "compact",
        centerRegions.length > 0 && chosen.width <= 200,
      );
      top5.style.width = chosen.width + "px";
      rowHeight = chosen.rowHeight;
    }
    if (!placed) {
      top5.hidden = true;
      top5.style.visibility = "";
      return;
    }
    top5.style.width = chosen.width + "px";
    top5.style.left = placed.x + "px";
    top5.style.top = placed.y + "px";
    top5.style.visibility = "";
    const rows = [...top5.querySelectorAll("li")];
    const measured = rows.map((row) => row.getBoundingClientRect());
    topRows = rows.map((row, index) => ({
      selfId: Number(row.dataset.selfId),
      teammateId: Number(row.dataset.teammateId),
      element: row,
      rect:
        measured[index]?.width > 0
          ? measured[index]
          : {
              x: placed.x + 2,
              y: placed.y + 29 + index * rowHeight,
              width: placed.width - 4,
              height: rowHeight,
            },
    }));
  }

  function setHighlight(element, rect) {
    if (!element) return;
    if (!rect) {
      element.hidden = true;
      return;
    }
    element.style.left = rect.x - 3 + "px";
    element.style.top = rect.y - 3 + "px";
    element.style.width = rect.width + 6 + "px";
    element.style.height = rect.height + 6 + "px";
    element.hidden = false;
  }

  function highlightPair(selfId, teammateId) {
    if (layout?.poolKind === "shared") {
      const shared = layout.shared || [];
      const first = shared.find((item) => item.id === selfId);
      const second = shared.find((item) => item.id === teammateId);
      setHighlight(highlight, first?.rect);
      setHighlight(highlight2, second?.rect);
      return;
    }
    const selfItem = (layout?.self || []).find((item) => item.id === selfId);
    const teammateItem = (layout?.teammate || []).find(
      (item) => item.id === teammateId,
    );
    setHighlight(highlight, selfItem?.rect);
    setHighlight(highlight2, teammateItem?.rect);
  }

  function optionRows(entry, side) {
    const selection = twoVTwo.getSelection?.() || {};
    const selfIsOdd = selection.selfSeat % 2 === 1;
    const options = entry?.options || [];
    if (!options.length) {
      const status = statusText(entry);
      return `<div class="muted">${e(status || "暂无对应样本")}</div>`;
    }
    return options
      .map((option) => {
        const partner = partnerName(option, side, selfIsOdd);
        return `<div class="row"><span>${e(partner)}</span><b>${percent(option.rate)}</b></div><div class="muted">${e(option.wins)} / ${e(option.total)} 场</div>`;
      })
      .join("");
  }

  function showHover() {
    if (!layout || !result) return clearHover();
    const topRow = topRows.find((row) => contains(row.rect, pointer.x, pointer.y));
    if (topRow) {
      clearHover();
      activeTopRow = topRow.element;
      activeTopRow.classList.add("active");
      highlightPair(topRow.selfId, topRow.teammateId);
      detail.hidden = true;
      return;
    }
    clearHover();
    const shared = layout.poolKind === "shared" ? layout.shared || [] : null;
    let found, entry, side;
    if (shared) {
      const anchor = shared.find((item) => contains(item.rect, pointer.x, pointer.y));
      if (!anchor) return clearHover();
      const selfEntry = (result.self || []).find((item) => item.id === anchor.id);
      const teammateEntry = (result.teammate || []).find(
        (item) => item.id === anchor.id,
      );
      entry = selfEntry || teammateEntry;
      side = selfEntry ? "self" : "teammate";
      found = { ...anchor, side: "shared" };
    } else {
      found = [
        ...(layout.self || []).map((item) => ({ ...item, side: "self" })),
        ...(layout.teammate || []).map((item) => ({
          ...item,
          side: "teammate",
        })),
      ].find((item) => contains(item.rect, pointer.x, pointer.y));
      if (!found) return clearHover();
      entry = (result[found.side] || []).find((item) => item.id === found.id);
      side = found.side;
    }
    if (!entry) return clearHover();
    const headings = shared
      ? {
          "both-open": "我选这张",
          "self-locked": "搭已定武将",
          "teammate-locked": "搭已定武将",
          "both-locked": "实际组合",
        }
      : {
          "both-open": "搭档推荐",
          "self-locked": "搭已定武将",
          "teammate-locked": "搭已定武将",
          "both-locked": "实际组合",
        };
    detail.innerHTML =
      `<h4>${e(headings[result.mode] || "配阵推荐")}</h4>` +
      (result.mode === "both-locked"
        ? `<div class="row"><span>${e(entry.options?.[0]?.odd || "")} + ${e(entry.options?.[0]?.even || "")}</span><b>${entry.options?.[0] ? percent(entry.options[0].rate) : ""}</b></div><div class="muted">${entry.options?.[0] ? `${e(entry.options[0].wins)} / ${e(entry.options[0].total)} 场` : "暂无对应样本"}</div>`
        : optionRows(entry, side));
    detail.hidden = false;
    const width = 196,
      height = detail.offsetHeight || 70;
    const rect = found.rect;
    let x = clamp(rect.x + rect.width / 2 - width / 2, 8, win.innerWidth - width - 8);
    let y = rect.y + rect.height + 26;
    if (y + height > win.innerHeight - 8) y = rect.y - height - 8;
    y = clamp(y, 8, win.innerHeight - height - 8);
    detail.style.left = x + "px";
    detail.style.top = y + "px";

    const counterpart =
      side === "self"
        ? entry.options?.[0]?.teammateId
        : entry.options?.[0]?.selfId;
    if (shared) {
      highlightPair(found.id, counterpart);
    } else {
      const target = (
        layout[side === "self" ? "teammate" : "self"] || []
      ).find((item) => item.id === counterpart);
      setHighlight(highlight, target?.rect);
      setHighlight(highlight2, null);
    }
  }

  function scheduleHover() {
    if (frame !== null) return;
    frame = win.requestAnimationFrame(() => {
      frame = null;
      showHover();
    });
  }

  function onPointerMove(event) {
    if (!layout || !result) return;
    pointer = { x: event.clientX, y: event.clientY };
    scheduleHover();
  }

  function onSelection(next) {
    selectionState = next?.active ? next : null;
    if (!selectionState) {
      layout = null;
      result = null;
      lastKey = "";
      token++;
      clear();
      return;
    }
    ensureHost();
    host.hidden = false;
    updateModeBadge();
  }

  function onLayout(next) {
    layout = next;
    if (!next) {
      result = null;
      lastKey = "";
      token++;
      clear();
      if (canRelease()) twoVTwo.release?.();
      return;
    }
    ensureHost();
    if (!next.self?.length || !next.teammate?.length || !next.canvas?.rect) {
      result = null;
      lastKey = "";
      token++;
      clear();
      return;
    }
    const key = `${next.round}:${next.revision}`;
    if (key === lastKey) {
      if (result) {
        renderLabels();
        scheduleHover();
      }
      return;
    }
    lastKey = key;
    const request = ++token;
    result = null;
    clear();
    twoVTwo
      .recommendAvatars({
        round: next.round,
        revision: next.revision,
        includeLow: false,
      })
      .then((value) => {
        if (
          request !== token ||
          !layout ||
          layout.round !== next.round ||
          layout.revision !== next.revision
        )
          return;
        if (!value) {
          clear();
          return;
        }
        result = value;
        renderLabels();
        scheduleHover();
      })
      .catch(() => {
        if (request === token) clear();
      });
  }

  const unsubscribe = twoVTwo.subscribeAvatarLayout(onLayout);
  const unsubscribeSelection =
    twoVTwo.subscribeSelection?.(onSelection) ?? (() => {});
  document.addEventListener("pointermove", onPointerMove, { passive: true });
  document.addEventListener("pointerleave", clearHover);
  win.addEventListener("blur", clearHover);

  return {
    clearHover,
    destroy() {
      token++;
      unsubscribe?.();
      unsubscribeSelection?.();
      document.removeEventListener("pointermove", onPointerMove);
      document.removeEventListener("pointerleave", clearHover);
      win.removeEventListener("blur", clearHover);
      if (frame !== null) win.cancelAnimationFrame(frame);
      host?.remove();
      host = null;
      layout = null;
      result = null;
    },
  };
}
