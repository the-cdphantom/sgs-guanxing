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

function panelCandidates(renderers, selectable) {
  const result = new Map();
  for (const item of renderers) {
    if (selectable && (item.CanSelect === false || item.isBan === true))
      continue;
    const card = character(
      item.CharacterId ??
        item.Card?.CardId ??
        item.GeneralCard?.CardId ??
        item.GeneralID,
    );
    if (card) result.set(card.id, { card, view: item });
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
}) {
  const candidates = panelCandidates(
    renderers,
    shared ? !confirmed : self && !confirmed,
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
    function rect(view) {
      if (!view) return null;
      try {
        if (!cache.has(view)) cache.set(view, projection.project(view));
        return cache.get(view);
      } catch {
        return null;
      }
    }
    const reserved = [rect(windowNode.countDownUI)].filter(Boolean);
    const renderers = [...new Set([...self.renderers, ...teammate.renderers])];
    for (const view of renderers)
      reserved.push(
        ...[
          rect(view.generalUI?.recommendTex),
          rect(view.generalUI?.recommendTag),
          rect(view.clientRecommendTag),
        ].filter(Boolean),
      );
    function rendererRect(view) {
      const general = view?.generalUI;
      return (
        rect(general?.optImg) || rect(general?.generalSkinAvatar) || rect(view)
      );
    }
    function selectedRect(view) {
      return rect(view?.generalSkinAvatar) || rect(view?.optImg);
    }
    function anchors(candidates) {
      return candidates.flatMap(({ card, view, lockedView }) => {
        const bounds = selectedRect(lockedView) || rendererRect(view);
        return bounds ? [{ id: card.id, rect: bounds }] : [];
      });
    }
    function occupied(seat) {
      const cards = seat.renderers.map(rendererRect).filter(Boolean);
      const selected = selectedRect(seat.selectedView);
      if (selected) cards.push(selected);
      return cards;
    }
    const selfAnchors = anchors(self.candidates);
    const teammateAnchors = anchors(teammate.candidates);
    if (shared) {
      const seats = [windowNode.selfSeatUI, windowNode.partnerSeatUI];
      const portraits = seats
        .map((ui) => selectedRect(ui?.generalUI) || rect(ui))
        .filter(Boolean)
        .sort((a, b) => a.x - b.x);
      const [left, right] = portraits;
      const canvas = projection.canvas.rect;
      const gap = left && right && left.x + left.width < right.x;
      const identity = seats.flatMap((ui) => [
        ui?.nameBg,
        ui?.nameLabel,
        ui?.seatNumTxt,
        ui?.officialTag,
      ]);
      const tableSeats = tableScene?.seatContainer?.seatUIs;
      const sideControls = Array.isArray(tableSeats)
        ? tableSeats
            .slice(0, 4)
            .flatMap((ui) => [
              ui?.seatAvatar,
              ui?.otherTopManager?.playerNameBg,
              ui?.otherTopManager?.playerNameTxt,
              ui?.otherTopManager?.seatIndexText,
              ui?.otherTopManager?.peakGameTitleBg,
              ui?.otherTopManager?.peakGameTitleWord,
            ])
        : [];
      const identityRects = identity.map(rect).filter(Boolean);
      const row = renderers.map(rendererRect).filter(Boolean);
      const regions = [];
      const lane = (x, y, width, height) => {
        if (
          width > 0 &&
          height > 0 &&
          [x, y, width, height].every(Number.isFinite)
        )
          regions.push({ x, y, width, height });
      };
      const foot = Math.max(
        ...portraits.concat(identityRects).map(({ y, height }) => y + height),
      );
      const rowTop = Math.min(...row.map(({ y }) => y));
      const portraitMidY = gap
        ? (Math.max(left.y, right.y) +
            Math.min(left.y + left.height, right.y + right.height)) / 2
        : null;
      if (gap && row.length) {
        const top = canvas.y + 34;
        lane(
          left.x + left.width,
          top,
          right.x - left.x - left.width,
          rowTop - top,
        );
      }
      if (portraits.length && row.length)
        lane(
          canvas.x + canvas.width * 0.2,
          foot,
          canvas.width * 0.6,
          rowTop - foot,
        );
      if (row.length) {
        const rowBottom = Math.max(...row.map(({ y, height }) => y + height));
        const actionTop = Math.min(
          ...[rect(windowNode.tipTxt), rect(windowNode.countDownUI)]
            .filter((item) => item && item.y >= rowBottom)
            .map(({ y }) => y),
        );
        lane(
          canvas.x + canvas.width * 0.15,
          rowBottom,
          canvas.width * 0.7,
          actionTop - rowBottom,
        );
      }
      const controls = [
        windowNode.orderTip,
        windowNode.tipTxt,
        windowNode.brotherDesc,
        windowNode.selfSeatUI?.confirmBtn,
        windowNode.selfSeatUI?.confirmTag,
        windowNode.partnerSeatUI?.confirmTag,
        ...renderers.flatMap((view) => [view.selectTag, view.brotherTag]),
      ];
      reserved.push(
        ...identityRects,
        ...controls.concat(sideControls).map(rect).filter(Boolean),
      );
      return {
        canvas: projection.canvas,
        poolKind: "shared",
        self: selfAnchors,
        teammate: teammateAnchors,
        shared: anchors(panelCandidates(renderers, false)),
        reserved,
        center: renderers.length
          ? {
              x: gap
                ? (left.x + left.width + right.x) / 2
                : canvas.x + canvas.width / 2,
              regions,
              portraitMidY,
              obstacles: [
                ...new Set([
                  ...portraits,
                  ...seats.map(rect).filter(Boolean),
                  ...row,
                  ...reserved,
                ]),
              ],
            }
          : null,
      };
    }
    const sides = [occupied(self), occupied(teammate)];
    let center = null;
    if (sides.every((side) => side.length)) {
      const ranges = sides
        .map((side) => ({
          min: Math.min(...side.map(({ x }) => x)),
          max: Math.max(...side.map(({ x, width }) => x + width)),
        }))
        .sort((a, b) => a.min - b.min);
      const left = ranges[0].max;
      const right = ranges[1].min;
      if (left < right) {
        center = {
          x: (left + right) / 2,
          obstacles: [...new Set([...sides.flat(), ...reserved])],
        };
      }
    }
    return {
      canvas: projection.canvas,
      poolKind: "split",
      self: selfAnchors,
      teammate: teammateAnchors,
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
      (shared && selfSeat !== null && onScreen(teammateUI)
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
    const self = seatCandidates({
      renderers: selfRenderers,
      seatUI: selfUI,
      self: true,
      shared,
      ...ownPick,
    });
    const teammate = seatCandidates({
      renderers: teammateRenderers,
      seatUI: (shared || paired) && teammateUI,
      shared,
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
              shared: panelCandidates(selfRenderers, true).map(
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
