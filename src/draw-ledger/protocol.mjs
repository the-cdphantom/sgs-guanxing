import { period, publicName, recruitKeyRules } from "./catalog.mjs";
import { RESOURCE_BOX, TICKET_RECRUIT } from "./special-stats.mjs";

const topics = new Map(
  [
    [
      "CRespNaXianActivityOpen",
      ["recruit", "activityID", "drawType", "rewards"],
    ],
    ["CRespGeneralTicketOpen", ["general-ticket", null, 1, "items"]],
    [
      "CRespGeneralStarLookFor",
      ["general-star", "confID", "generalStarLookForType", "items"],
    ],
    ["CRespSkinActivityDraw", ["skin", "activityID", 1, "items", "confID"]],
    ["CRespSkinActivityDrawTen", ["skin", "activityID", 10, "items", "confID"]],
    [
      "CRespPrayForBlessings",
      ["pray", "confID", "prayForBlessingsType", "items"],
    ],
    ["CRespDrawActivity", ["wheel", "activityID", "drawType", "items"]],
    ["CRespDrawActivityNew", ["wheel-new", "activityID", "drawType", "items"]],
    [
      "CRespPhoenixDrawActivity",
      ["wheel-phoenix", "activityID", "drawType", "items"],
    ],
    ["CRespActivityOpenChest", ["chest", "activityID", "drawType", "rewards"]],
    [
      "CRespActivityOpenChestB",
      ["jade-box", "activityID", "openNum", "rewards"],
    ],
    ["CRespChestOpen", ["jade-box", "itemID", "num", "items"]],
  ].map(([name, spec]) => ["cmsg." + name, spec]),
);
const catalogTopic = "cmsg.CNotifyActivityList";
const readyTopic = "Bp_Loaded";
const keys = [catalogTopic, ...topics.keys()];

export const numberId = (n) => Number.isInteger(n) && n > 0 && n <= 2147483647;

export function projectDraw(topic, data) {
  const spec = topics.get(topic);
  // Empty, claim, failed, unknown and history responses do not count as draws.
  if (!spec || !data || (data.errCode ?? 0) !== 0) return null;
  const [defaultFamily, activityField, type, rewardsField, configField] = spec;
  const family =
    topic === "cmsg.CRespChestOpen" && data.itemID === RESOURCE_BOX
      ? "resource-box"
      : defaultFamily;
  const boxChannel =
    family === "jade-box" || family === "resource-box"
      ? activityField === "activityID"
        ? "activity"
        : "inventory"
      : null;
  const activityId = activityField ? data[activityField] : TICKET_RECRUIT,
    configId = configField ? data[configField] : activityId;
  const count = boxChannel
    ? data[type]
    : typeof type === "number"
      ? type
      : data[type] === 1
        ? 1
        : data[type] === 2
          ? 10
          : 0;
  const raw = data[rewardsField];
  if (
    !numberId(count) ||
    (boxChannel && count > 1000) ||
    !numberId(activityId) ||
    !numberId(configId) ||
    !Array.isArray(raw) ||
    (raw.length === 0 && family !== "general-ticket") ||
    raw.length > (boxChannel ? 2000 : 200)
  )
    return null;
  const items = [];
  for (const row of raw) {
    const id = row?.itemID,
      quantity = row?.num;
    if (!numberId(id) || !numberId(quantity)) return null;
    // DropItemPack: itemID/num are granted. replaceItemID/replaceItemNum
    // describe the original prize. The game's ShowGameItems2/mergeRewards
    // and OpenChestBObtainPropItem show that prize before animating the grant.
    const replacedId = row.replaceItemID,
      replacedQuantity = row.replaceItemNum;
    items.push({
      id,
      quantity,
      ...(numberId(replacedId) && numberId(replacedQuantity)
        ? { replacedId, replacedQuantity }
        : {}),
    });
  }
  return {
    family,
    activityId,
    configId,
    count,
    items,
    ...(boxChannel ? { boxChannel } : {}),
  };
}

function recruitPeriods(data) {
  const rows = data?.activityData;
  if (!Array.isArray(rows) || rows.length > 1000) return [];
  const out = [];
  for (const row of rows) {
    if (row?.activityConfigTyp !== 1 || !numberId(row.activityID)) continue;
    const json = row.activityContent;
    if (typeof json !== "string" || json.length > 100_000) continue;
    try {
      const cfg = JSON.parse(json);
      const dates = period(cfg.StartTimeStr, cfg.EndTimeStr);
      if (dates)
        out.push({
          activityId: row.activityID,
          ...dates,
          name: publicName(cfg.Name),
          keyRules: recruitKeyRules(cfg.DropGenerals),
        });
    } catch {
      /* An unrecognized public configuration is not a draw. */
    }
  }
  return out;
}

function isManager(target) {
  return (
    target?.constructor?.name === "WBMgr" &&
    typeof target.AddEventListener === "function" &&
    typeof target.RemoveEventListener === "function" &&
    typeof target.on === "function" &&
    typeof target.off === "function"
  );
}

// Locate the dispatcher on a known client event, then immediately switch to
// normal listeners for the approved topics. Never touch sockets or send paths.
export function observeGameDraws(
  win,
  page,
  { draw, status, unrecognized = () => {}, recruitCatalog = () => {} },
) {
  let stopped = false,
    manager,
    restore = () => {},
    timer;
  const caller = {},
    handlers = new Map(),
    recruits = new Map();
  const seen = new WeakSet(),
    payloads = new WeakSet();
  function receive(topic, event, replay) {
    if (
      stopped ||
      replay ||
      !event ||
      typeof event !== "object" ||
      seen.has(event)
    )
      return;
    const protocol = event.Protocol;
    if (!protocol || (protocol.errCode ?? 0) !== 0) return;
    const data = protocol.ProtoData;
    seen.add(event);
    if (!data || typeof data !== "object" || payloads.has(data)) return;
    payloads.add(data);
    if (topic === catalogTopic) {
      const periods = recruitPeriods(data);
      for (const row of periods) recruits.set(row.activityId, row);
      if (periods.length) recruitCatalog(periods);
      return;
    }
    if ((data.errCode ?? 0) !== 0) return;
    const value = projectDraw(topic, data);
    if (!value) {
      if (topics.get(topic)?.[0] === "jade-box" && data.itemID !== RESOURCE_BOX)
        return;
      unrecognized();
      return;
    }
    draw(
      value,
      value.family === "recruit" ? recruits.get(value.activityId) : null,
    );
  }
  function listen(target) {
    if (stopped || manager) return;
    manager = target;
    try {
      for (const topic of keys) {
        const fn = (event, replay) => {
          try {
            receive(topic, event, replay);
          } catch {
            /* Isolate game dispatch. */
          }
        };
        target.on(topic, caller, fn);
        handlers.set(topic, fn);
      }
      status("listening");
    } catch {
      removeListeners();
      status("unsupported");
    } finally {
      restore();
    }
  }
  function removeListeners() {
    for (const [topic, fn] of handlers) {
      try {
        manager?.off(topic, caller, fn);
      } catch {}
    }
    handlers.clear();
  }
  function discover() {
    if (stopped) return;
    try {
      const proto = page.Laya?.EventDispatcher?.prototype;
      if (!proto) return;
      win.clearInterval(timer);
      const original = Object.getOwnPropertyDescriptor(proto, "event");
      if (typeof original?.value !== "function") {
        status("unsupported");
        return;
      }
      function observe(topic, args) {
        let discovered;
        // Leave ordinary game events on the original path.
        if (
          !stopped &&
          !manager &&
          (topic === readyTopic || topic === catalogTopic || topics.has(topic))
        ) {
          try {
            if (isManager(this)) {
              discovered = this;
              if (topic !== readyTopic) {
                if (Array.isArray(args)) receive(topic, args[0], args[1]);
                else receive(topic, args);
              }
            }
          } catch {
            /* Always call the original method. */
          }
        }
        try {
          return Reflect.apply(original.value, this, arguments);
        } finally {
          // The first native dispatch sees the original listener list and
          // preserves its return value and exceptions.
          if (discovered) {
            try {
              listen(discovered);
            } catch {}
          }
        }
      }
      Object.defineProperty(proto, "event", { ...original, value: observe });
      restore = () => {
        if (Object.getOwnPropertyDescriptor(proto, "event")?.value === observe)
          Object.defineProperty(proto, "event", original);
      };
      status("waiting");
    } catch {
      status("unsupported");
    }
  }
  timer = win.setInterval(discover, 250);
  discover();
  return () => {
    stopped = true;
    win.clearInterval(timer);
    try {
      restore();
    } catch {}
    removeListeners();
    recruits.clear();
    manager = null;
  };
}
