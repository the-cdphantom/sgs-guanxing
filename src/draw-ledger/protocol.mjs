import { createGameEvents } from "../game-events.mjs";
import { period, publicName, recruitKeyRules, recruitPity } from "./catalog.mjs";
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
      const pity = recruitPity(cfg);
      if (dates)
        out.push({
          activityId: row.activityID,
          ...dates,
          name: publicName(cfg.Name),
          keyRules: recruitKeyRules(cfg.DropGenerals),
          ...(pity ? { pityThreshold: pity } : {}),
          ...(numberId(cfg.ConfID) ? { recruitConfigId: cfg.ConfID } : {}),
        });
    } catch {
      /* An unrecognized public configuration is not a draw. */
    }
  }
  return out;
}

export function observeGameDraws(
  win,
  page,
  { draw, status, unrecognized = () => {}, recruitCatalog = () => {}, events },
) {
  const own = !events;
  events ??= createGameEvents(win, page);
  let stopped = false;
  const recruits = new Map();
  const seen = new WeakSet(), payloads = new WeakSet();
  function receive(topic, event) {
    if (
      stopped ||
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
  const unsubscribe = events.subscribe(keys, receive, status);
  if (own) events.start();
  return () => {
    stopped = true;
    unsubscribe();
    if (own) events.destroy();
    recruits.clear();
  };
}
