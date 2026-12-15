import manifest from "../../assets/2v2/manifest.json" with { type: "json" };
import { readLayaSelection } from "./laya-selection.mjs";
import { observeDOM } from "../browser-access.mjs";

const knownModes = new Set(Object.keys(manifest.modes).map(Number));
const knownIds = new Set(manifest.publicGeneralIds);
const publicNames = new Set(manifest.publicGeneralNames);
const CARD_LIMIT = 64;

// Candidate DOM contract. Live selectors are calibrated with a selection-screen sample.
const ROOT = "[data-2v2-selection]";
const OBSERVED_ATTRS = [
  "data-2v2-selection",
  "data-mode-id",
  "data-phase",
  "data-team-order",
  "data-self-seat",
  "data-teammate-seat",
  "data-seat",
  "data-general-id",
  "data-general-name",
  "hidden",
  "disabled",
  "aria-disabled",
];

function integer(value) {
  return /^\d{1,8}$/.test(value || "") ? Number(value) : null;
}

function visible(element) {
  if (
    !element ||
    !element.getClientRects().length ||
    element.closest('[hidden], [aria-hidden="true"]')
  )
    return false;
  const style = element.ownerDocument.defaultView.getComputedStyle(element);
  return style.visibility === "visible" && style.opacity !== "0";
}

function seat(value) {
  const number = integer(value);
  return number >= 1 && number <= 4 ? number : null;
}

function candidates(root, position) {
  if (position === null) return [];
  const list = [
    ...root.querySelectorAll(
      '[data-seat="' + position + '"] [data-general-id]',
    ),
  ];
  const ids = new Set();
  const result = [];
  for (const card of list.slice(0, CARD_LIMIT)) {
    if (
      !visible(card) ||
      card.hasAttribute("disabled") ||
      card.getAttribute("aria-disabled") === "true"
    )
      continue;
    const id = integer(card.getAttribute("data-general-id"));
    if (!knownIds.has(id) || ids.has(id)) continue;
    ids.add(id);
    const name = card
      .getAttribute("data-general-name")
      ?.trim()
      .normalize("NFC");
    result.push({ id, name: publicNames.has(name) ? name : null });
  }
  return result;
}

function read(document) {
  const root = [...document.querySelectorAll(ROOT)].find(visible);
  const mode = integer(root?.getAttribute("data-mode-id"));
  if (
    !root ||
    !knownModes.has(mode) ||
    root.getAttribute("data-phase") !== "selecting"
  ) {
    return {
      active: false,
      modeId: null,
      modeName: null,
      poolKind: null,
      phase: null,
      order: null,
      selfSeat: null,
      teammateSeat: null,
      self: [],
      teammate: [],
    };
  }
  const order = root.getAttribute("data-team-order");
  const selfSeat = seat(root.getAttribute("data-self-seat"));
  const teammateSeat = seat(root.getAttribute("data-teammate-seat"));
  const distinctPositions =
    selfSeat !== null &&
    teammateSeat !== null &&
    selfSeat % 2 !== teammateSeat % 2;
  return {
    active: true,
    modeId: mode,
    modeName: manifest.modes[mode],
    poolKind: "split",
    phase: "selecting",
    order: order === "first" || order === "second" ? order : null,
    selfSeat,
    teammateSeat: distinctPositions ? teammateSeat : null,
    self: candidates(root, selfSeat),
    teammate: distinctPositions ? candidates(root, teammateSeat) : [],
  };
}

export function selectionReadiness(selection) {
  if (!selection.active) return "inactive";
  if (!selection.order || !selection.selfSeat || !selection.teammateSeat)
    return "missing-seats";
  if (
    Object.values(selection.locks ?? {}).some(
      ({ state }) => state === "unresolved",
    )
  )
    return "unresolved-lock";
  if (!selection.self.length || !selection.teammate.length)
    return "missing-candidates";
  return "ready";
}

export function createSelectionAdapter(document, page = document.defaultView) {
  const win = document.defaultView;
  const subscriptions = new Set();
  const layoutSubscriptions = new Set();
  let serial = null,
    layoutSerial = null,
    source = null,
    retainedSeat = null,
    round = 0,
    revision = 0,
    current,
    layout,
    lastDelivered,
    lastLayout,
    frame = null,
    observer,
    layaTimer;

  function snapshot(withLayout = false) {
    const runtime = readLayaSelection(page, {
      track: true,
      document: withLayout ? document : undefined,
      retainedSeat,
    });
    const selection = runtime.selection ?? read(document);
    const nextSource = selection.active ? (runtime.source ?? document) : null;
    if (nextSource !== source) {
      source = nextSource;
      if (source) round++;
    }
    retainedSeat =
      selection.poolKind === "shared" && selection.selfSeat !== null
        ? { source, selfSeat: selection.selfSeat }
        : null;
    const next = { ...selection, round, locks: runtime.locks ?? null };
    next.readiness = selectionReadiness(next);
    const serialized = JSON.stringify(next);
    if (serialized !== serial) {
      serial = serialized;
      current = { ...next, revision: ++revision };
    }
    if (withLayout) {
      const nextLayout = runtime.layout
        ? { ...runtime.layout, round, revision }
        : null;
      const serializedLayout = JSON.stringify(nextLayout);
      if (serializedLayout !== layoutSerial) {
        layoutSerial = serializedLayout;
        layout = nextLayout;
      }
    }
    return current;
  }

  function changed() {
    if (frame !== null || document.hidden) return;
    frame = win.requestAnimationFrame(() => {
      frame = null;
      const next = snapshot(layoutSubscriptions.size > 0);
      if (next !== lastDelivered) {
        lastDelivered = next;
        for (const listener of subscriptions) listener(next);
      }
      if (layoutSubscriptions.size > 0 && layout !== lastLayout) {
        lastLayout = layout;
        for (const listener of layoutSubscriptions) listener(layout);
      }
    });
  }

  function observe() {
    if (layaTimer != null) return;
    observer = observeDOM(win, (mutations) => {
      if (
        mutations.some(
          (mutation) =>
            mutation.target.closest?.(ROOT) ||
            [...mutation.addedNodes, ...mutation.removedNodes].some(
              (node) => node.matches?.(ROOT) || node.querySelector?.(ROOT),
            ),
        )
      )
        changed();
    }, document.documentElement, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: OBSERVED_ATTRS,
    });
    layaTimer = win.setInterval(changed, 500);
    document.addEventListener("visibilitychange", changed);
    document.addEventListener("fullscreenchange", changed);
    win.addEventListener("resize", changed, { passive: true });
    win.addEventListener("scroll", changed, { passive: true, capture: true });
  }

  function disconnect() {
    observer?.disconnect();
    observer = null;
    win.clearInterval(layaTimer);
    layaTimer = null;
    if (frame !== null) win.cancelAnimationFrame(frame);
    frame = null;
    source = null;
    retainedSeat = null;
    document.removeEventListener("visibilitychange", changed);
    document.removeEventListener("fullscreenchange", changed);
    win.removeEventListener("resize", changed);
    win.removeEventListener("scroll", changed, true);
  }

  return {
    snapshot: () => snapshot(),
    captureSample: () => captureSelectionSample(document, page, retainedSeat),
    subscribe(listener) {
      subscriptions.add(listener);
      observe();
      const initial = snapshot();
      if (subscriptions.size === 1) lastDelivered = initial;
      listener(initial);
      return () => {
        subscriptions.delete(listener);
        if (!subscriptions.size && !layoutSubscriptions.size) disconnect();
      };
    },
    subscribeLayout(listener) {
      layoutSubscriptions.add(listener);
      observe();
      snapshot(true);
      if (layoutSubscriptions.size === 1) lastLayout = layout;
      listener(layout);
      return () => {
        layoutSubscriptions.delete(listener);
        if (!subscriptions.size && !layoutSubscriptions.size) disconnect();
      };
    },
    destroy() {
      disconnect();
      subscriptions.clear();
      layoutSubscriptions.clear();
    },
  };
}

export function captureSelectionSample(
  document,
  page = document.defaultView,
  retainedSeat,
) {
  const runtime = readLayaSelection(page, {
    sample: true,
    document,
    retainedSeat,
  });
  const selection = runtime.selection ?? read(document);
  const lockedSelection = { ...selection, locks: runtime.locks ?? null };
  const readiness = selectionReadiness(lockedSelection);
  const fitting = (selector) =>
    [...document.querySelectorAll(selector)]
      .filter(visible)
      .slice(0, CARD_LIMIT);
  const canvas = fitting("canvas")
    .slice(0, 8)
    .map((element) => ({
      width: Math.min(element.width, 10000),
      height: Math.min(element.height, 10000),
    }));
  return {
    schema: 1,
    status: readiness === "ready" ? "selection-matched" : "structure-only",
    selection: selection.active
      ? selection.poolKind === "shared"
        ? { ...lockedSelection, readiness }
        : selection
      : null,
    structure: {
      canvas,
      selectionControls: fitting(ROOT).length,
      seatControls: fitting("[data-seat]").length,
      generalControls: fitting("[data-general-id]").length,
      listboxes: fitting('[role="listbox"]').length,
      dialogs: fitting('[role="dialog"]').length,
      ...(runtime.structure ? { runtime: runtime.structure } : {}),
      ...(runtime.layout
        ? {
            avatarLayout: {
              canvas: runtime.layout.canvas,
              self: runtime.layout.self,
              teammate: runtime.layout.teammate,
              ...(runtime.layout.shared
                ? { shared: runtime.layout.shared }
                : {}),
            },
          }
        : {}),
    },
  };
}
