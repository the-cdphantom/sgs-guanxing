import { buildGeneralIntelligence } from "./general-intelligence.mjs";
import officialCache from "./official-cache.json" with { type: "json" };
import { selectPeriod } from "./official.mjs";
import { checkOfficial, groupEvents } from "./events.mjs";
import { announcementEntries } from "./catalog.mjs";
export const SCHEMA = 2;
export const DEFAULT_URL =
  "https://web.sanguosha.com/10/pc/res/config/Config.sgs";
export const NOTICE =
  "依据公开客户端配置与官网公告；公告商品单独标注，预置内容、时间和奖励可能调整。";
export const stable = (value) => JSON.stringify(canonical(value));
function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === "object")
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((k) => [k, canonical(value[k])]),
    );
  return value;
}
export function sourceKey(url) {
  const u = new URL(url);
  if (!["https:", "http:"].includes(u.protocol) || u.username || u.password)
    throw new Error("配置地址必须是无账号密码的 HTTP(S) 地址");
  return u.origin + u.pathname.replace(/\/+/g, "/");
}
export async function sha256(bytes) {
  return [
    ...new Uint8Array(await globalThis.crypto.subtle.digest("SHA-256", bytes)),
  ]
    .map((n) => n.toString(16).padStart(2, "0"))
    .join("");
}
export function validateSnapshot(s) {
  if (
    s?.schema !== SCHEMA ||
    !s.tables ||
    typeof s.tables !== "object" ||
    Array.isArray(s.tables) ||
    !s.source ||
    !s.capturedAt ||
    !s.hash
  )
    throw new Error("快照格式不受支持");
  if (
    !Object.keys(s.tables).length ||
    !Number.isFinite(Date.parse(s.capturedAt))
  )
    throw new Error("快照为空或时间无效");
  sourceKey(s.source);
  return s;
}
export function parseChinaTime(value) {
  if (typeof value !== "string") return null;
  const s = value.trim();
  const m =
    /^(\d{4})[-/]?(\d{2})[-/]?(\d{2})(?:[ T](\d{2}):?(\d{2})(?::?(\d{2}))?)?$/.exec(
      s,
    );
  if (m) {
    const [, y, mo, d, h = "00", mi = "00", se = "00"] = m;
    const t = Date.UTC(+y, +mo - 1, +d, +h, +mi, +se) - 8 * 3600000;
    const check = new Date(t + 8 * 3600000);
    if (
      check.getUTCFullYear() !== +y ||
      check.getUTCMonth() !== +mo - 1 ||
      check.getUTCDate() !== +d ||
      +h > 23 ||
      +mi > 59 ||
      +se > 59
    )
      return null;
    return t;
  }
  if (/^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/.test(s)) {
    const t = Date.parse(s);
    return Number.isFinite(t) ? t : null;
  }
  return null;
}
export const chinaTime = (t) =>
  new Date(t).toLocaleString("zh-CN", {
    timeZone: "Asia/Shanghai",
    hour12: false,
  });
export const plain = (v) =>
  String(v ?? "")
    .replace(/<[^>]*>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&");
const field = (r, names) => {
  for (const k of names) if (r?.[k] !== undefined && r[k] !== "") return r[k];
  return undefined;
};
export function timeRange(row) {
  let start = field(row, [
    "StartTimeStr",
    "StartTime",
    "startTime",
    "TaskStartTimeStr",
    "BegingTimeStr",
    "EnterForStartTimeStr",
    "StartStr",
  ]);
  let end = field(row, [
    "EndTimeStr",
    "EndTime",
    "endTime",
    "TaskFinishEndTimeStr",
    "TaskAcceptEndTimeStr",
    "EndStr",
  ]);
  const range = row.during || row.ActivityTimeConf;
  if (Array.isArray(range) && typeof range[0] === "string") {
    start ??= range[0];
    end ??= range[1];
  }
  if (range && !Array.isArray(range)) {
    start ??= range.StartTimeStr;
    end ??= range.EndTimeStr;
  }
  return {
    start: parseChinaTime(start),
    end: parseChinaTime(end),
    startRaw: start ?? "",
    endRaw: end ?? "",
  };
}
export function tableRows(tables) {
  const result = [];
  for (const [file, doc] of Object.entries(tables)) {
    if (Array.isArray(doc)) result.push({ file, table: "$", rows: doc });
    else
      for (const [table, rows] of Object.entries(doc || {}))
        if (Array.isArray(rows) && table !== "DoNotUseThis")
          result.push({ file, table, rows });
  }
  return result;
}
const idOrder = [
  "ConfID",
  "ConfId",
  "confID",
  "ConfigID",
  "TaskID",
  "ItemID",
  "GeneralID",
  "GeneralId",
  "CharacterId",
  "SpellId",
  "SkillID",
  "ID",
  "Id",
  "id",
  "ActivityID",
  "SeasonID",
  "key",
];
export function indexRows(rows) {
  const objects = rows.filter(
    (r) => r && typeof r === "object" && !Array.isArray(r),
  );
  const candidates = [
    ...idOrder,
    ...new Set(
      objects.flatMap((r) => Object.keys(r).filter((k) => /id$/i.test(k))),
    ),
  ];
  let keys = candidates.find(
    (k) =>
      objects.length === rows.length &&
      rows.every((r) => r[k] !== undefined && typeof r[k] !== "object") &&
      new Set(rows.map((r) => String(r[k]))).size === rows.length,
  );
  if (keys) keys = [keys];
  if (!keys && objects.length === rows.length && rows.length) {
    const composite = [
      ...new Set(
        objects.flatMap((r) =>
          Object.keys(r).filter((k) =>
            /id$|^starttime|^level$|^period$/i.test(k),
          ),
        ),
      ),
    ].sort();
    if (
      composite.length &&
      new Set(rows.map((r) => stable(composite.map((k) => r[k] ?? null))))
        .size === rows.length
    )
      keys = composite;
  }
  const map = new Map(),
    seen = new Map();
  for (const row of rows) {
    const base = keys ? stable(keys.map((k) => row[k] ?? null)) : stable(row);
    const n = seen.get(base) || 0;
    seen.set(base, n + 1);
    map.set(base + "#" + n, {
      row,
      id: keys
        ? keys.map((k) => `${k}=${row[k] ?? ""}`).join(", ")
        : `内容定位 #${n + 1}`,
    });
  }
  return { map, keys };
}
function changesOf(before, after, path = "", out = []) {
  if (stable(before) === stable(after)) return out;
  if (
    before &&
    after &&
    typeof before === "object" &&
    typeof after === "object" &&
    !Array.isArray(before) &&
    !Array.isArray(after)
  ) {
    for (const k of new Set([...Object.keys(before), ...Object.keys(after)]))
      changesOf(before[k], after[k], path ? path + "." + k : k, out);
  } else
    out.push({
      field: path || "$",
      before: before ?? null,
      after: after ?? null,
    });
  return out;
}
export function diffSnapshots(previous, current) {
  validateSnapshot(current);
  if (!previous)
    return {
      baseline: true,
      added: [],
      modified: [],
      removed: [],
      warnings: [],
    };
  validateSnapshot(previous);
  if (sourceKey(previous.source) !== sourceKey(current.source))
    throw new Error("配置来源不同，不能混合比较；请切换回原来源或新建独立基线");
  const tables = (s) =>
    new Map(tableRows(s.tables).map((t) => [t.file + "/" + t.table, t]));
  const old = tables(previous),
    next = tables(current),
    result = {
      baseline: false,
      added: [],
      modified: [],
      removed: [],
      warnings: [],
    };
  for (const name of new Set([...old.keys(), ...next.keys()])) {
    const a = old.get(name),
      b = next.get(name),
      meta = b || a;
    if (stable(a?.rows) === stable(b?.rows)) continue;
    // Select one shared identity schema, so added/removed rows cannot switch key choice.
    const combined = [...(a?.rows || []), ...(b?.rows || [])];
    let keys = null;
    const candidates = [
      ...idOrder,
      ...new Set(
        combined.flatMap((r) =>
          Object.keys(r || {}).filter((k) => /id$/i.test(k)),
        ),
      ),
    ];
    for (const k of candidates)
      if (
        [a, b].every(
          (t) =>
            !t ||
            (t.rows.every(
              (r) =>
                r &&
                typeof r === "object" &&
                r[k] !== undefined &&
                typeof r[k] !== "object",
            ) &&
              new Set(t.rows.map((r) => String(r[k]))).size === t.rows.length),
        )
      ) {
        keys = [k];
        break;
      }
    if (!keys) {
      const composite = [
        ...new Set(
          combined.flatMap((r) =>
            Object.keys(r || {}).filter((k) =>
              /id$|^starttime|^level$|^period$/i.test(k),
            ),
          ),
        ),
      ].sort();
      if (
        composite.length &&
        [a, b].every(
          (t) =>
            !t ||
            new Set(
              t.rows.map((r) => stable(composite.map((k) => r?.[k] ?? null))),
            ).size === t.rows.length,
        )
      )
        keys = composite;
    }
    const make = (t) => {
      const seen = new Map();
      return new Map(
        (t?.rows || []).map((row) => {
          const v = keys
            ? stable(keys.map((k) => row?.[k] ?? null))
            : stable(row);
          const n = seen.get(v) || 0;
          seen.set(v, n + 1);
          return [
            v + "#" + n,
            {
              row,
              id: keys
                ? keys.map((k) => `${k}=${row?.[k] ?? ""}`).join(", ")
                : "内容定位",
            },
          ];
        }),
      );
    };
    const am = make(a),
      bm = make(b);
    if (!keys)
      result.warnings.push(
        name + " 无唯一 ID，按内容比较；修改可能表现为删除和新增",
      );
    for (const [k, v] of bm) {
      const base = { file: meta.file, table: meta.table, id: v.id };
      if (!am.has(k)) result.added.push({ ...base, row: v.row });
      else {
        const before = am.get(k).row,
          fields = changesOf(before, v.row);
        if (fields.length)
          result.modified.push({ ...base, row: v.row, before, fields });
      }
    }
    for (const [k, v] of am)
      if (!bm.has(k))
        result.removed.push({
          file: meta.file,
          table: meta.table,
          id: v.id,
          row: v.row,
        });
  }
  return result;
}
function lookups(tables) {
  const items = new Map(),
    generals = new Map(),
    characters = new Map(),
    skills = new Map(),
    taskGroups = new Map(),
    clientGroups = new Map(),
    drops = new Map(),
    dropItems = new Map();
  const drawTabs = new Map(),
    storeTabs = new Set();
  for (const r of tables["HolidayActivityConfig.sgs"]?.HolidayFirstTabConf ||
    [])
    if (/礼包商城|商城钜惠|钜惠商城/.test(r.FirstTabName))
      for (const id of r.SecondTabID || []) storeTabs.add(String(id));
  for (const r of tables["GameGeneralConfig.sgs"]?.GeneralConf || [])
    generals.set(String(r.GeneralID), r);
  for (const r of tables["GeneralCards.sgs"]?.Character || [])
    characters.set(String(r.CharacterId), r);
  for (const r of tables["Skills.sgs"]?.SpellDesc || [])
    skills.set(String(r.SpellId), r);
  for (const t of tableRows(tables))
    if (t.file === "GameItemConfig.sgs")
      for (const r of t.rows)
        if (r?.ItemID && r.ItemName)
          items.set(String(r.ItemID), plain(r.ItemName));
  const names = new Map(
    (tables["TaskSecTypeConfig.sgs"]?.ClientTaskSecondTypeEnum || []).map(
      (r) => [String(r.TypeID), plain(r.Name)],
    ),
  );
  for (const r of tables["TaskSecTypeConfig.sgs"]?.ClientTaskSecondType || []) {
    const name = names.get(String(r.TaskTypeID));
    if (name) taskGroups.set(String(r.TaskID), name);
  }
  for (const t of tableRows(tables))
    for (const r of t.rows)
      if (r?.TaskClientType && (r.SecondTabName || r.FirstTabName)) {
        const id = String(r.TaskClientType);
        clientGroups.set(id, [...(clientGroups.get(id) || []), r]);
      }
  for (const r of tables["HolidayActivityConfig.sgs"]?.HolidaySecondTabConf ||
    [])
    if (r.ActivityType === 33 && Array.isArray(r.ActParam))
      for (const id of r.ActParam) drawTabs.set(String(id), r);
  for (const r of tables["ItemPreviewConfig.sgs"]?.DropConf || [])
    drops.set(String(r.DropID), r.DropGroupID || []);
  for (const r of tables["ItemPreviewConfig.sgs"]?.DropItemConf || []) {
    const key = String(r.DropGroupID);
    dropItems.set(key, [...(dropItems.get(key) || []), r]);
  }
  return {
    items,
    generals,
    characters,
    skills,
    taskGroups,
    clientGroups,
    drops,
    dropItems,
    drawTabs,
    storeTabs,
  };
}
function category(file, row, name) {
  const s = name + " " + plain(row.TaskDesc || row.Desc || row.Des || "");
  if (/祈福/.test(s) || /GamePray/.test(file)) return "祈福";
  if (/纳贤|招贤纳士/.test(s)) return "纳贤";
  if (/珍宝/.test(s)) return "珍宝";
  if (/砸蛋|金蛋|银蛋/.test(s)) return "砸蛋";
  if (/充值|累充/.test(s)) return "充值";
  if (/消费|累消/.test(s)) return "消费";
  if (/兑换/.test(s) || /Exchange/.test(file)) return "兑换";
  if (/DrawLots/.test(file)) return "签筒";
  if (/招募/.test(s) || /Recruit|Invitation/.test(file)) return "招募";
  if (/礼包|商城|商品|勋章/.test(s)) return "商城兑换";
  if (/夺宝|皮肤|锦绣|霓裳/.test(s)) return "皮肤夺宝";
  if (/许愿/.test(s)) return "许愿";
  if (/登录|活跃|长假|联动|修理/.test(s)) return "福利任务";
  return "其他活动";
}
function references(row, maps) {
  const refs = [],
    dedup = new Set();
  function add(type, id, num, path) {
    const key = type + ":" + id + ":" + num + ":" + path;
    if (dedup.has(key)) return;
    dedup.add(key);
    const name =
      type === "武将"
        ? maps.generals.get(String(id))?.GeneralName
        : maps.items.get(String(id));
    refs.push({
      type,
      id,
      name: name || `${type} #${id}`,
      num: num ?? null,
      path,
      resolved: !!name,
    });
  }
  function visit(value, path = "", depth = 0) {
    if (depth > 12 || !value || typeof value !== "object") return;
    if (!Array.isArray(value))
      for (const [k, v] of Object.entries(value)) {
        const p = path ? path + "." + k : k;
        if (/^(?:GeneralID|GeneralId)$/.test(k) && Number(v) > 0)
          add("武将", v, null, p);
        else if (/ItemId$/i.test(k) && Number(v) > 0)
          add("道具", v, value.Num ?? value.ItemNum ?? value.Count, p);
        else if (/ItemIDs$/i.test(k) && Array.isArray(v))
          v.filter((id) => Number(id) > 0).forEach((id) =>
            add("道具", id, null, p),
          );
        else if (/^(?:OperateGeneral|GeneralIDs)$/.test(k) && Array.isArray(v))
          v.forEach((id) => add("武将", id, null, p));
        else visit(v, p, depth + 1);
      }
    else value.forEach((v, i) => visit(v, `${path}[${i}]`, depth + 1));
  }
  visit(row);
  return refs;
}
const tableNames = {
  BingeSaturdayActivityConf: "狂欢周末",
  RankActivityConf: "排行活动",
  WishingActivityConf: "许愿活动",
  HolidaySecondTabConf: "节日活动页签",
  ActivityOpenChestConf: "开箱活动",
  ActivityOpenChestBConf: "礼盒活动",
  NewDrawActivityConf: "夺宝活动",
  GeneralRecommendConf: "武将推荐",
  LimitFreeGeneralConf: "限免武将",
  PrayForBlessingsConf: "祈福活动",
  DrawLotsActivityConf: "签筒活动",
  SiLuGiftConf: "丝路赠礼",
  ShuangPaiActivityConf: "双牌活动",
};
function rewardPools(row, maps) {
  const ids = new Set();
  function visit(v) {
    if (!v || typeof v !== "object") return;
    for (const [k, x] of Object.entries(v)) {
      if (/DropID$/i.test(k) && Number(x) > 0) ids.add(String(x));
      else if (/DropIDs$|PreviewDropItems$/i.test(k) && Array.isArray(x))
        x.forEach((id) => ids.add(String(id)));
      else if (typeof x === "object") visit(x);
    }
  }
  visit(row);
  return [...ids]
    .map((id) => ({
      id,
      items: (maps.drops.get(id) || []).flatMap((group) =>
        (maps.dropItems.get(String(group)) || []).map((r) => ({
          id: r.DropItemID,
          name: plain(
            r.DropItemName ||
              maps.items.get(String(r.DropItemID)) ||
              `道具 #${r.DropItemID}`,
          ),
          min: r.DropMinNum,
          max: r.DropMaxNum,
          source: `ItemPreviewConfig.sgs/DropItemConf ConfID=${r.ConfID}`,
        })),
      ),
    }))
    .filter((p) => p.items.length);
}
export function buildReport(
  previous,
  current,
  { now = Date.now(), official = officialCache, officialWarning = "" } = {},
) {
  const diff = diffSnapshots(previous, current),
    maps = lookups(current.tables);
  // Config and bulletin timestamps are inclusive to the last whole second.
  now = Math.floor(now / 1000) * 1000;
  const period = selectPeriod(official, now, current.tables["HolidayActivityConfig.sgs"]);
  const conditions = new Map(
    (current.tables["TaskConfig.sgs"]?.TaskConditionConf || []).map((r) => [
      String(r.ConditionID),
      r,
    ]),
  );
  let hasSchedule = false;
  const entries = [],
    limit = period.nextEnd ?? now;
  for (const t of tableRows(current.tables))
    for (const { row, id } of indexRows(t.rows).map.values()) {
      if (!row || typeof row !== "object") continue;
      const range = timeRange(row);
      if (
        range.start === null ||
        range.end === null ||
        range.end < range.start ||
        range.end - range.start > 31 * 86400000 ||
        // Exclude month-long schedules without dropping short overlapping events.
        (range.end - range.start >= 27 * 86400000 &&
          new Date(range.start + 28800000).getUTCDate() === 1 &&
          new Date(range.end + 28800000 + 86400000).getUTCDate() <= 2)
      )
        continue;
      if (
        /AdPush|ActivityNotice|SecondTab|ActivityTab|TaskActivityTime/.test(
          t.table,
        )
      )
        continue;
      if (
        !/activ|task|pray|draw|shop|exchange|recruit|invitation|recommend|limitfree|holiday|gift|adpush/i.test(
          t.file + "/" + t.table,
        )
      )
        continue;
      hasSchedule = true;
      if (range.start > limit || range.end < now) continue;
      const clientGroup = (
        maps.clientGroups.get(String(row.TaskClientType)) || []
      ).find((g) => {
        const tr = timeRange(g);
        return (
          tr.start !== null &&
          tr.start <= range.start &&
          (tr.end === null || tr.end >= range.start)
        );
      });
      const group =
        maps.taskGroups.get(String(row.TaskID)) ||
        plain(clientGroup?.SecondTabName || clientGroup?.FirstTabName || "");
      const drawTab =
        t.table === "NewDrawActivityConf"
          ? maps.drawTabs.get(String(row.ConfID))
          : null;
      const name = plain(
        field(row, [
          "ActivityName",
          "activityName",
          "TaskName",
          "Name",
          "Title",
          "SeasonName",
          "FirstTabName",
          "SecondTabName",
          "BoxName",
        ]) ||
          group ||
          tableNames[t.table] ||
          t.table,
      );
      entries.push({
        ...range,
        file: t.file,
        table: t.table,
        id,
        name,
        group: drawTab?.SecondTabName || group,
        category: maps.storeTabs.has(String(clientGroup?.ConfID))
          ? "活动商店"
          : t.table === "ActivityOpenChestConf"
            ? "纳贤"
            : t.table === "ActivityOpenChestBConf"
              ? "珍宝"
              : /返场/.test(drawTab?.SecondTabName || "")
                ? "皮肤返场"
                : category(t.file, row, group + " " + name),
        status:
          range.start > period.currentEnd
            ? "下期预置待核实"
            : range.start > now
              ? "本期内待开放"
              : "当期配置",
        condition:
          (row.TaskConditionID || [])
            .map((id) =>
              plain(
                conditions.get(String(id))?.ConditionName ||
                  `未解析条件 #${id}`,
              ),
            )
            .join("；") ||
          plain(
            row.PreviewTips ||
              row.TaskDesc ||
              row.Desc ||
              row.Des ||
              row.OpenDesc ||
              name,
          ),
        conditionRows: (row.TaskConditionID || [])
          .map((id) => conditions.get(String(id)))
          .filter(Boolean),
        limit: row.CanFinishNum
          ? `${row.TaskResetType === 1 ? "每日" : "本期"} ${row.CanFinishNum} 次`
          : row.LoopChooseLimit
            ? `累计自选 ${row.LoopChooseLimit} 次`
            : "配置未注明",
        description: plain(
          row.TaskDesc ||
            row.Desc ||
            row.Des ||
            row.OpenDesc ||
            row.PreviewTips ||
            row.ShowText ||
            "",
        ),
        references: references(row, maps),
        rewardPools: rewardPools(row, maps),
        row,
      });
    }
  entries.sort(
    (a, b) =>
      a.start - b.start ||
      a.category.localeCompare(b.category, "zh-CN") ||
      a.name.localeCompare(b.name, "zh-CN"),
  );
  const generalChanges = diff.added
    .filter(
      (d) => d.file === "GameGeneralConfig.sgs" && d.table === "GeneralConf",
    )
    .map((d) => {
      const char = maps.characters.get(String(d.row.GeneralID));
      return {
        ...d,
        name: plain(d.row.GeneralName),
        country: d.row.GeneralCountry,
        hp: char?.hp ?? null,
        skills: (char?.Spell || []).map((id) => ({
          id,
          name: maps.skills.get(String(id))?.Name || `技能 #${id}`,
          description: plain(maps.skills.get(String(id))?.Desc || ""),
        })),
        status: "配置新增，未确认上线",
      };
    });
  const counts = Object.fromEntries(
    ["added", "modified", "removed"].map((k) => [k, diff[k].length]),
  );
  for (const entry of entries)
    entry.verification = checkOfficial(
      entry,
      entry.start <= period.currentEnd ? period.current :
        entry.start >= period.next?.start ? period.next : null,
    );
  entries.push(...announcementEntries(period, now));
  const ongoing = entries.filter((e) => e.start <= period.currentEnd),
    upcoming = entries.filter((e) => e.start > period.currentEnd);
  const upcomingGroups = groupEvents(upcoming);
  return {
    schema: SCHEMA,
    generatedAt: new Date(now).toISOString(),
    source: current.source,
    hash: current.hash,
    capturedAt: current.capturedAt,
    previousAt: previous?.capturedAt || null,
    notice: NOTICE,
    reportVersion: 3,
    hasSchedule,
    period,
    officialWarning,
    officialFetchedAt: official?.fetchedAt,
    baseline: diff.baseline,
    counts,
    files: Object.keys(current.tables).length,
    upcoming,
    ongoing,
    activityGroups: {
      ongoing: groupEvents(ongoing),
      upcoming: upcomingGroups,
    },
    generalIntel: buildGeneralIntelligence(current.tables, now, upcomingGroups),
    newGenerals: generalChanges,
    diff,
  };
}
export function reportMarkdown(r) {
  const esc = (s) => plain(s).replace(/[|\r\n]/g, " ");
  const out = [
    "# 观星问计",
    "",
    r.notice,
    "",
    `检测时间：${chinaTime(Date.parse(r.generatedAt))}（北京时间）`,
    `来源：${r.configFallback ? "官网保底配置 " : ""}${r.source}`,
    `快照 SHA-256：${r.hash}`,
    "",
    r.baseline
      ? "首次建立基线，尚不能判断哪些内容是新增。"
      : `对比 ${chinaTime(Date.parse(r.previousAt))}：新增 ${r.counts.added}，修改 ${r.counts.modified}，删除 ${r.counts.removed}。`,
    "",
  ];
  out.push("## 新增武将", "");
  for (const g of r.newGenerals)
    out.push(
      `- ${esc(g.name)}（${g.id}）：${g.skills.map((s) => esc(s.name) + "：" + esc(s.description)).join("；")}。来源 ${g.file}/${g.table}。`,
    );
  if (!r.newGenerals.length)
    out.push(r.baseline ? "等待下一份快照比较。" : "没有发现新增武将。");
  if (r.period?.current)
    out.push(
      `当期：${r.period.current.startRaw} — ${r.period.current.endRaw}`,
      `官网：${r.period.current.url}`,
    );
  if (r.period)
    out.push(
      `下期检索：${chinaTime(r.period.nextStart)} — ${chinaTime(r.period.nextEnd)}`,
      r.period.message,
      r.officialWarning || "",
    );
  for (const [title, groups] of [
    ["当期活动", r.activityGroups?.ongoing || groupEvents(r.ongoing)],
    ["下期即将来临", r.activityGroups?.upcoming || groupEvents(r.upcoming)],
  ]) {
    out.push("", `## ${title}`, "");
    for (const group of groups) {
      out.push(
        `### ${group.category} · ${esc(group.name)}`,
        "",
        "| 条件 / 门槛 | 配置奖励 | 时间 | 次数 | 官网核对 |",
        "|---|---|---|---|---|",
      );
      for (const row of group.entries)
        out.push(
          `| ${esc(row.commerce ? row.name + "：" + row.commerce.price : row.condition)} | ${row.commerce ? esc(row.commerce.content) : row.catalogRewards ? row.catalogRewards.map((g) => esc(g.label + "：" + g.text)).join("、") : row.references.map((x) => esc(x.name) + (x.num !== null ? " × " + x.num : "")).join("、")} | ${esc(row.startRaw)} — ${esc(row.endRaw)} | ${esc(row.limit)} | ${esc(row.verification.status)}：${esc(row.verification.detail)} |`,
        );
    }
    if (!groups.length) out.push("暂无对应配置。");
  }
  const intel = r.generalIntel;
  if (intel) {
    out.push("", "## 未上线 / 体验 / 预置武将", "");
    for (const g of [...(intel.unreleased || []), ...(intel.generalArchive || [])])
      out.push(
        `- 【${esc(g.status)}】${esc(g.name)}（${esc(g.id)}）：${esc(g.reason)}` +
          (g.timelineAt != null
            ? ` 时间：${chinaTime(g.timelineAt)}（${esc(g.timelineSource || "")}）`
            : "") +
          (g.skills || []).map((s) => `；${esc(s.name)}：${esc(s.description)}`).join(""),
      );
    if (!(intel.unreleased || []).length && !(intel.generalArchive || []).length)
      out.push(
        intel.coverage?.hasGeneralTables
          ? "没有发现未上线、体验或预置武将记录。"
          : "当前配置缺少武将资料表，暂时无法读取完整信息。",
      );
    out.push("", "## 斗地主头像图鉴与匹配分", "");
    if (!intel.coverage?.hasLandlordTable) {
      out.push("当前配置缺少斗地主分数表，暂时无法读取。");
    } else if (!(intel.landlord || []).length) {
      out.push("斗地主分数表为空。");
    } else {
      out.push(
        "匹配分只读取竞技配置 FightLandlordMatchScore；缺失显示“未配置”，有效的 0 分保留为 0。",
        "",
        "| 武将 | 编号 | 标明分 | 匹配分 |",
        "|---|---|---|---|",
      );
      for (const row of intel.landlord)
        out.push(
          `| ${esc(row.name)} | ${esc(row.id)} | ${esc(row.displayScore == null ? "未配置" : row.displayScore)} | ${esc(row.matchScore == null ? "未配置" : row.matchScore)} |`,
        );
    }
  }
  out.push("", "## 差异明细", "");
  for (const [kind, label] of [
    ["added", "新增"],
    ["modified", "修改"],
    ["removed", "删除"],
  ])
    for (const d of r.diff[kind])
      out.push(
        `- ${label} ${d.file}/${d.table} ${d.id}${d.fields ? ": " + d.fields.map((f) => f.field + " " + esc(JSON.stringify(f.before)) + " → " + esc(JSON.stringify(f.after))).join("；") : ": " + esc(JSON.stringify(d.row))}`,
      );
  if (r.diff.warnings.length)
    out.push("", "## 定位提示", "", ...r.diff.warnings.map((w) => "- " + w));
  return out.join("\n");
}
