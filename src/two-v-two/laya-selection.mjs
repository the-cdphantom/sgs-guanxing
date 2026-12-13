import manifest from "../../assets/2v2/manifest.json" with { type: "json" };
import { createAvatarProjection } from "./avatar-geometry.mjs";

const windows = {
  NSHappySelectGeneralWindow: ["panel", "partnerpanel"],
  PeakSelectGeneralWindow: ["panel", "partnerPanel"],
  LowRankHappySelectGeneralWindow: ["selfGeneralPanel"],
  HappyTeamSelectGeneralWindow: ["panel"],
  Match2V2BPSelectGeneralWindow: ["panel"],
  NewMatchHappySelectGeneralWindow: [],
};
const sceneClasses = new Set([
  "Stage",
  "TableGameScene",
  "SgsSprite",
  "GamePopUpWindow",
  "PopUpWindow",
]);
const modes = new Set(Object.keys(manifest.modes).map(Number));
const sharedWindow = "HappyTeamSelectGeneralWindow";
const windowModes = {
  [sharedWindow]: "2v2 组队共用将框",
  PeakSelectGeneralWindow: "2v2 巅峰赛",
  LowRankHappySelectGeneralWindow: "2v2 新手选将",
  Match2V2BPSelectGeneralWindow: "2v2 禁选赛",
};
const maxCards = 64;
const number = (value) => {
  if (typeof value === "string" && /^\d{1,8}$/.test(value))
    value = Number(value);
  return Number.isSafeInteger(value) && value > 0 ? value : null;
};
const onScreen = (node) =>
  !!node &&
  node.visible !== false &&
  node.destroyed !== true &&
  node.alpha !== 0;
const isSeat = (id) => id >= 1 && id <= 4;
const seatLabels = { 一: 1, 二: 2, 三: 3, 四: 4 };
const actionSeat = (value) => seatLabels[value] || Number(value);

function seatOf(ui) {
  if (!onScreen(ui)) return null;
  const displayed = ui.seatNumTxt?.text;
  const match =
    typeof displayed === "string" &&
    /^([一二三四1-4])\s*号位$/.exec(displayed.normalize("NFKC").trim());
  return match ? actionSeat(match[1]) : null;
}

function sharedTipSeat(node) {
  const tip = node.tipTxt;
  if (!onScreen(tip)) return null;
  for (const value of [tip.text, tip._innerHTML, tip.innerHTML]) {
    if (typeof value !== "string" || value.length > 256) continue;
    const plain = value
      .replace(/<\/?(?:font|span|b|strong)\b[^>]*>/gi, "")
      .replace(/&nbsp;|&#160;|\s/gi, "")
      .normalize("NFKC");
    // Only the local-player prefix identifies a seat. A waiting message
    // naming the next player by itself is not evidence of our own seat.
    const match =
      /^你(?:是|为)(?:第([一二三四1-4])(?:个|位)(?:行动|出牌)|([一二三四1-4])号位)(?=$|[,。:;!])/.exec(
        plain,
      );
    if (match) return actionSeat(match[1] ?? match[2]);
  }
  return null;
}

function textureName(view) {
  if (!onScreen(view)) return null;
  const url = view.texture?.url;
  return typeof url === "string" && url.length < 512
    ? (/(?:^|[\\/])([\w-]+)(?:\.\w+)?(?:[?#].*)?$/.exec(url)?.[1] ?? null)
    : null;
}

function readSharedSeats(node, tableScene) {
  const sceneSeat = tableScene?.SelfSeatUi?.Seat;
  const sceneViewId =
    sceneSeat?.IsSelf === false ? null : number(sceneSeat?.FixedViewId);
  const orderViewId = number(node.orderView?.FixedViewId);
  const allyLabel = seatOf(node.partnerSeatUI);
  const sources = {
    "table-seat": isSeat(sceneViewId) ? sceneViewId : null,
    "seat-label": seatOf(node.selfSeatUI),
    "order-view": isSeat(orderViewId) ? orderViewId : null,
    "action-tip": sharedTipSeat(node),
    "order-icon": number(
      /^newStyleSelectGeneral_turn([1-4])$/.exec(
        textureName(node.orderTip),
      )?.[1],
    ),
    "ally-label": allyLabel === null ? null : 5 - allyLabel,
  };
  const observed = Object.entries(sources).filter(([, id]) => isSeat(id));
  // The icon is set when the client creates the window and can lag the
  // current seat. Prefer evidence that updates with the active table.
  const current = observed.filter(([source]) => source !== "order-icon");
  const eligible = current.length ? current : observed;
  const conflict = new Set(eligible.map(([, id]) => id)).size > 1;
  const [source, selfSeat] = conflict ? [] : (eligible[0] ?? []);
  return {
    selfSeat: selfSeat ?? null,
    source: source ?? null,
    conflict,
    observed: observed.map(([source]) => source),
  };
}

function windowName(node) {
  const has = (name) =>
    typeof name === "string" &&
    Object.prototype.hasOwnProperty.call(windows, name);
  return has(node.name)
    ? node.name
    : has(node.constructor?.name)
      ? node.constructor.name
      : null;
}

function inspectStage(stage, sample) {
  const queue = [stage];
  const seen = new Set();
  let found = null;
  const tableScenes = [];
  const classes = new Set();
  for (let i = 0; i < queue.length && i < 600; i++) {
    const node = queue[i];
    if (!onScreen(node) || seen.has(node)) continue;
    seen.add(node);
    const className = node.constructor?.name;
    if (sample && sceneClasses.has(className)) classes.add(className);
    if (className === "TableGameScene" && node.sceneIsActivate !== false)
      tableScenes.push(node);
    const name = windowName(node);
    if (name && node.parent) {
      if (node.isEnterGame !== true && node.banFlag !== true)
        found = { node, name };
      continue;
    }
    if (typeof node.getChildAt !== "function") continue;
    const count = Math.min(
      number(node.numChildren) || 0,
      100,
      600 - queue.length,
    );
    for (let index = 0; index < count; index++)
      queue.push(node.getChildAt(index));
  }
  return {
    found,
    tableScene: tableScenes.length === 1 ? tableScenes[0] : null,
    visited: seen.size,
    classes: [...classes],
  };
}

function character(value) {
  const characterId = number(value);
  const entry = characterId && manifest.runtimeCharacters?.[characterId];
  return entry ? { id: entry[0], name: entry[1] } : null;
}

function visibleRenderers(panel) {
  if (!onScreen(panel)) return [];
  const renderers = panel.CurDrawRenderers;
  return Array.isArray(renderers)
    ? renderers
        .slice(0, maxCards)
        .filter((item) => onScreen(item) && item.drawed !== false)
    : [];
}

function panelCandidates(renderers, selectable, previews = []) {
  const result = new Map();
  for (const item of renderers) {
    if (selectable && item.isBan === true) continue;
    const card = character(
      item.CharacterId ??
        item.Card?.CardId ??
        item.GeneralCard?.CardId ??
        item.GeneralID,
    );
    if (!card) continue;
    // A preview can temporarily disable the card for clicks. Only a confirmed
    // lock removes it from the shared recommendations.
    if (selectable && item.CanSelect === false && !previews.includes(card.id)) continue;
    result.set(card.id, { card, view: item });
  }
  return [...result.values()];
}

function sharedPick(renderers, side, seatUI, selectedId, confirmed) {
  const tag =
    side === "self"
      ? "newStyleSelectGenera_team4"
      : "newStyleSelectGenera_team5";
  const tagged = renderers.filter(
    (view) => textureName(view.selectTag) === tag,
  );
  const card = tagged.length === 1 ? tagged[0] : null;
  const portraitId = onScreen(seatUI) ? number(seatUI.GeneralID) : null;
  const taggedId = number(card?.GeneralID);
  const id = number(selectedId) ?? portraitId ?? taggedId;
  const flag = (value) =>
    value === true || value === 1
      ? true
      : value === false || value === 0
        ? false
        : null;
  const confirmations = [flag(confirmed), flag(seatUI?.isConfirm)].filter(
    (value) => value !== null,
  );
  return {
    selectedId: id,
    confirmed: confirmations.length
      ? confirmations.includes(true)
      : (taggedId !== null && taggedId === id && flag(card.Confirm) === true) ||
        (onScreen(seatUI) && seatUI.confirmTag?.visible === true),
    tagged: taggedId != null,
  };
}

function seatCandidates({
  renderers,
  seatUI,
  confirmed,
  self,
  shared,
  selectedId,
  previews,
}) {
  const candidates = panelCandidates(
    renderers,
    shared ? !confirmed : self && !confirmed,
    previews,
  );
  const selectedView = onScreen(seatUI) ? seatUI.generalUI : null;
  const chosen =
    (shared || confirmed) &&
    character(shared ? selectedId : onScreen(seatUI) && seatUI.GeneralID);
  if (!confirmed)
    return {
      candidates,
      renderers,
      selectedView,
      preview: shared && chosen ? chosen.id : null,
      lock: { state: "open", id: null },
    };
  if (!chosen)
    return {
      candidates: [],
      renderers,
      selectedView,
      lock: { state: "unresolved", id: null },
    };
  const slot = candidates.find(({ card }) => card.id === chosen.id);
  return {
    candidates: [
      {
        card: chosen,
        view: slot?.view,
        lockedView: shared ? null : selectedView,
      },
    ],
    renderers,
    selectedView,
    lock: { state: "locked", id: chosen.id },
  };
}

function readLayout(
  laya,
  document,
  windowNode,
  self,
  teammate,
  shared,
  tableScene,
) {
  try {
    const projection = createAvatarProjection(laya, document);
    if (!projection) return null;
    const cache = new Map();
    function rect(view, options) {
      if (!view) return null;
      try {
        if (options) return projection.project(view, options);
        if (!cache.has(view)) cache.set(view, projection.project(view));
        return cache.get(view);
      } catch {
        return null;
      }
    }
    const countdown = rect(windowNode.countDownUI);
    const reserved = [countdown].filter(Boolean);
    const orderMap = shared ? [rect(windowNode.orderView), rect(windowNode.orderTip)].find(
      r => r && r.x + r.width < projection.canvas.rect.x + projection.canvas.rect.width * .32 &&
        r.width >= projection.canvas.rect.width * .06 && r.height >= projection.canvas.rect.height * .06,
    ) : null;
    const renderers = [...new Set([...self.renderers, ...teammate.renderers])];
    for (const view of renderers)
      reserved.push(
        ...[
          rect(view.generalUI?.recommendTex),
          rect(view.generalUI?.recommendTag),
          rect(view.clientRecommendTag),
        ].filter(Boolean),
      );
    // Only static images may derive dimensions from their graphics. A seat
    // or avatar container would include the animated skin in getSelfBounds().
    const fixed = { fixedSize: true };
    const slot = { slot: true };
    const imageSlot = { slot: true, image: true };
    function rendererRect(view, allowBounds = true) {
      const general = view?.generalUI;
      const avatar = general?.generalSkinAvatar;
      return (
        rect(general?.optImg) ||
        (onScreen(avatar) && rect(avatar.contentSp, fixed)) ||
        rect(avatar, fixed) || rect(view, fixed) || (allowBounds && rect(view))
      );
    }
    function selectedRect(view) {
      const avatar = view?.generalSkinAvatar;
      return (
        (onScreen(avatar) && rect(avatar.contentSp, fixed)) ||
        rect(view?.optImg) ||
        rect(avatar, fixed)
      );
    }
    function anchors(candidates) {
      return candidates.flatMap(({ card, view, lockedView }) => {
        const bounds = selectedRect(lockedView) || rendererRect(view);
        return bounds ? [{ id: card.id, rect: bounds }] : [];
      });
    }
    const selfAnchors = anchors(self.candidates);
    const teammateAnchors = anchors(teammate.candidates);
    const sharedAnchors = shared ? anchors(panelCandidates(renderers, false)) : [];
    let rowControls;
    function readCenter() {
      const seatSlots = [windowNode.selfSeatUI, windowNode.partnerSeatUI];
      const canvas = projection.canvas.rect;
      function cardFace(ui, options) {
        const avatar = ui?.generalUI?.generalSkinAvatar;
        const image = options === slot ? imageSlot : undefined;
        return (
          ((options === slot || onScreen(avatar)) && rect(avatar?.contentSp, options)) ||
          rect(ui?.generalUI?.optImg, image) ||
          rect(ui?.generalUI?.generalBg, image) ||
          rect(avatar, options)
        );
      }
      function seatFrame(ui) {
        return (
          rect(ui?.bg, imageSlot) ||
          cardFace(ui, slot) ||
          rect(ui, slot)
        );
      }
      function cardRects(seat) {
        return seat.renderers.map((view) => rendererRect(view)).filter(Boolean);
      }
      function gapBetween(first, second, allowTouch = false) {
        if (!first.length || !second.length) return null;
        const sides = [first, second]
          .map((boxes) => ({
            left: Math.min(...boxes.map(({ x }) => x)),
            right: Math.max(...boxes.map(({ x, width }) => x + width)),
          }))
          .sort((a, b) => a.left - b.left);
        const left = sides[0].right;
        const width = sides[1].left - left;
        return width > 0 || (allowTouch && width === 0) ? { left, width } : null;
      }
      // Artwork containers have reliable declared dimensions even when the
      // outer seat Sprite is auto-sized or includes extra hit areas.
      let frames = seatSlots.map(seatFrame);
      const ownCards = shared
        ? renderers.map((view) => rendererRect(view)).filter(Boolean)
        : cardRects(self);
      const allyCards = shared ? ownCards : cardRects(teammate);
      const opening = (pair) => pair.every(Boolean) ? gapBetween([pair[0]], [pair[1]]) : null;
      let portraitGap = opening(frames);
      if (!portraitGap || portraitGap.width < 124) {
        // Some backgrounds include both the portrait and the wide nameplate.
        const faces = seatSlots.map((ui) => cardFace(ui, slot));
        const faceGap = opening(faces);
        if (faceGap && faceGap.width >= 124) {
          frames = faces;
          portraitGap = faceGap;
        } else {
          portraitGap = null;
        }
      }
      const row = shared ? ownCards : [...ownCards, ...allyCards];
      if (!row.length) return null;
      // On the shared screen a single horizontal row is enough to locate the
      // playfield, even if neither seat has a usable size during selection.
      const rowFallback = shared && !portraitGap;
      let gap = portraitGap;
      if (rowFallback) {
        const widths = row.map((card) => card.width).sort((a, b) => a - b);
        const unit = widths[Math.floor(widths.length / 2)];
        // The physical row is offset by several pixels on the 1630-wide
        // sample. Don't follow its outermost cards as they appear/disappear.
        const width = Math.round(Math.min(188, Math.max(124, unit * 1.75)));
        const mid = canvas.x + canvas.width / 2;
        gap = { left: mid - width / 2, width };
      }
      const unitX = canvas.width / (projection.canvas.width === 1630 ? 1630 : 1600);
      const unitY = canvas.height / (projection.canvas.height === 1032 ? 1032 : 900);
      const mid = canvas.x + canvas.width / 2;
      const standard = shared ? row.length >= 5 :
        ownCards.length >= 4 && allyCards.length >= 4 &&
        Math.max(...row.map(r => r.y)) - Math.min(...row.map(r => r.y)) > 120 * unitY;
      gap ??= gapBetween(ownCards, allyCards, true);
      if (!gap && standard) gap = { left: mid - 100 * unitX, width: 200 * unitX };
      if (!gap) return null;
      const x = gap.left + gap.width / 2;
      const rowTop = standard
        ? row.map(r => r.y).sort((a,b) => a-b)[Math.floor(row.length / 4)]
        : Math.min(...row.map(({ y }) => y));
      const top = portraitGap
        ? Math.min(...frames.map(({ y }) => y))
        : canvas.y + (rowTop - canvas.y) / 4;
      const bottom = rowFallback ? rowTop : portraitGap
        ? Math.max(rowTop, ...frames.map(({ y, height }) => y + height))
        : Math.max(...row.map(({ y, height }) => y + height));
      const seats = seatSlots.filter(onScreen);
      const portraits = seats
        .map((ui) => {
          if (!rowFallback)
            return cardFace(ui, fixed) || rect(ui.bg) || rect(ui, fixed);
          // An overlapping outer container is not a reliable card boundary.
          // Keep identifiable card faces and all controls as hard obstacles.
          const avatar = ui.generalUI?.generalSkinAvatar;
          return (onScreen(avatar) && rect(avatar.contentSp, fixed)) ||
            rect(ui.generalUI?.optImg) || rect(ui.generalUI?.generalBg);
        })
        .filter(Boolean);
      const textRect = (view) => rect(view, { text: true });
      const tableSeats = tableScene?.seatContainer?.seatUIs;
      const sideControls = Array.isArray(tableSeats)
        ? tableSeats
            .slice(0, 4)
            .filter(onScreen)
            .flatMap((ui) => [
              rect(ui.seatAvatar),
              rect(ui.otherTopManager?.playerNameBg),
              textRect(ui.otherTopManager?.playerNameTxt),
              textRect(ui.otherTopManager?.seatIndexText),
              rect(ui.otherTopManager?.peakGameTitleBg),
              rect(ui.otherTopManager?.peakGameTitleWord),
              textRect(ui.otherTopManager?.peakGameTitleText),
            ])
            .filter(Boolean)
        : [];
      const controls = [
        orderMap,
        rect(windowNode.orderTip),
        textRect(windowNode.tipTxt),
        textRect(windowNode.brotherDesc),
        ...seats.flatMap((ui) => [
          rect(ui.nameBg),
          textRect(ui.nameLabel),
          textRect(ui.seatNumTxt),
          rect(ui.officialTag),
          textRect(ui.bgLabel),
          rect(ui.confirmBtn),
          rect(ui.confirmTag),
          rect(ui.selectingTag),
          rect(ui.generalUI?.confirmBtn),
          rect(ui.generalUI?.confirmTag),
          rect(ui.generalUI?.recommendTag),
        ]),
      ];
      const ribbons = renderers.flatMap(view => [rect(view.selectTag), rect(view.brotherTag)]).filter(Boolean);
      // A selection sprite can include an invisible hit area below the card.
      // Keep the entire bounds for the ranking, but limit label clearance to
      // the visible row and the small overhang of the selected-card border.
      const rowBottom = Math.max(...row.map(r => r.y + r.height));
      const visibleRibbons = ribbons.map(r =>
        r.y < rowBottom && r.y + r.height > rowBottom + (rowBottom - rowTop) / 2
          ? { ...r, height: rowBottom - r.y + 4 } : r);
      if (shared) {
        reserved.push(...visibleRibbons);
        rowControls = [countdown, textRect(windowNode.tipTxt), ...visibleRibbons]
          .filter(r => r && r.height < (rowBottom - rowTop) * 1.5);
      }
      const protectedControls = [...controls.filter(Boolean), ...sideControls];
      if (shared) reserved.push(...protectedControls);
      const obstacles = [...new Set([
        ...portraits,
        ...row,
        ...ribbons,
        ...reserved,
        ...protectedControls,
      ])];
      // The shared playfield is 1600x900 inside a potentially letterboxed
      // canvas. Anchor both side panels to the card row, not the browser.
      // The 10-card and 7+7 layouts have fixed blank areas relative to the
      // first row. Scene-seat containers and effects can span that empty space.
      const rankBox = standard ? {
        x: mid + (shared ? 510 : 0) * unitX,
        y: rowTop - (shared ? 342 : 274) * unitY,
        width: (shared ? 224 : 200) * unitX,
        height: (shared ? 246 : 210) * unitY,
        limit: rowTop - 54 * unitY,
        controls: [countdown, ...seats.flatMap(ui => [
          rect(ui.confirmBtn), rect(ui.generalUI?.confirmBtn),
          rect(ui.nameBg), rect(ui.officialTag),
        ])].filter(r => r && r.height <= 130 * unitY && r.width <= 850 * unitX),
      } : null;
      const side = shared ? {
        map: orderMap || { x: mid - 730 * unitX, y: rowTop - 482 * unitY,
          width: 184 * unitX, height: 154 * unitY },
        right: { kind: "right", x: mid + 345 * unitX, width: 425 * unitX,
          y: Math.max(canvas.y + 8, rowTop - 475 * unitY),
          bottom: rowTop - 50 * unitY, top: rowTop - 395 * unitY },
      } : null;
      return {
        x,
        top,
        ...(rankBox ? { rankBox } : {}),
        ...(shared ? { side } : {
          portraitMidY: portraitGap
            ? frames.reduce((sum, r) => sum + r.y + r.height / 2, 0) / 2
            : canvas.y + (rowTop - canvas.y) * .42,
        }),
        ...(shared ? { anchor: rowFallback ? "shared-row" : "portraits" } : {}),
        regions: [
          {
            kind: "between-portraits",
            x: gap.left,
            y: canvas.y,
            width: gap.width,
            height: bottom - canvas.y,
          },
          // A narrow gap in the bottom row does not constrain the space above it.
          ...(!shared && !portraitGap && rowTop > canvas.y
            ? [{ kind: "above-candidates", x: canvas.x, y: canvas.y,
                width: canvas.width, height: rowTop - canvas.y }]
            : []),
        ],
        obstacles,
      };
    }
    const center = renderers.length ? readCenter() : null;
    return {
      canvas: projection.canvas,
      poolKind: shared ? "shared" : "split",
      self: selfAnchors,
      teammate: teammateAnchors,
      ...(shared ? { shared: sharedAnchors, rowControls } : {}),
      reserved,
      center,
    };
  } catch {
    return null;
  }
}

export function readLayaSelection(
  page,
  { sample = false, track = false, document, retainedSeat } = {},
) {
  try {
    const laya = page?.Laya;
    const stage = laya?.stage;
    if (!stage) return {};
    const {
      found: view,
      tableScene,
      visited,
      classes,
    } = inspectStage(stage, sample);
    if (!view)
      return sample
        ? { structure: { engine: "Laya", window: null, visited, classes } }
        : {};
    const { node, name } = view;
    const shared = name === sharedWindow;
    const [selfPanel, teammatePanel] = windows[name];
    const selfUI = node.selfSeatUI;
    const teammateUI = node.partnerSeatUI;
    const viewId = number(node.orderView?.FixedViewId);
    const sharedSeats = shared ? readSharedSeats(node, tableScene) : null;
    const previousSeat =
      sharedSeats &&
      !sharedSeats.conflict &&
      retainedSeat?.source === node &&
      isSeat(retainedSeat.selfSeat)
        ? retainedSeat.selfSeat
        : null;
    const observedSeat =
      sharedSeats?.source === "order-icon"
        ? (previousSeat ?? sharedSeats.selfSeat)
        : sharedSeats?.selfSeat;
    const selfSeat = shared
      ? (observedSeat ?? previousSeat)
      : (seatOf(selfUI) ?? (isSeat(viewId) ? viewId : null));
    // In this four-player layout the ally occupies the complementary
    // absolute seat. HappyTeamSeatUI.Seat is a write-only setter.
    const teammateSeat =
      seatOf(teammateUI) ??
      (shared && selfSeat !== null
        ? 5 - selfSeat
        : null);
    const paired =
      selfSeat !== null &&
      teammateSeat !== null &&
      selfSeat + teammateSeat === 5;
    const order =
      selfSeat === null
        ? null
        : selfSeat === 1 || selfSeat === 4
          ? "first"
          : "second";
    const mode = number(node.modeId ?? node.modeID);
    const modeId = modes.has(mode) ? mode : null;
    const selfRenderers = visibleRenderers(selfPanel && node[selfPanel]);
    const teammateRenderers = shared
      ? selfRenderers
      : !paired
        ? []
        : visibleRenderers(teammatePanel && node[teammatePanel]);
    const ownPick = shared
      ? sharedPick(
          selfRenderers,
          "self",
          selfUI,
          node.selfSelectGeneralID,
          node.selfConfirm,
        )
      : { confirmed: node.selfConfirm === true || selfUI?.isConfirm === true };
    const allyPick = shared
      ? sharedPick(
          selfRenderers,
          "teammate",
          teammateUI,
          node.partnerSelectGeneralID,
          node.partnerConfirm,
        )
      : {
          confirmed:
            paired &&
            (node.partnerConfirm === true || teammateUI?.isConfirm === true),
        };
    const previews = shared && !ownPick.confirmed && !allyPick.confirmed
      ? [ownPick, allyPick].map(pick => character(pick.selectedId)?.id).filter(Boolean)
      : [];
    const self = seatCandidates({
      renderers: selfRenderers,
      seatUI: selfUI,
      self: true,
      shared,
      previews,
      ...ownPick,
    });
    const teammate = seatCandidates({
      renderers: teammateRenderers,
      seatUI: (shared || paired) && teammateUI,
      shared,
      previews,
      ...allyPick,
    });
    if (shared) {
      // Keep explicit locks intact even if the client's views disagree.
      // The query can then return an empty result for an impossible pair.
      if (self.lock.state === "open")
        self.candidates = self.candidates.filter(
          ({ card }) => card.id !== teammate.lock.id,
        );
      if (teammate.lock.state === "open")
        teammate.candidates = teammate.candidates.filter(
          ({ card }) => card.id !== self.lock.id,
        );
    }
    const result = {
      selection: {
        active: true,
        modeId,
        modeName: windowModes[name] ?? manifest.modes[modeId] ?? "2v2 分将框",
        poolKind: shared ? "shared" : "split",
        phase: "selecting",
        order,
        selfSeat,
        teammateSeat: paired ? teammateSeat : null,
        self: self.candidates.map(({ card }) => card),
        teammate: teammate.candidates.map(({ card }) => card),
        ...(shared
          ? {
              shared: panelCandidates(selfRenderers, true, previews).map(
                ({ card }) => card,
              ),
              previews: {
                self: self.preview ?? null,
                teammate: teammate.preview ?? null,
              },
            }
          : {}),
      },
    };
    if (track) result.source = node;
    if (track || sample) {
      result.locks = { self: self.lock, teammate: teammate.lock };
    }
    if (document)
      result.layout = readLayout(
        laya,
        document,
        node,
        self,
        teammate,
        shared,
        tableScene,
      );
    if (sample)
      result.structure = {
        engine: "Laya",
        window: name,
        visited,
        classes,
        controls: {
          orderView: !!node.orderView,
          selfSeat: !!selfUI,
          teammateSeat: !!teammateUI,
          selfPanel: !!selfPanel && !!node[selfPanel],
          teammatePanel: !!teammatePanel && !!node[teammatePanel],
        },
        ...(shared
          ? {
              shared: {
                seatSource:
                  previousSeat &&
                  (!sharedSeats.source || sharedSeats.source === "order-icon")
                    ? "retained"
                    : sharedSeats.source,
                seatSignals: sharedSeats.observed,
                seatConflict: sharedSeats.conflict,
                actionTipVisible: onScreen(node.tipTxt),
                orderIconVisible: onScreen(node.orderTip),
                rendererCount: selfRenderers.length,
                mappedCandidateCount: result.selection.shared.length,
                selectionTags: {
                  self: ownPick.tagged,
                  teammate: allyPick.tagged,
                },
                projectionReady: Boolean(result.layout),
                ranking: {
                  anchor: result.layout?.center?.anchor ?? "unavailable",
                  width: result.layout?.center?.regions[0]?.width ?? 0,
                  height: result.layout?.center?.regions[0]?.height ?? 0,
                  cards: result.layout?.shared?.length ?? 0,
                },
              },
            }
          : {}),
      };
    return result;
  } catch {
    // Browser compartments or an engine upgrade can make a property unreadable.
    return sample
      ? { structure: { engine: "Laya", window: null, readFailed: true } }
      : {};
  }
}
