// B+C 头像旁覆盖层：只读渲染，统一 pointer-events:none，悬停由页面坐标驱动。
import { escapeHTML as e } from "../html.mjs";

export const AVATAR_OVERLAY_ID = "yjcm-stargazer-2v2-avatars";

const CSS = `:host{display:block;pointer-events:none}:host([hidden]){display:none!important}
.layer{position:fixed;inset:0;overflow:hidden;pointer-events:none;font:11px/1.35 "Microsoft YaHei",sans-serif;color:#f4e7c7}
.label,.highlight,.detail{pointer-events:none;box-sizing:border-box}
.label{position:absolute;display:flex;flex-direction:row;align-items:center;justify-content:space-between;gap:4px;padding:1px 5px;border:1px solid #c8a45a;border-radius:4px;background:rgba(43,30,19,.93);color:#f4e7c7;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;box-shadow:0 2px 8px #0008}
.label b{font-weight:600;color:#f4e7c7;min-width:0;overflow:hidden;text-overflow:ellipsis}.label .rate{color:#e7c77d;font-size:10px;flex-shrink:0}.label small{font-size:10px;color:#c9b48a;overflow:hidden;text-overflow:ellipsis}
.label.tight{gap:2px;padding-inline:2px}.label.tight b{font-size:10px}
.label.wrapped{flex-direction:column;align-items:flex-start;justify-content:center;gap:1px;white-space:normal;height:auto}.label.wrapped b{white-space:normal;overflow:visible;text-overflow:clip;word-break:break-word;line-height:1.35}.label.wrapped .rate{margin-top:1px}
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
.top5.compact{padding:3px 6px}.top5.compact h4{font-size:10px;line-height:12px;margin-bottom:2px}.top5.compact .names,.top5.compact .metrics{font-size:10px;line-height:12px}.top5.compact.multiline li{min-height:24px;row-gap:0;padding:0 1px}.top5.compact.multiline .names,.top5.compact.multiline .metrics{line-height:12px}
.top5.compact.multiline .rank{line-height:12px}
.mode{position:absolute;left:50%;top:6px;transform:translateX(-50%);max-width:calc(100vw - 16px);padding:2px 9px;border:1px solid #c8a45a;border-radius:999px;background:rgba(35,24,15,.94);color:#f4e7c7;font-size:11px;line-height:18px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;box-shadow:0 3px 12px #0008;pointer-events:none}
.mode.side{box-sizing:border-box;padding:5px 3px;border-radius:6px;white-space:normal;text-align:center;line-height:1.6}
.mode.side strong{display:block;color:#ffe1a0;font-size:12px}.mode.side small{display:block;color:#d7bb8d}
.top5.side:not(.compact) h4{padding-bottom:4px;border-bottom:1px solid #c8a45a59}
.top5.side:not(.compact):not(.multiline) li{height:24px;font-size:12px}
.top5.side li:nth-child(odd):not(.active){background:#e7c77d0c}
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

  function place(rect, width, height, sharedRow) {
    const candidates = [];
    if (sharedRow) {
      // Keep all ten labels below the same edge, even when one name wraps.
      const x = clamp(rect.x + (rect.width - width) / 2, 4, win.innerWidth - width - 4);
      const below = sharedRow.bottom + 2;
      const above = sharedRow.top - height - 2;
      const ys = new Set([below, above]);
      for (const r of [...sharedRow.controls, ...labelRects]) {
        if (!r || r.x >= x + width || r.x + r.width <= x) continue;
        if (r.y + r.height >= sharedRow.bottom) ys.add(r.y + r.height + 2);
        if (r.y <= sharedRow.top) ys.add(r.y - height - 2);
      }
      for (const y of [...ys].sort((a,b) =>
        Math.abs(a - below) - Math.abs(b - below))) {
        if (y >= below && y <= below + rect.height ||
            y <= above && y >= above - rect.height) candidates.push({x, y});
      }
    } else {
      candidates.push(
        { x: rect.x, y: rect.y + rect.height + 2 },
        { x: rect.x, y: rect.y - height - 2 },
        { x: rect.x, y: rect.y + rect.height - height - 2 },
      );
    }
    const obstacles = (sharedRow ? layout.shared :
      [...(layout?.self || []), ...(layout?.teammate || [])]).map(item => item.rect);
    obstacles.push(...(sharedRow?.controls || layout?.reserved || []));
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
          (sharedRow || obstacle !== rect) &&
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
    const seats = [];
    if (selection.selfSeat != null) seats.push(`己方 ${selection.selfSeat} 号位`);
    if (selection.teammateSeat != null)
      seats.push(`队友 ${selection.teammateSeat} 号位`);
    const order = selection.order && (selection.order === "first" ? "先手" : "后手");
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
    modeBadge.textContent = [name, ...seats, order, reason].filter(Boolean).join(" · ");
    const map = shared && layout?.center?.side?.map;
    modeBadge.classList.toggle("side", !!map);
    modeBadge.removeAttribute("style");
    if (map) {
      const width = Math.min(win.innerWidth - 8, Math.max(146, map.width));
      const x = clamp(map.x + map.width / 2, width / 2 + 4, win.innerWidth - width / 2 - 4);
      const line = document.createElement("strong");
      line.textContent = [name, order].filter(Boolean).join(" · ");
      modeBadge.replaceChildren(line, seats.join(" · "));
      if (reason) {
        const note = document.createElement("small");
        note.textContent = reason;
        modeBadge.append(note);
      }
      modeBadge.style.width = width + "px";
      modeBadge.style.left = x + "px";
      modeBadge.style.top = Math.max(4, map.y + map.height + 8) + "px";
    }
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

    const sharedRow = shared?.length ? {
      top: Math.min(...shared.map(({ rect }) => rect.y)),
      bottom: Math.max(...shared.map(({ rect }) => rect.y + rect.height)),
      controls: layout.rowControls || layout.reserved || [],
    } : null;
    if (sharedRow) {
      // Include protruding selection ribbons in the common baseline.
      const edge = sharedRow.bottom;
      for (const r of sharedRow.controls) {
        if (r && r.y <= edge && r.y + r.height > edge && r.y + r.height <= edge + (edge - sharedRow.top) / 2 &&
            shared.some(({ rect }) => intersects(rect, r)))
          sharedRow.bottom = Math.max(sharedRow.bottom, r.y + r.height);
      }
      const ordered = shared.map(({rect}) => rect.x + rect.width / 2).sort((a,b) => a-b);
      const pitch = Math.min(...ordered.slice(1).map((x,i) => x - ordered[i]));
      if (pitch > 2) for (const item of descriptors)
        if (!item.stacked) item.width = Math.min(item.width, Math.floor(pitch - 2));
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
        const overflow = () => parts.some(
          (part) =>
            part.scrollWidth > part.clientWidth + 1 ||
            part.scrollHeight > part.clientHeight + 1,
        );
        if (sharedRow && overflow()) node.classList.add("tight");
        if (overflow()) {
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
        place(descriptor.rect, measured.width || Math.round(descriptor.width), height, sharedRow) ||
        (descriptor.force && !sharedRow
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
    top5.classList.remove("multiline", "compact", "side");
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
    if (!Number.isFinite(center.x)) return;
    const shared = layout.poolKind === "shared";
    const rightPanel = shared && center.side?.right;
    const regions = rightPanel ? [rightPanel] :
      center.regions?.length ? [...center.regions] : [canvas];
    const targetBox = center.rankBox;
    if (targetBox) regions.unshift({
      kind: shared ? "right" : "between-portraits",
      fixed: true, x: targetBox.x - targetBox.width / 2 - 2,
      width: targetBox.width + 4, y: targetBox.y - targetBox.height / 2,
      bottom: Math.min(targetBox.limit, targetBox.y + targetBox.height / 2 + 2),
    });
    const preferred = Number.isFinite(center.top)
      ? center.top
      : canvas.y + canvas.height * 0.14;
    const pad = 2;
    const minWidth = 120;
    const blockers = obstacles.filter(Boolean);
    const names = [...top5.querySelectorAll(".names")];
    top5.style.visibility = "hidden";
    top5.hidden = host.hidden = false;
    let placed = null, rowHeight = 20;

    // Shared teams use the right panel. Split teams use the portrait gap.
    search: for (const region of regions) {
      const side = shared && region.kind === "right";
      if (!side && region.kind && !["between-portraits", "above-candidates"].includes(region.kind)) continue;
      top5.classList.toggle("side", side);
      const activeBlockers = region.fixed ? targetBox.controls : blockers;
      const left = Math.max(canvas.x, 0, region.x);
      const right = Math.min(canvas.x + canvas.width, win.innerWidth, region.x + region.width);
      const yMin = Math.max(canvas.y + 8, 8, region.y);
      const bottom = Math.min(canvas.y + canvas.height, win.innerHeight, region.bottom ?? region.y + region.height) - pad;
      const axis = region.fixed ? targetBox.x : side ? (left + right) / 2 : center.x;
      const maxWidth = Math.min(320, Math.floor(2 * (Math.min(axis - left, right - axis) - pad)));
      if (maxWidth < minWidth || bottom <= yMin) continue;
      const widths = new Set([maxWidth, minWidth]);
      if (maxWidth > 200) widths.add(200);
      for (const rect of activeBlockers) {
        const distance = Math.max(rect.x - axis, axis - rect.x - rect.width);
        const width = Math.floor(2 * (distance - pad));
        if (width >= minWidth && width < maxWidth) widths.add(width);
      }
      for (const width of [...widths].sort((a, b) => b - a)) {
        const x = axis - width / 2;
        top5.style.width = width + "px";
        top5.classList.toggle("compact", width <= 200);
        top5.classList.remove("multiline");
        const wrap = names.some((node) => node.scrollWidth > node.clientWidth + 1);
        top5.classList.toggle("multiline", wrap);
        rowHeight = wrap ? 36 : 20;
        const measuredHeight = top5.getBoundingClientRect().height ||
          36 + (pairs.length || 1) * rowHeight;
        // Keep the right panel's five-row footprint through locks and previews.
        const height = region.fixed || (side && pairs.length < 5)
          ? Math.max(measuredHeight, width <= 200 ? 142 : 162)
          : measuredHeight;
        const yMax = bottom - height;
        if (yMax < yMin) continue;
        const band = activeBlockers.filter((rect) =>
          rect.x < x + width + pad && rect.x + rect.width > x - pad,
        );
        const target = region.fixed ? targetBox.y - height / 2 : side ? region.top ?? yMin :
          !shared && Number.isFinite(center.portraitMidY)
            ? center.portraitMidY - height / 2 : preferred;
        const ys = new Set([clamp(target, yMin, yMax), yMin, yMax]);
        for (const rect of band) {
          ys.add(rect.y - height - pad);
          ys.add(rect.y + rect.height + pad);
        }
        for (const y of [...ys].sort((a, b) => Math.abs(a - target) - Math.abs(b - target))) {
          if (y < yMin || y > yMax) continue;
          if (band.some((rect) => rect.y < y + height + pad && rect.y + rect.height > y - pad)) continue;
          placed = { x, y, width };
          break search;
        }
      }
    }
    top5.style.visibility = "";
    top5.hidden = !placed;
    if (!placed) {
      if (layout.poolKind === "shared" && modeBadge && !modeBadge.hidden)
        modeBadge.textContent += " · 空间不足，可点「2v2 组阵」查看";
      return;
    }
    top5.style.left = placed.x + "px";
    top5.style.top = placed.y + "px";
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
    const hasAnchors = next.poolKind === "shared"
      ? next.shared?.length && selectionState?.readiness !== "missing-seats"
      : next.self?.length && next.teammate?.length;
    if (!hasAnchors || !next.canvas?.rect) {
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
