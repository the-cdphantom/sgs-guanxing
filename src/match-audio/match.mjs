// GeneralCards.Character, corroborated by GameItemConfig.ItemConf (4025610).
export const MING_ZHAO_YUN = 2561;
const START = "GAME_START_TURN";
const END = "GAME_OVER_EVENT";
const FIRST_TURN_ANIMATION = "START_FIRST_TURN_NOTIFY";
const MING_ENTRANCE = "logicmsg.CGeneralSkinEnterBattleEventNotify";
const MING_ENTRANCE_FINISH =
  "logicmsg.CGeneralSkinEnterBattleEventFinishNotify";
const OPENING_MS = 8000;
const DEBUT_WAIT_MS = 20000;
const DEBUT_ASSET =
  /(?:^|\/)(?:1256101|625610[1-4])\/dengchang\.skel(?:[?#]|$)/;
const visible = (node) => node && !node.destroyed && node.visible !== false;

function sceneParts(stage) {
  if (!stage) return {};
  const queue = [stage];
  const seen = new Set();
  let manager = null;
  let topLayer = null;
  for (let index = 0; index < queue.length; index++) {
    const node = queue[index];
    if (!visible(node) || seen.has(node)) continue;
    seen.add(node);
    if (node.constructor?.name === "TableGameScene") {
      if (
        node.sceneIsActivate === false ||
        node.isInAnimateOut === true ||
        node.replayOptBar ||
        node.matchReplayOptBar
      )
        continue;
      const candidate = node.Manager;
      if (candidate && manager) return {};
      manager = candidate ?? manager;
      continue;
    }
    if (node.constructor?.name === "TopUILayer") topLayer = node;
    if (typeof node.getChildAt !== "function") continue;
    const count = Math.min(node.numChildren || 0, 100, 600 - queue.length);
    for (let child = 0; child < count; child++)
      queue.push(node.getChildAt(child));
  }
  return { manager, topLayer };
}

const isTarget = (seat) =>
  seat?.GeneralId === MING_ZHAO_YUN || seat?.General2Id === MING_ZHAO_YUN;

function isDebuting(layer, manager) {
  const effect = layer?.mingEnterEff;
  const seatId = layer?.mingGeneralEffectOrder?.[layer.mingEffPlayIndex - 1];
  return (
    Number.isInteger(seatId) &&
    seatId >= 0 &&
    seatId < 8 &&
    isTarget(manager.Seats?.[seatId]) &&
    Boolean(
      effect &&
        visible(effect) &&
        effect._isStop === false &&
        effect._pause === false &&
        DEBUT_ASSET.test(effect.animateUrl ?? ""),
    )
  );
}

export function readMatchCue(manager) {
  const self = manager?.SelfSeat;
  if (!self?.IsSelf || !self.IsFull || !Array.isArray(manager.Seats))
    return null;
  const seats = manager.Seats.slice(0, 8).filter(
    (seat) => seat?.IsFull && !seat.IsHide,
  );
  const targets = seats.filter(isTarget);
  let side = null;
  if (targets.length) {
    // Four occupied absolute seats identify the 2v2 table format. Figures
    // in identity games are hidden, so only the 3-seat landlord format uses them.
    const viewIds = new Set(seats.map(({ FixedViewId }) => FixedViewId));
    const twoVTwo =
      seats.length === 4 && [1, 2, 3, 4].every((id) => viewIds.has(id));
    const landlord =
      seats.length === 3 &&
      seats.filter(({ Figure }) => Figure === 1).length === 1 &&
      seats.filter(({ Figure }) => Figure === 3).length === 2;
    const friendly = targets.some(
      (seat) =>
        seat === self ||
        (twoVTwo
          ? seat.FixedViewId + self.FixedViewId === 5
          : landlord
            ? seat.Figure === self.Figure
            : true),
    );
    side = friendly ? "friendly" : "enemy";
  }
  return {
    self,
    side,
    revealed: seats.length > 1 && seats.every(({ GeneralId }) => GeneralId > 0),
  };
}

export function observeMatchAudio({
  win,
  page = win,
  start,
  stop,
  now = Date.now,
}) {
  const caller = {};
  let manager = null,
    seat = null,
    openingAt = null,
    handled = false;
  let wasPlaying = false;
  let ended = false;
  const bindings = [];
  let waitingForDebut = false;
  let debutTimer = null;

  function stopWaitingForDebut() {
    waitingForDebut = false;
    if (debutTimer !== null) win.clearInterval(debutTimer);
    debutTimer = null;
  }

  function finish() {
    const started = openingAt !== null;
    stopWaitingForDebut();
    openingAt = null;
    handled = true;
    ended = true;
    if (started) stop();
  }

  function inspectOpening(atDebut = false) {
    if (handled || openingAt === null) return;
    const match = readMatchCue(manager);
    const expired = now() - openingAt >= OPENING_MS;
    if (!atDebut && !expired && (waitingForDebut || !match?.revealed)) return;
    if (atDebut && !match?.side) return;
    handled = true;
    stopWaitingForDebut();
    if (match?.side) start(match.side);
  }

  function firstTurn() {
    if (handled || manager?.IsGameOver || seat?.Runaway) return;
    openingAt ??= now();
    inspectOpening();
  }

  function detectDebut() {
    const parts = sceneParts(page?.Laya?.stage);
    if (
      !manager ||
      manager !== parts.manager ||
      handled ||
      manager.IsGameOver ||
      (manager.GameStartPlay && manager.GameTurn > 1) ||
      seat?.Runaway ||
      !isDebuting(parts.topLayer, manager)
    )
      return;
    openingAt ??= now();
    inspectOpening(true);
  }

  function onEntrance(event, replay) {
    try {
      if (replay || handled || manager?.IsGameOver || seat?.Runaway) return;
      const protocol = event?.Protocol;
      const order = protocol?.ProtoData?.playSkinAnimationSeatid;
      if (
        (protocol?.errCode ?? 0) !== 0 ||
        !Array.isArray(order) ||
        !order.length ||
        order.length > 8 ||
        !order.some(
          (index) =>
            Number.isInteger(index) &&
            index >= 0 &&
            index < 8 &&
            isTarget(manager.Seats?.[index]),
        )
      )
        return;
      waitingForDebut = true;
      // The client's own WBMgr listener starts each preloaded effect in its
      // server order, so wait for this general's effect rather than the queue head.
      detectDebut();
      if (!handled && debutTimer === null) {
        const requestedAt = now();
        debutTimer = win.setInterval(() => {
          try {
            detectDebut();
          } catch {}
          if (!handled && now() - requestedAt >= DEBUT_WAIT_MS)
            stopWaitingForDebut();
        }, 32);
      }
    } catch {}
  }

  function onEntranceFinished(event, replay) {
    if (replay || (event?.Protocol?.errCode ?? 0) !== 0) return;
    stopWaitingForDebut();
    if (openingAt !== null && !manager?.IsGameOver) inspectOpening();
  }

  function unbind() {
    for (const binding of bindings.splice(0)) {
      binding.active = false;
      try {
        binding.target.off(binding.event, caller, binding.fn);
      } catch {}
    }
    try { finish(); } catch {}
    manager = seat = null;
  }

  function listen(target, event, handler) {
    if (!target?.on || !target?.off) return;
    const binding = { target, event, active: true };
    binding.fn = (...args) => {
      if (!binding.active) return;
      try { handler(...args); } catch {
        // Never propagate a plugin failure into Laya's synchronous dispatch.
      }
    };
    bindings.push(binding);
    target.on(event, caller, binding.fn);
  }

  function bind(next) {
    unbind();
    manager = next;
    seat = next?.SelfSeat;
    handled = false;
    wasPlaying = false;
    ended = false;
    const proxy = next?.proxy;
    listen(next, START, firstTurn);
    listen(next, FIRST_TURN_ANIMATION, firstTurn);
    listen(next, END, finish);
    listen(proxy, MING_ENTRANCE, onEntrance);
    listen(proxy, MING_ENTRANCE_FINISH, onEntranceFinished);
  }

  function poll() {
    try {
      const { manager: next = null, topLayer } = sceneParts(page?.Laya?.stage);
      if (manager !== next) bind(next);
      if (!manager) return;
      const playing = manager.GameStartPlay === true;
      if (seat !== manager.SelfSeat) {
        finish();
        seat = manager.SelfSeat;
        handled = playing;
      }
      if (!playing && wasPlaying) {
        finish();
      }
      if (!playing && ended && !manager.IsGameOver && !seat?.Runaway) {
        handled = false;
        ended = false;
      }
      if (manager.IsGameOver || seat?.Runaway === true) finish();
      else {
        if (
          !handled &&
          (!playing || manager.GameTurn === 1) &&
          isDebuting(topLayer, manager)
        ) {
          openingAt ??= now();
          inspectOpening(true);
        }
        // A late observer may attach around the first turn. Never start from
        // a later turn or from the selection screen.
        if (playing && !wasPlaying && manager.GameTurn === 1) firstTurn();
        if (openingAt !== null && !handled) inspectOpening();
      }
      wasPlaying = playing;
    } catch {
      // Client teardown can invalidate wrappers before the next tick.
      unbind();
    }
  }

  const timer = win.setInterval(poll, 250);
  poll();
  return () => {
    win.clearInterval(timer);
    unbind();
  };
}
