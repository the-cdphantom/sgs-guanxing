// Video and monitoring activity contract ported from the local optimized build.
// Keep groups, specials and source dates stable for existing snapshots and digests.
export function buildActivityModel(tables, now, official) {
  const DAY = 864e5;
  const BIND_GOLD = 100002,
    GOLD = 100001;
  const rowsOf = (file, table) => {
    const value = tables[file] && tables[file][table];
    return Array.isArray(value) ? value : [];
  };
  const parseTime = (value) => {
    const m =
      /^(\d{4})-(\d{1,2})-(\d{1,2})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(
        String(value || "").trim(),
      );
    return m
      ? Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4] - 8, +m[5], +(m[6] || 0))
      : null;
  };
  const text = (value) =>
    String(value == null ? "" : value)
      .replace(/<[^>]*>/g, "")
      .replace(/&nbsp;/g, " ")
      .trim();
  const overlaps = (start, end, from, to) =>
    (start == null || start <= to) && (end == null || end >= from);

  const items = new Map(),
    tips = new Map(),
    skins = new Map(),
    classical = new Map(),
    spells = new Map(),
    characters = new Map();
  for (const r of rowsOf("Skills.sgs", "SpellDesc"))
    if (r && r.SpellId) spells.set(Number(r.SpellId), r);
  for (const r of rowsOf("GeneralCards.sgs", "Character"))
    if (r && r.CharacterId) characters.set(Number(r.CharacterId), r);
  for (const r of rowsOf("GameItemConfig.sgs", "ItemConf"))
    if (r && r.ItemID) items.set(Number(r.ItemID), r);
  for (const r of rowsOf("GameItemTipsConfig.sgs", "ItemTipsConf"))
    if (r && r.ItemID && Array.isArray(r.ItemSpecific))
      tips.set(Number(r.ItemID), r.ItemSpecific.map(text).filter(Boolean));
  for (const r of rowsOf("GeneralSkinInfoConfig.sgs", "SkinConf")) {
    if (!r || !r.SkinID) continue;
    skins.set(Number(r.SkinID), r);
    if (Number(r.SkinGradeType) === 1)
      for (const id of r.RelationGeneralID || [])
        if (!classical.has(Number(id))) classical.set(Number(id), r);
  }

  // 道具呈现：图标、悬停说明、皮肤完整大图（general/big/static）、武将技能。没有可用图标的保留文字。
  function item(id, num) {
    const itemId = Number(id) || 0;
    const r = items.get(itemId);
    const out = {
      id: itemId,
      name: r ? text(r.ItemName) : "道具 #" + itemId,
      num: num == null ? null : Number(num),
      type: r ? Number(r.ItemType) || 0 : 0,
      icon: "",
      preview: "",
      tip: tips.get(itemId) || [],
    };
    if (!r) return out;
    if (out.type === 5) {
      const skin = skins.get(Number(r.SkinID));
      if (skin && skin.Resource) {
        out.icon = "res/assets/runtime/general/head/" + skin.Resource + ".png";
        out.preview =
          "res/assets/runtime/general/big/static/" + skin.Resource + ".png";
      }
    } else if (out.type === 4 || out.type === 235) {
      const skin = classical.get(Number(r.GeneralID));
      if (skin && skin.Resource)
        out.icon = "res/assets/runtime/general/head/" + skin.Resource + ".png";
      // 武将悬停显示技能：GeneralCards.Character.Spell → Skills.SpellDesc。
      const character = characters.get(Number(r.GeneralID));
      out.skills = ((character && character.Spell) || [])
        .map((id) => spells.get(Number(id)))
        .filter((x) => x && x.Name)
        .map((x) => ({ name: text(x.Name), desc: text(x.Desc) }));
    } else if (out.type === 6) {
      if (r.Resource)
        out.icon =
          "res/assets/runtime/dress/static/head/" + r.Resource + ".png";
    } else if (out.type !== 45 && out.type !== 157 && r.Resource) {
      out.icon = "res/assets/runtime/item/80x80/" + r.Resource + ".png";
    }
    return out;
  }
  const itemList = (list, idKey = "ItemID", numKey = "Num") =>
    (Array.isArray(list) ? list : [])
      .filter((x) => x && Number(x[idKey]) > 0)
      .map((x) => item(x[idKey], x[numKey] != null ? x[numKey] : x.ItemNum));

  // 奖池：ItemPreviewConfig DropConf → DropGroupID → DropItemConf；客户端过滤组不展示。
  const dropGroups = new Map(),
    dropItems = new Map();
  for (const r of rowsOf("ItemPreviewConfig.sgs", "DropConf")) {
    const hidden = new Set(r.ClientFilterDropGroupID || []);
    dropGroups.set(
      Number(r.DropID),
      (r.DropGroupID || []).filter((g) => !hidden.has(g)),
    );
  }
  for (const r of rowsOf("ItemPreviewConfig.sgs", "DropItemConf")) {
    const key = Number(r.DropGroupID);
    if (!dropItems.has(key)) dropItems.set(key, []);
    dropItems.get(key).push(r);
  }
  function pool(dropId) {
    const seen = new Set(),
      out = [];
    for (const group of dropGroups.get(Number(dropId)) || [])
      for (const r of dropItems.get(Number(group)) || []) {
        const key = r.DropItemID + ":" + r.DropMinNum + ":" + r.DropMaxNum;
        if (seen.has(key)) continue;
        seen.add(key);
        const entry =
          Number(r.DropItemType) === 1 || items.has(Number(r.DropItemID))
            ? item(
                r.DropItemID,
                r.DropMinNum === r.DropMaxNum ? r.DropMinNum : null,
              )
            : {
                id: Number(r.DropItemID) || 0,
                name: text(r.DropItemName),
                num: null,
                type: 0,
                icon: "",
                preview: "",
                tip: [],
              };
        if (r.DropMinNum !== r.DropMaxNum)
          entry.range = [r.DropMinNum, r.DropMaxNum];
        out.push(entry);
      }
    return out;
  }

  // 任务：按 TaskClientType 归组；没有奖励的计数任务不展示。
  const conditions = new Map();
  for (const r of rowsOf("TaskConfig.sgs", "TaskConditionConf"))
    conditions.set(Number(r.ConditionID), r);
  const tasksByType = new Map(),
    tasksById = new Map();
  for (const r of rowsOf("TaskConfig.sgs", "TaskConf")) {
    tasksById.set(Number(r.TaskID), r);
    const type = Number(r.TaskClientType) || 0;
    if (!type) continue;
    if (!tasksByType.has(type)) tasksByType.set(type, []);
    tasksByType.get(type).push(r);
  }
  // 任务自身没写时间时，按 ActivityID 取 TaskActivityTimeConf 的活动时段（同一 TaskClientType 会跨月复用）。
  const activityTimes = new Map();
  for (const r of rowsOf("TaskConfig.sgs", "TaskActivityTimeConf"))
    activityTimes.set(Number(r.ConfID), r);
  // 官方 ShowCanFinishNum：领奖后不重置记 1 次；否则取 CanFinishNum，为 0 时每日／30 日重置记 1 次，其余不限。
  function limitOf(r) {
    const reset = Number(r.TaskResetType) || 0,
      can = Number(r.CanFinishNum) || 0;
    const count = reset === 4 ? 1 : can || (reset === 1 || reset === 2 ? 1 : 0);
    if (reset === 1) return { kind: "daily", count };
    if (reset === 6) return { kind: "weekly", count };
    if (reset === 2) return { kind: "thirty-days", count };
    if (reset === 4) return { kind: "total", count: 1 };
    if (reset === 3)
      return count ? { kind: "total", count } : { kind: "unlimited", count: 0 };
    return null;
  }
  function taskRows(types, from, to, activityIds) {
    const rows = [];
    for (const type of types)
      for (const r of tasksByType.get(Number(type)) || []) {
        if (activityIds && !activityIds.includes(Number(r.ActivityID)))
          continue;
        const window = activityTimes.get(Number(r.ActivityID)) || {};
        const start = parseTime(r.TaskStartTimeStr || window.StartTimeStr),
          end = parseTime(
            r.TaskFinishEndTimeStr ||
              r.TaskAcceptEndTimeStr ||
              window.EndTimeStr,
          );
        if (!overlaps(start, end, from, to)) continue;
        const rewards = itemList(r.TaskReward),
          choose = itemList(r.TaskChooseReward);
        if (!rewards.length && !choose.length) continue;
        const names = (r.TaskConditionID || [])
          .map((id) =>
            text(
              conditions.get(Number(id)) &&
                conditions.get(Number(id)).ConditionName,
            ),
          )
          .filter(Boolean);
        rows.push({
          id: Number(r.TaskID),
          label: names.join("，") || text(r.TaskName),
          taskName: text(r.TaskName),
          rewards,
          choose: choose.length
            ? { items: choose, count: Number(r.TaskChooseRewardNum) || 1 }
            : null,
          limit: limitOf(r),
          sort: Number(r.ClientSort) || 0,
          start: r.TaskStartTimeStr || "",
          end: r.TaskFinishEndTimeStr || "",
        });
      }
    rows.sort((a, b) => a.sort - b.sort || a.id - b.id);
    // 同一页签里条件相同（如每日勋章、赐福档位）而任务名不同，改用官方任务名区分。
    const counts = new Map();
    for (const row of rows)
      counts.set(row.label, (counts.get(row.label) || 0) + 1);
    for (const row of rows)
      if (
        counts.get(row.label) > 1 &&
        row.taskName &&
        !/可领取|可获得/.test(row.taskName) &&
        rows.filter((x) => x.taskName === row.taskName).length === 1
      )
        row.label = row.taskName;
    for (const row of rows) {
      delete row.sort;
      delete row.taskName;
    }
    return rows;
  }

  // 限时商品：道具表 ShopType 商品，价格在活动价时段内取 ActivityPrice。
  function goods(r, from, to) {
    const activity =
      overlaps(
        parseTime(r.ActivityTimeStart),
        parseTime(r.ActivityTimeEnd),
        from,
        to,
      ) && Number(r.ActivityPrice) > 0;
    const price = activity ? Number(r.ActivityPrice) : Number(r.Price) || 0;
    const currencies = (r.CurrencyItemID || []).map(Number);
    const currency = currencies.includes(BIND_GOLD)
      ? BIND_GOLD
      : currencies[0] === GOLD
        ? GOLD
        : currencies[0] || 0;
    const limitNum = Number(r.BuyLimitNum) || 0;
    const shown = item(r.ItemID, null);
    if (!shown.tip.length && r.ItemDesc) shown.tip = [text(r.ItemDesc)];
    // 购买条件：官方商品格显示 TaskDesc 与条件进度（finishParam）。
    const task = Number(r.TaskID) > 0 ? tasksById.get(Number(r.TaskID)) : null;
    const cond =
      task && conditions.get(Number((task.TaskConditionID || [])[0]));
    const requirement =
      task && text(task.TaskDesc)
        ? {
            text: text(task.TaskDesc),
            total:
              cond && cond.ParamList
                ? Number(cond.ParamList.finishParam) || 0
                : 0,
          }
        : null;
    return {
      id: Number(r.ItemID),
      item: shown,
      requirement,
      price,
      currency: currency ? item(currency, null) : null,
      bind: currency === BIND_GOLD,
      limit:
        limitNum > 0
          ? {
              kind: Number(r.BuyLimitType) === 3 ? "daily" : "total",
              count: limitNum,
            }
          : null,
      contents:
        Array.isArray(r.DropItemPack) && r.DropItemPack.length
          ? itemList(r.DropItemPack)
          : r.DropID
            ? pool(r.DropID)
            : [],
      desc: text(r.ItemDesc),
    };
  }
  const shopRows = new Map();
  for (const r of items.values()) {
    if (r.ShopType == null || !r.SellTimeStart) continue;
    const key = Number(r.ShopType);
    if (!shopRows.has(key)) shopRows.set(key, []);
    shopRows.get(key).push(r);
  }
  const onSale = (r, from, to) =>
    overlaps(parseTime(r.SellTimeStart), parseTime(r.SellTimeEnd), from, to);

  function drawOf(r) {
    const milestones = new Map();
    for (const x of r.AccumulateConsumeReward || []) {
      if (!milestones.has(x.OpenTimes)) milestones.set(x.OpenTimes, []);
      milestones.get(x.OpenTimes).push(item(x.ItemID, x.ItemNum));
    }
    const normal = [
      ...new Set((r.DropInfo || []).map((x) => x.DropID)),
    ].flatMap(pool);
    return {
      id: Number(r.ConfID),
      own: r.OwnItemID ? item(r.OwnItemID, null) : null,
      desc: String(r.OpenDesc || "").trim(),
      milestones: [...milestones]
        .sort((a, b) => a[0] - b[0])
        .map(([times, list]) => ({ times, items: list })),
      pools: [
        { kind: "normal", items: normal },
        {
          kind: "luck",
          items: r.SingleSpecialDropID ? pool(r.SingleSpecialDropID) : [],
          period: r.SpecialDropConf ? Number(r.SpecialDropConf.Period) || 0 : 0,
        },
      ].filter((p) => p.items.length),
    };
  }
  const draws = new Map();
  for (const r of rowsOf("HolidayActivityConfig.sgs", "NewDrawActivityConf"))
    draws.set(Number(r.ConfID), r);

  function section(tab, from, to) {
    const type = Number(tab.ActivityType) || 0,
      start = parseTime(tab.StartTime),
      end = parseTime(tab.EndTime);
    const lo = Math.max(from, start == null ? from : start),
      hi = Math.min(to, end == null ? to : end);
    const base = {
      id: Number(tab.ConfID),
      name: text(tab.SecondTabName),
      activityType: type,
      start: tab.StartTime || "",
      end: tab.EndTime || "",
    };
    if (type === 33) {
      const list = (tab.ActParam || [])
        .map((id) => draws.get(Number(id)))
        .filter(Boolean)
        .map(drawOf);
      return list.length ? { ...base, kind: "draw", draws: list } : null;
    }
    if (type === 30) {
      // 勋章等页签内专售商品 IsShow=0，限时商品页只列 IsShow 非 0 的。
      const list = (shopRows.get(Number(tab.ShopType)) || [])
        .filter((r) => r.IsShow !== 0 && onSale(r, lo, hi))
        .sort(
          (a, b) =>
            (Number(a.Order) || 0) - (Number(b.Order) || 0) ||
            a.ItemID - b.ItemID,
        )
        .map((r) => goods(r, lo, hi));
      return list.length ? { ...base, kind: "shop", goods: list } : null;
    }
    if (type === 62) {
      // 勋章：ActParam 前两项是每日奖励任务组；勋章道具取自任务条件，商品取包含该勋章的在售道具。
      const blocks = (tab.ActParam || [])
        .slice(0, 2)
        .map((tct) => {
          const rows = taskRows([tct], lo, hi);
          const first = (tasksByType.get(Number(tct)) || [])[0];
          const cond =
            first && conditions.get(Number((first.TaskConditionID || [])[0]));
          const medal =
            cond && cond.ParamList ? Number(cond.ParamList.x) || 0 : 0;
          const goodsRow = medal
            ? [...items.values()].find(
                (r) =>
                  onSale(r, lo, hi) &&
                  (r.DropItemPack || []).some(
                    (x) => Number(x.ItemID) === medal,
                  ),
              )
            : null;
          return rows.length
            ? { goods: goodsRow ? goods(goodsRow, lo, hi) : null, rows }
            : null;
        })
        .filter(Boolean);
      return blocks.length ? { ...base, kind: "medal", blocks } : null;
    }
    const types = [
      tab.TaskClientType,
      ...(type === 38 ? tab.ActParam || [] : []),
    ].filter((x) => Number(x) > 0);
    if (types.length) {
      // 签到（41）：官方按 SignInActivityID（ActParam[0]）取任务。
      const rows = taskRows(
        types,
        lo,
        hi,
        type === 41 ? (tab.ActParam || []).map(Number) : null,
      );
      return rows.length ? { ...base, kind: "tasks", rows } : null;
    }
    return { ...base, kind: "unsupported" };
  }

  function holidayGroups(firsts, from, to, unsupported) {
    const seconds = new Map(
      rowsOf("HolidayActivityConfig.sgs", "HolidaySecondTabConf").map((r) => [
        Number(r.ConfID),
        r,
      ]),
    );
    return firsts
      .map((first) => {
        const sections = [];
        for (const id of first.SecondTabID || []) {
          const tab = seconds.get(Number(id));
          if (
            !tab ||
            !overlaps(
              parseTime(tab.StartTime),
              parseTime(tab.EndTime),
              from,
              to,
            )
          )
            continue;
          const built = section(tab, from, to);
          if (!built) continue;
          if (built.kind === "unsupported")
            unsupported.push({
              group: text(first.FirstTabName),
              tab: built.name,
              activityType: built.activityType,
            });
          else sections.push(built);
        }
        return {
          id: "tab-" + first.ConfID,
          name: text(first.FirstTabName),
          start: first.StartTime || "",
          end: first.EndTime || "",
          sections,
        };
      })
      .filter((g) => g.sections.length);
  }

  // 招贤纳士：ActivityOpenChestConf，每个将池一节。
  function recruitGroup(from, to) {
    const sections = rowsOf(
      "HolidayActivityConfig.sgs",
      "ActivityOpenChestConf",
    )
      .filter(
        (r) =>
          r.ConsumeItemID &&
          overlaps(
            parseTime(r.StartTimeStr),
            parseTime(r.EndTimeStr),
            from,
            to,
          ),
      )
      .sort(
        (a, b) =>
          (Number(a.Sort) || 0) - (Number(b.Sort) || 0) || a.ConfID - b.ConfID,
      )
      .map((r) => {
        const milestones = new Map();
        for (const x of r.LoopChooseRewards || []) {
          if (!milestones.has(x.OpenTimes)) milestones.set(x.OpenTimes, []);
          milestones.get(x.OpenTimes).push(item(x.ItemID, x.ItemNum));
        }
        return {
          id: Number(r.ConfID),
          name: text(r.Name),
          kind: "recruit",
          start: r.StartTimeStr || "",
          end: r.EndTimeStr || "",
          desc: text(r.PreviewTips),
          // LoopChooseRewards 为 N 选 1；LoopChooseLimit 是可完成次数（公告「限完成 n 次」）。
          milestones: [...milestones]
            .sort((a, b) => a[0] - b[0])
            .map(([times, list]) => ({
              times,
              items: list,
              choose: 1,
              limit: { kind: "total", count: Number(r.LoopChooseLimit) || 1 },
            })),
        };
      });
    return sections.length
      ? { id: "recruit", name: "招贤纳士", sections }
      : null;
  }

  // Independent modules can open without a supported HolidaySecondTab.
  // Keep this declaration inside the worker-serialized function.
  const standalone = [
    ["DrawLotsConfig.sgs", "DrawLotsActivityConf", "lots"],
    ["GamePrayConfig.sgs", "PrayForBlessingsConf", "pray"],
    ["HolidayActivityConfig.sgs", "GoldenEggsActivityConf", "eggs"],
    ["CaoChuanBorrowArrowActivityConfig.sgs", "CaoChuanJieJianConf", "boat"],
    ["HolidayActivityConfig.sgs", "ActivitySkinFusionConf", "skin_draw"],
    ["HolidayActivityConfig.sgs", "ActivityAccumulateRebates", "discount"],
    [
      "PictureFindActivityConfig.sgs",
      "PictureFindItemActivityConf",
      "match_tiles",
    ],
    ["HotScoreActivityConfig.sgs", "HotScoreActivityConf", "heat"],
  ]
    .flatMap(([table, list, kind]) =>
      rowsOf(table, list).map((r) => ({
        kind,
        id: Number(r.ConfID || r.ActivityID),
        start: parseTime(r.StartTimeStr),
        end: parseTime(r.EndTimeStr),
        config: r,
      })),
    )
    .filter(
      (x) =>
        x.start != null &&
        x.end != null &&
        x.start <= x.end &&
        x.end - x.start <= 40 * DAY,
    );

  function period(firsts, from, to) {
    const unsupported = [];
    const groups = holidayGroups(firsts, from, to, unsupported);
    const recruit = recruitGroup(from, to);
    if (recruit) groups.push(recruit);
    return {
      start: from,
      end: to,
      groups,
      unsupported,
      specials: standalone.filter((x) => x.start >= from && x.start <= to),
    };
  }

  // ── 官网公告核对 ─────────────────────────────────────────────
  // 公告由原作者的 parseAnnouncement 解析（sections[].facts 文字行、sections[].tables 表格）。
  // 条件归一化后找候选：有一条奖励、N选M、限次全部吻合即「一致」；仅一条候选且不吻合才「有差异」；对不上不标。
  const normName = (s) =>
    String(s || "")
      .replace(/\s/g, "")
      .replace(/（/g, "(")
      .replace(/）/g, ")")
      .replace(/^武将/, "");
  function parseItems(list) {
    return String(list || "")
      .replace(/[。.]$/, "")
      .split(/[、，,]/)
      .map((x) => x.trim())
      .filter(Boolean)
      .map((x) => {
        const m = /^(.*?)[*＊×](\d+)$/.exec(x);
        return { name: normName(m ? m[1] : x), num: m ? Number(m[2]) : 1 };
      });
  }
  const sameItems = (a, b) => {
    const key = (list) =>
      list
        .map((x) => normName(x.name) + "*" + (x.num == null ? 1 : x.num))
        .sort()
        .join("|");
    return key(a) === key(b);
  };
  function condKey(raw) {
    let s = String(raw || "")
      .replace(/\s/g, "")
      .replace(/[（(][^）)]*[）)]/g, "")
      .replace(/[*＊]/g, "")
      .replace(/每日重置[，,]?/g, "")
      .replace(/达到|满|累计|参与|每日|[，,。]/g, "");
    s = s.replace(/^.*夺宝(\d+次)$/, "夺宝$1");
    return s;
  }
  function parseFact(text, sectionName) {
    const parts = String(text).split(/可(?:领取|获得)奖励[：:]/);
    if (parts.length < 2) return null;
    let cond = parts[0].replace(/[，,]\s*$/, "").trim();
    if (!cond || /^(立即|每日)$/.test(cond)) cond = sectionName;
    let tail = parts.slice(1).join("");
    let limit = null,
      choose = null;
    tail = tail.replace(
      /[，,]\s*(每日|累计|活动期间)?限完成(\d+)次[。.]?\s*$/,
      (_, scope, n) => {
        limit = {
          kind: scope === "每日" ? "daily" : "total",
          count: Number(n),
        };
        return "";
      },
    );
    tail = tail.replace(/[，,]\s*(\d+)选(\d+)\s*$/, (_, of, n) => {
      choose = { of: Number(of), count: Number(n) };
      return "";
    });
    return {
      key: condKey(cond),
      keys: [
        condKey(cond),
        condKey(cond).replace(/^纳贤(?=\d)/, "纳贤" + sectionName),
      ],
      items: parseItems(tail),
      choose,
      limit,
      text,
    };
  }
  // limit：行自身限次，用于在同条件多条公告（如累计／每日消费 10000）间先排除限次不符的。
  function verdict(candidates, matches, limit) {
    if (!candidates.length) return null;
    const hit = candidates.find(matches);
    if (hit) return { status: "match", text: hit.text };
    const near =
      candidates.length > 1
        ? candidates.filter(
            (f) => f.limit && limit && sameLimit(f.limit, limit),
          )
        : candidates;
    return near.length === 1 ? { status: "diff", text: near[0].text } : null;
  }
  const sameLimit = (a, b) =>
    !a ||
    !b ||
    (a.kind === b.kind && a.count === b.count) ||
    (a.kind === "unlimited" && !b);
  function rewardMatch(row) {
    return (f) => {
      if (!sameLimit(f.limit, row.limit)) return false;
      if (row.choose)
        return (
          !!f.choose &&
          f.choose.of === row.choose.items.length &&
          f.choose.count === row.choose.count &&
          sameItems(f.items, row.choose.items)
        );
      return !f.choose && sameItems(f.items, row.rewards);
    };
  }
  function annotate(p) {
    if (!p || !official || !Array.isArray(official.articles)) return;
    const article = official.articles.find(
      (a) => a.start <= p.start + DAY && a.end >= p.start,
    );
    if (!article) return;
    p.official = { url: article.url || "", title: text(article.title) };
    const facts = [],
      tables = [];
    for (const s of article.sections || []) {
      for (const line of s.facts || []) {
        const f = parseFact(line, text(s.name));
        if (f) facts.push(f);
      }
      for (const t of s.tables || [])
        tables.push({
          section: text(s.name),
          headers: (t.headers || []).map(text),
          rows: t.rows || [],
        });
    }
    const byKey = (key) => facts.filter((f) => f.keys.includes(key));
    const goodsRows = [];
    for (const t of tables) {
      const name = t.headers.findIndex((h) => /商品名称/.test(h)),
        desc = t.headers.findIndex((h) => /说明/.test(h)),
        price = t.headers.findIndex((h) => /售价/.test(h));
      if (name < 0 || price < 0) continue;
      for (const r of t.rows)
        goodsRows.push({
          name: normName(r[name]),
          desc: text(r[desc]),
          price: text(r[price]),
          text: [r[name], r[desc], r[price]]
            .map(text)
            .filter(Boolean)
            .join(" · "),
        });
    }
    function checkGoods(g) {
      const r = goodsRows.find((x) => x.name === normName(g.item.name));
      if (!r) return null;
      const price = Number((/(\d+)/.exec(r.price) || [])[1]) || 0;
      const bind = !/通用元宝/.test(r.price + r.desc);
      const daily = /每日限购买(\d+)次/.exec(r.desc),
        total = /限购买(\d+)次/.exec(r.desc);
      const limit = daily
        ? { kind: "daily", count: Number(daily[1]) }
        : total
          ? { kind: "total", count: Number(total[1]) }
          : null;
      const content = /购买后可获得(.*?)。/.exec(r.desc);
      const ok =
        price === g.price &&
        bind === g.bind &&
        sameLimit(limit, g.limit) &&
        (!content ||
          !g.contents.length ||
          sameItems(parseItems(content[1]), g.contents));
      return { status: ok ? "match" : "diff", text: r.text };
    }
    // 按天数的表格（每日登录、勋章）：第一列为天数，表头含「会员」的列是会员奖励。
    function dayTable(sectionName) {
      return tables.find(
        (t) =>
          /天数/.test(t.headers[0] || "") &&
          (!sectionName || normName(t.section) === normName(sectionName)),
      );
    }
    function checkDay(table, day, member, rewards) {
      if (!table) return null;
      const r = table.rows.find(
        (x) => Number((/(\d+)/.exec(text(x[0])) || [])[1]) === day,
      );
      if (!r) return null;
      const cells = r
        .slice(1)
        .filter((_, i) => /会员/.test(table.headers[i + 1] || "") === member)
        .map(text)
        .filter(Boolean);
      const items = cells.flatMap(parseItems);
      return {
        status: sameItems(items, rewards) ? "match" : "diff",
        text: [table.headers[0] + " " + text(r[0]), ...cells].join(" · "),
      };
    }
    for (const g of p.groups)
      for (const s of g.sections) {
        if (s.kind === "tasks")
          for (const row of s.rows) {
            const login =
              s.activityType === 18 && /登录第(\d+)天/.exec(row.label);
            row.check = login
              ? checkDay(
                  dayTable(""),
                  Number(login[1]),
                  /会员/.test(row.label),
                  row.rewards,
                )
              : verdict(byKey(condKey(row.label)), rewardMatch(row), row.limit);
          }
        if (s.kind === "shop")
          for (const goods of s.goods) goods.check = checkGoods(goods);
        if (s.kind === "medal")
          for (const b of s.blocks) {
            if (b.goods) b.goods.check = checkGoods(b.goods);
            const table = b.goods ? dayTable(b.goods.item.name) : null;
            b.rows.forEach((row, i) => {
              row.check = checkDay(
                table,
                Number((/\((\d+)\)$/.exec(row.label) || [])[1]) || i + 1,
                false,
                row.rewards,
              );
            });
          }
        if (s.kind === "draw")
          for (const d of s.draws)
            for (const m of d.milestones)
              m.check = verdict(
                byKey("夺宝" + m.times + "次"),
                (f) => !f.choose && sameItems(f.items, m.items),
              );
        if (s.kind === "recruit")
          for (const m of s.milestones)
            m.check = verdict(
              byKey(condKey("纳贤" + s.name + m.times)),
              (f) =>
                sameItems(f.items, m.items) &&
                sameLimit(f.limit, m.limit) &&
                (m.items.length < 2 ||
                  (!!f.choose &&
                    f.choose.of === m.items.length &&
                    f.choose.count === m.choose)),
              m.limit,
            );
      }
  }

  // 期次由活动页签本身划定：只看 40 天以内的限时一级页签，常驻页签（如每日签到）不计入。
  const firsts = rowsOf("HolidayActivityConfig.sgs", "HolidayFirstTabConf")
    .map((r) => ({
      r,
      start: parseTime(r.StartTime),
      end: parseTime(r.EndTime),
    }))
    .filter(
      (x) => x.start != null && x.end != null && x.end - x.start <= 40 * DAY,
    );
  const current = firsts.filter((x) => x.start <= now && x.end >= now);
  const currentEnd = current.length
    ? Math.max(...current.map((x) => x.end))
    : now;
  const later = firsts
    .filter((x) => x.start > now)
    .sort((a, b) => a.start - b.start);
  const nextStart = later.length ? later[0].start : null;
  const next =
    nextStart == null ? [] : later.filter((x) => x.start - nextStart < 2 * DAY);
  const span = (list, fallbackStart, fallbackEnd) => [
    list.length ? Math.min(...list.map((x) => x.start)) : fallbackStart,
    list.length ? Math.max(...list.map((x) => x.end)) : fallbackEnd,
  ];
  const [curFrom, curTo] = span(current, now, now);
  const ongoing = current.length
    ? period(
        current.map((x) => x.r),
        curFrom,
        curTo,
      )
    : null;
  const specialLater = standalone
    .filter((x) => x.start > now)
    .sort((a, b) => a.start - b.start);
  let upcoming = next.length
    ? period(
        next.map((x) => x.r),
        ...span(next, currentEnd, currentEnd),
      )
    : null;
  if (!upcoming && specialLater.length) {
    const first = specialLater[0].start;
    upcoming = period(
      [],
      ...span(
        specialLater.filter((x) => x.start - first < 2 * DAY),
        first,
        first,
      ),
    );
  }
  annotate(ongoing);
  annotate(upcoming);
  return { schema: 1, generatedAt: now, ongoing, upcoming };
}
