import { isDefaultDrawKey, usesPoolKeyRules } from "./key-rules.mjs";
import { buildItemArt } from "../item-art.mjs";
import {
  GENERAL_TOKEN,
  hasRewardConversion,
  isGeneralRecruitPool,
  RESOURCE_BOX,
} from "./special-stats.mjs";

const maxId = 2147483647;
const allowedId = (n) => Number.isInteger(n) && n > 0 && n <= maxId;
const rows = (tables, file, list) =>
  Array.isArray(tables?.[file]?.[list]) ? tables[file][list] : [];
export const FAMILIES = Object.freeze({
  "jade-box": "宝玉盒子",
  recruit: "招贤纳士",
  "general-ticket": "武将招募",
  "resource-box": "三国资源宝箱",
  "general-star": "将星寻访",
  skin: "锦绣霓裳",
  pray: "祈福",
  wheel: "活动转盘",
  "wheel-new": "活动夺宝",
  "wheel-phoenix": "凤凰夺宝",
  chest: "活动开箱",
});
const JADE = 760770;
const JADE_FRAGMENT = 761550;

export function publicName(value) {
  return typeof value === "string" && value.length <= 256
    ? value
        .replace(/<[^>]*>/g, "")
        .replace(/[\p{Cc}\p{Cf}]/gu, "")
        .trim()
        .slice(0, 80)
    : "";
}

function chinaEpoch(value) {
  if (typeof value !== "string") return null;
  const m =
    /^(20\d{2}|21\d{2}|22\d{2})-(\d{1,2})-(\d{1,2})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(
      value.trim(),
    );
  if (!m) return null;
  const [year, month, day, h, min, sec = 0] = m
    .slice(1)
    .map((s) => (s === undefined ? 0 : +s));
  const utc = Date.UTC(year, month - 1, day, h, min, sec);
  const check = new Date(utc);
  return check.getUTCMonth() === month - 1 &&
    check.getUTCDate() === day &&
    h < 24 &&
    min < 60 &&
    sec < 60
    ? utc - 8 * 3600000
    : null;
}

export function period(from, until) {
  const start = chinaEpoch(from),
    end = chinaEpoch(until);
  return start !== null && end !== null && end > start ? { start, end } : null;
}

// The public preview table keeps drop IDs and nested group IDs separate.
function previewDrops(tables) {
  const file = "ItemPreviewConfig.sgs";
  const drops = new Map(
    rows(tables, file, "DropConf").map((r) => [r.DropID, r.DropGroupID]),
  );
  const names = new Map(
    rows(tables, file, "DropGroupConf").map((r) => [
      r.DropGroupID,
      r.DropGroupName,
    ]),
  );
  const groups = new Map();
  for (const r of rows(tables, file, "DropItemConf")) {
    if (!groups.has(r.DropGroupID)) groups.set(r.DropGroupID, []);
    groups.get(r.DropGroupID).push(r);
  }
  function paths(ids, wantedGroup) {
    const idsFound = new Set(),
      seen = new Set();
    function walk(group, selected, depth) {
      if (!allowedId(group) || depth > 8) return;
      selected ||= names.get(group) === wantedGroup;
      const key = group + ":" + selected;
      if (seen.has(key)) return;
      seen.add(key);
      for (const r of groups.get(group) ?? []) {
        if (r.DropItemType === 2) walk(r.DropItemID, selected, depth + 1);
        if (selected && r.DropItemType === 1 && allowedId(r.DropItemID))
          idsFound.add(r.DropItemID);
      }
    }
    for (const id of ids)
      for (const group of drops.get(id) ?? []) walk(group, !wantedGroup, 0);
    return idsFound;
  }
  return paths;
}

export function recruitKeyRules(dropGenerals) {
  // Independent pools list the main item here; the other two are in claim options.
  // The client uses item IDs here, not GeneralID or the milestone claim list.
  if (
    !Array.isArray(dropGenerals) ||
    ![1, 5, 14, 15].includes(dropGenerals.length) ||
    !dropGenerals.every(allowedId) ||
    new Set(dropGenerals).size !== dropGenerals.length
  )
    return null;
  return { prizes: [...dropGenerals] };
}

export function recruitPity(row) {
  const direct = row?.ChooseRewardLoopNum;
  if (direct === 100 || direct === 120) return direct;
  if (direct != null) return null;
  const rewards = row?.LoopChooseRewards;
  const count = rewards?.[0]?.OpenTimes;
  return (count === 100 || count === 120) &&
    Array.isArray(rewards) && rewards.every(item => item?.OpenTimes === count)
    ? count : null;
}

export function buildDrawCatalog(tables) {
  const pools = {},
    items = {};
  const itemRows = new Map();
  for (const r of rows(tables, "GameItemConfig.sgs", "ItemConf")) {
    if (!allowedId(r?.ItemID)) continue;
    itemRows.set(r.ItemID, r);
    const name = publicName(r.ItemName);
    if (name) items[r.ItemID] = [name, [4, 5, 235].includes(r.ItemType)];
  }
  const drops = previewDrops(tables);
  const skin = (id) => itemRows.get(id)?.ItemType === 5;
  const add = (
    family,
    activityId,
    configId,
    row,
    name,
    keyRules = null,
    extra = {},
  ) => {
    if (!allowedId(activityId) || !allowedId(configId)) return;
    const dates = period(row?.StartTimeStr, row?.EndTimeStr);
    if (!dates) return;
    const key = poolIdentity({ family, activityId, configId });
    (pools[key] ??= []).push({
      ...dates,
      name: publicName(name),
      ...(usesPoolKeyRules(family) ? { keyRules } : {}),
      ...extra,
    });
  };
  const skinPeriods = new Map();
  for (const r of rows(tables, "TaskConfig.sgs", "TaskActivityTimeConf"))
    if (r?.ActivityTaskTimeType === 4 && r.Param === 2)
      skinPeriods.set(r.ConfID, r);
  for (const r of rows(
    tables,
    "SkinDrawActivityConfig.sgs",
    "SkinDrawActivityConf",
  ))
    if (r)
      add(
        "skin",
        r.SkinDrawActivityID,
        r.ConfID,
        skinPeriods.get(r.SkinDrawActivityID),
        r.SkinName,
        skin(r.SkinItemID)
          ? { prizes: r.BigPrizeItemID === r.SkinItemID ? [r.SkinItemID] : [] }
          : null,
      );
  for (const r of rows(tables, "GamePrayConfig.sgs", "PrayForBlessingsConf")) {
    if (!r) continue;
    const consume = Array.isArray(r.ConsumeConf) ? r.ConsumeConf : [];
    const preview = Array.isArray(r.PreviewDropItems) ? r.PreviewDropItems : [];
    const prizes = [
      ...drops(
        [...preview, ...consume.flatMap((x) => [x?.DropID, x?.FreeDropID])],
        "祈福-祈福武将库",
      ),
    ].filter((id) => [4, 235].includes(itemRows.get(id)?.ItemType));
    const loveKnotId =
      publicName(itemRows.get(r.LoveKnotID)?.ItemName) === "同心结"
        ? r.LoveKnotID
        : null;
    add(
      "pray",
      r.ConfID,
      r.ConfID,
      r,
      r.Name,
      prizes.length || loveKnotId
        ? { prizes, ...(loveKnotId ? { loveKnotId } : {}) }
        : null,
    );
  }
  for (const r of rows(
    tables,
    "GameStarRecruitConfig.sgs",
    "GeneralStarLookForConf",
  ))
    if (r) add("general-star", r.ConfID, r.ConfID, r, r.Name);
  const drawTabs = rows(
    tables,
    "HolidayActivityConfig.sgs",
    "HolidaySecondTabConf",
  ).filter(
    (tab) =>
      tab?.ActivityType === 33 &&
      Array.isArray(tab.ActParam) &&
      allowedId(tab.ActParam[0]),
  );
  function wheelRules(family, r, title) {
    const dropIds = [
      ...(Array.isArray(r.DropInfo) ? r.DropInfo.map((x) => x?.DropID) : []),
      r.SingleSpecialDropID,
      r.TenSpecialDropID,
    ];
    const reachable = drops(dropIds);
    const returnTab = /(返场|復刻|复刻|夺宝特惠)/.test(title);
    const boxes = [...reachable].filter((id) => {
      const item = itemRows.get(id);
      const name = publicName(item?.ItemName);
      const prize =
        Array.isArray(r.AccumulateConsumeReward) &&
        r.AccumulateConsumeReward.some((entry) => entry?.ItemID === id);
      return (
        item?.ItemType === 3 &&
        (((returnTab || prize) && /传说(?:皮肤)?自选(?:宝箱|箱)$/.test(name)) ||
          (name === "夺宝特惠自选宝箱" && prize))
      );
    });
    if (returnTab) return boxes.length === 1 ? { prizes: boxes } : null;
    const candidates = [
      ...new Set([r.OwnItemID, r.BigPrizeItemID].filter(skin)),
    ];
    const found = candidates.filter((id) => reachable.has(id));
    if (found.length === 1) return { prizes: found };
    if (!found.length && boxes.length === 1) return { prizes: boxes };
    // Modern wheels may use OwnItemID as box artwork; never infer drops from display art.
    if (family !== "wheel-new" && !reachable.size && skin(r.BigPrizeItemID))
      return { prizes: [r.BigPrizeItemID] };
    return null;
  }
  for (const [family, file, table] of [
    ["wheel", "HolidayActivityConfig.sgs", "DrawActivityConf"],
    ["wheel-new", "HolidayActivityConfig.sgs", "NewDrawActivityConf"],
    [
      "wheel-phoenix",
      "PhoenixDrawActivityConfig.sgs",
      "PhoenixDrawActivityConf",
    ],
    ["chest", "HolidayActivityConfig.sgs", "ActivityOpenChestConf"],
  ]) {
    for (const r of rows(tables, file, table))
      if (r) {
        const names =
          family === "wheel-new"
            ? drawTabs.filter(
                (tab) =>
                  tab.ActParam[0] === r.ConfID &&
                  tab.StartTime === r.StartTimeStr &&
                  tab.EndTime === r.EndTimeStr,
              )
            : [];
        const title = publicName(
          names.length === 1 ? names[0].SecondTabName : r.Name,
        );
        add(
          family,
          r.ConfID,
          r.ConfID,
          r,
          title,
          family === "chest"
            ? r.Param === 3
              ? recruitKeyRules(r.DropGenerals)
              : null
            : wheelRules(family, r, title),
          family === "chest" && r.Param === 3
            ? { category: "recruit", pityThreshold: recruitPity(r) } : {},
        );
      }
  }
  const jadeBoxes = {},
    jadeActivities = {},
    jadeAliases = {};
  const currencyMatches =
    publicName(itemRows.get(JADE)?.ItemName) === "传世宝玉" &&
    publicName(itemRows.get(JADE_FRAGMENT)?.ItemName) === "宝玉碎片";
  if (currencyMatches) {
    for (const r of rows(
      tables,
      "HolidayActivityConfig.sgs",
      "ActivityOpenChestBConf",
    )) {
      if (
        !r ||
        r.OpenChestActivityType !== 2 ||
        r.ExchangItemID !== JADE ||
        itemRows.get(r.ChestItemID)?.ItemType !== 3 ||
        !allowedId(r.ConfID) ||
        !allowedId(r.SingleMaxOpenNum) ||
        !Array.isArray(r.TreasureItemIDs) ||
        !r.TreasureItemIDs.includes(JADE) ||
        !r.TreasureItemIDs.includes(r.OwnItemID) ||
        !Array.isArray(r.OpenChestGeneralGroupConf) ||
        !r.OpenChestGeneralGroupConf.some(
          (g) => g?.GeneralItemID === r.OwnItemID,
        ) ||
        ![4, 235].includes(itemRows.get(r.OwnItemID)?.ItemType)
      )
        continue;
      const dates = period(r.StartTimeStr, r.EndTimeStr);
      if (!dates) continue;
      const name = publicName(itemRows.get(r.ChestItemID).ItemName || r.Name);
      const keyRules = { prizes: [JADE, r.OwnItemID, JADE_FRAGMENT] };
      const box = {
        ...dates,
        name,
        keyRules,
        activityId: r.ConfID,
        boxId: r.ChestItemID,
        max: r.SingleMaxOpenNum,
      };
      (jadeBoxes[box.boxId] ??= []).push(box);
      (jadeActivities[box.activityId] ??= []).push(box);
      add("jade-box", box.activityId, box.boxId, r, name, keyRules);
    }
    for (const r of itemRows.values()) {
      const reward = r.DropItemPack?.[0];
      if (
        r.ItemType === 3 &&
        r.AutoUse === 1 &&
        Array.isArray(r.DropItemPack) &&
        r.DropItemPack.length === 1 &&
        [JADE, JADE_FRAGMENT].includes(reward?.ItemID) &&
        allowedId(reward.Num)
      )
        jadeAliases[r.ItemID] = [reward.ItemID, reward.Num];
    }
  }
  const jadeReady =
    currencyMatches &&
    Array.isArray(
      tables?.["HolidayActivityConfig.sgs"]?.ActivityOpenChestBConf,
    );
  const resourceDrops = {};
  const resourceItem = itemRows.get(RESOURCE_BOX);
  if (resourceItem?.ItemType === 3 && resourceItem.DropID === RESOURCE_BOX) {
    const groups =
      rows(tables, "ItemPreviewConfig.sgs", "DropConf").find(
        (row) => row?.DropID === RESOURCE_BOX,
      )?.DropGroupID ?? [];
    const duplicate = new Set();
    const drops = Array.isArray(groups)
      ? rows(tables, "ItemPreviewConfig.sgs", "DropItemConf")
      : [];
    for (const row of drops) {
      if (!row) continue;
      const { DropItemID: id, DropMinNum: unit } = row;
      if (
        !groups.includes(row.DropGroupID) ||
        row.DropItemType !== 1 ||
        !allowedId(id) ||
        !allowedId(unit) ||
        unit !== row.DropMaxNum
      )
        continue;
      if (resourceDrops[id]) duplicate.add(id);
      resourceDrops[id] = {
        unit,
        name: items[id]?.[0] || publicName(row.DropItemName) || "道具 #" + id,
      };
    }
    for (const id of duplicate) delete resourceDrops[id];
  }
  return {
    pools,
    items,
    artwork: buildItemArt(tables, itemRows),
    jadeBoxes,
    jadeActivities,
    jadeAliases,
    jadeReady,
    resourceDrops,
  };
}

const poolIdentity = ({ family, activityId, configId }) =>
  [family, activityId, configId].join(":");

const recruitRows = (catalog, id) =>
  (catalog?.pools["chest:" + id + ":" + id] ?? []).filter(row => row.category === "recruit");

export function catalogKeyRules(pool, catalog, recruits = []) {
  if (pool.periodStart == null) return null;
  const rows = pool.family === "recruit"
    ? recruits.filter(r => r.activityId === pool.activityId)
    : (catalog?.pools[poolIdentity(pool)] ?? []);
  const matches = rows.filter((r) => r.start === pool.periodStart);
  return matches.length === 1 ? (matches[0].keyRules ?? null) : null;
}

// Exact period and identity; a live ConfID is kept separately from the
// activity ID so existing pool keys and recorded batches remain intact.
export function catalogRecruitMeta(pool, catalog, live) {
  if (!pool || pool.periodStart == null) return null;
  const matches = row => row?.start === pool.periodStart && row.end === pool.periodEnd;
  if (pool.family === "recruit") {
    const current = matches(live) ? live : null;
    const id = current?.recruitConfigId ?? pool.recruitConfigId ?? pool.configId ?? pool.activityId;
    const known = current?.keyRules ?? pool.keyRules;
    const consistent = row => known?.prizes && row.keyRules
      ? known.prizes.length === row.keyRules.prizes.length &&
        known.prizes.every(id => row.keyRules.prizes.includes(id))
      : Boolean(current?.recruitConfigId || pool.recruitConfigId ||
        row.name && row.name === (current?.name || pool.name));
    const exact = recruitRows(catalog, id).filter(matches);
    let rows = exact.filter(consistent);
    if (!exact.length && !current?.recruitConfigId && !pool.recruitConfigId && known?.prizes?.length)
      rows = Object.values(catalog?.pools ?? {}).flat().filter(row =>
        row.category === "recruit" && row.keyRules && matches(row) && consistent(row));
    const configured = rows.length === 1 ? rows[0] : null;
    if (!current && !configured) return null;
    return { ...configured, ...current,
      name: current?.name || configured?.name || pool.name,
      keyRules: current?.keyRules ?? configured?.keyRules,
      pityThreshold: current?.pityThreshold ?? pool.pityThreshold ?? configured?.pityThreshold };
  }
  const rows = (catalog?.pools[poolIdentity(pool)] ?? []).filter(matches);
  return rows.length === 1 && rows[0].category === "recruit" ? rows[0] : null;
}

export function catalogDrawCategory(pool, catalog) {
  if (pool.periodStart == null) return null;
  const matches = (catalog?.pools[poolIdentity(pool)] ?? []).filter(
    (row) => row.start === pool.periodStart,
  );
  return matches.length === 1 ? (matches[0].category ?? null) : null;
}

export function describeDraw(draw, at, catalog, livePeriod) {
  let inventoryBox = null;
  let jadePeriod = null;
  if (draw.family === "jade-box") {
    const viaActivity = draw.boxChannel === "activity";
    const known =
      (viaActivity ? catalog?.jadeActivities : catalog?.jadeBoxes)?.[
        draw.activityId
      ] ?? [];
    const current = known.filter((r) => r.start <= at && at < r.end + 1000);
    if (current.length > 1 || (viaActivity && current.length !== 1))
      return null;
    if (
      !current.length &&
      new Set(known.map((r) => r.keyRules.prizes[1])).size !== 1
    )
      return null;
    const box = current[0] ?? known[0];
    if (viaActivity && draw.count > box.max) return null;
    // The shared activity operation can buy boxes as well as open them.
    if (draw.items.some((r) => catalog.jadeBoxes?.[r.id])) return null;
    draw = {
      ...draw,
      activityId: current.length ? box.activityId : box.boxId,
      configId: box.boxId,
    };
    if (current.length) jadePeriod = box;
    else inventoryBox = box;
  }
  const identity = poolIdentity(draw);
  const active = (row) => row && row.start <= at && at < row.end + 1000;
  const definite = (catalog?.pools[identity] ?? []).filter(active);
  let meta =
    jadePeriod ??
    (active(livePeriod)
      ? livePeriod
      : definite.length === 1
        ? definite[0]
        : null);
  if (draw.family === "recruit" && meta) {
    meta = catalogRecruitMeta({ ...draw, periodStart: meta.start, periodEnd: meta.end },
      catalog, active(livePeriod) ? livePeriod : null) ?? meta;
  }
  // Unknown dates must not silently merge distinct periods of a reused ID.
  const day = new Date(at + 8 * 3600000).toISOString().slice(0, 10);
  const month =
    draw.family === "resource-box" || draw.family === "general-ticket"
      ? day.slice(0, 7)
      : null;
  const pool = {
    key: identity + ":" + (month ?? (meta ? meta.start : "pending:" + day)),
    family: draw.family,
    activityId: draw.activityId,
    configId: draw.configId,
    name:
      (isGeneralRecruitPool(draw) && FAMILIES[draw.family]) ||
      meta?.name ||
      inventoryBox?.name ||
      (month && FAMILIES[draw.family]) ||
      FAMILIES[draw.family] + " #" + draw.configId,
    periodStart: month
      ? Date.parse(month + "-01T00:00:00+08:00")
      : (meta?.start ?? null),
    periodEnd: month
      ? Date.UTC(+month.slice(0, 4), +month.slice(5), 1) - 8 * 3600000 - 1000
      : (meta?.end ?? null),
    pendingDay: month || meta ? null : day,
    ...(month ? { month } : {}),
    ...(meta?.pityThreshold ? { pityThreshold: meta.pityThreshold } : {}),
    ...(meta?.recruitConfigId ? { recruitConfigId: meta.recruitConfigId } : {}),
    ...(isGeneralRecruitPool(draw)
      ? { category: "general-recruit" }
      : draw.family === "recruit"
        ? { category: "recruit" }
        : meta?.category
          ? { category: meta.category }
          : {}),
    ...(draw.family === "resource-box" &&
    Object.keys(catalog?.resourceDrops ?? {}).length
      ? { resourceDrops: catalog.resourceDrops }
      : {}),
    ...(usesPoolKeyRules(draw.family)
      ? { keyRules: meta?.keyRules ?? inventoryBox?.keyRules ?? null }
      : {}),
  };
  const lookup = (id, quantity) => ({
    name:
      catalog?.items[id]?.[0] ||
      (id === GENERAL_TOKEN ? "将符" : "道具 #" + id),
    key: isDefaultDrawKey(pool, id, quantity, catalog?.items[id]?.[1]),
  });
  const items = draw.items.map((raw) => {
    const item = { ...raw };
    if (draw.family === "jade-box") {
      for (const [id, quantity, original] of [
        ["id", "quantity", "sourceItemId"],
        ["replacedId", "replacedQuantity", "replacedSourceItemId"],
      ]) {
        const alias = catalog.jadeAliases?.[item[id]];
        if (!alias || !allowedId(item[quantity] * alias[1])) continue;
        item[original] = item[id];
        item[id] = alias[0];
        item[quantity] *= alias[1];
      }
    }
    const actual = lookup(item.id, item.quantity);
    const replaced = item.replacedId
      ? lookup(item.replacedId, item.replacedQuantity)
      : null;
    const dropId = hasRewardConversion(item) ? item.replacedId : item.id;
    const resourceUnit =
      draw.family === "resource-box" && catalog?.resourceDrops?.[dropId]?.unit;
    return {
      ...item,
      name: actual.name,
      defaultKey: actual.key,
      ...(resourceUnit ? { resourceUnit, resourceDropId: dropId } : {}),
      ...(replaced
        ? { replacedName: replaced.name, replacedDefaultKey: replaced.key }
        : {}),
    };
  });
  return { pool, items };
}
