export function buildGeneralIntelligence(tables, now, upcoming) {
  const rows = (file, key) =>
    Array.isArray(tables[file]?.[key]) ? tables[file][key] : [];
  const clean = (value) =>
    String(value ?? "")
      .replace(/<br\s*\/?\s*>/gi, "\n")
      .replace(/<[^>]*>/g, "")
      .trim();
  const number = (value) =>
    (typeof value === "number" ||
      (typeof value === "string" && value.trim() !== "")) &&
    Number.isFinite(Number(value))
      ? Number(value)
      : null;
  const time = (value) => {
    if (typeof value !== "string" || !value.trim()) return null;
    const match = value.match(
      /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?$/,
    );
    if (match)
      return Date.UTC(
        +match[1],
        +match[2] - 1,
        +match[3],
        +(match[4] || 0) - 8,
        +(match[5] || 0),
        +(match[6] || 0),
      );
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? parsed : null;
  };
  const generals = new Map(
    rows("GameGeneralConfig.sgs", "GeneralConf").map((row) => [
      Number(row.GeneralID),
      row,
    ]),
  );
  const characters = new Map(
    rows("GeneralCards.sgs", "Character").map((row) => [
      Number(row.CharacterId),
      row,
    ]),
  );
  const spells = new Map(
    rows("Skills.sgs", "SpellDesc").map((row) => [Number(row.SpellId), row]),
  );
  const items = new Map(
    rows("GameItemConfig.sgs", "ItemConf").map((row) => [
      Number(row.ItemID),
      row,
    ]),
  );
  const skins = new Map(),
    classicSkins = new Map();
  for (const skin of rows("GeneralSkinInfoConfig.sgs", "SkinConf")) {
    skins.set(Number(skin.SkinID), skin);
    if (Number(skin.SkinGradeType) === 1)
      for (const id of skin.RelationGeneralID || []) {
        if (!classicSkins.has(Number(id))) classicSkins.set(Number(id), skin);
      }
  }
  const generalItems = new Map();
  for (const item of items.values()) {
    if (Number(item.ItemType) !== 4 || !Number(item.GeneralID)) continue;
    const id = Number(item.GeneralID);
    if (!generalItems.has(id)) generalItems.set(id, []);
    generalItems.get(id).push(item);
  }
  const dropGroups = new Map(),
    dropItems = new Map();
  for (const row of rows("ItemPreviewConfig.sgs", "DropConf")) {
    const hidden = new Set((row.ClientFilterDropGroupID || []).map(Number));
    dropGroups.set(
      Number(row.DropID),
      (row.DropGroupID || []).map(Number).filter((id) => !hidden.has(id)),
    );
  }
  for (const row of rows("ItemPreviewConfig.sgs", "DropItemConf")) {
    const id = Number(row.DropGroupID);
    if (!dropItems.has(id)) dropItems.set(id, []);
    dropItems.get(id).push(row);
  }
  const upcomingEvidence = new Map();
  for (const group of upcoming) {
    for (const section of group.entries) {
      const seen = new Set();
      function includeItem(itemId, depth, viaPool = false) {
        const id = Number(itemId),
          key = id + ":" + viaPool;
        if (depth > 10 || seen.has(key)) return;
        seen.add(key);
        const item = items.get(id);
        if (!item) return;
        if (Number(item.ItemType) === 4 && Number(item.GeneralID)) {
          const gid = Number(item.GeneralID);
          if (!upcomingEvidence.has(gid)) upcomingEvidence.set(gid, []);
          upcomingEvidence
            .get(gid)
            .push({
              group: clean(group.name),
              section: clean(section.name),
              item: clean(item.ItemName),
              itemId: id,
              trial: Number(item.IsLimit) === 1 || Number(item.ValidPeriod) > 0,
              viaPool,
              start: section.start ?? group.start,
              end: section.end ?? group.end,
            });
        }
        // 皮肤物品不当成该武将的上线证据。
        if (Number(item.ItemType) === 5) return;
        for (const child of item.DropItemPack || [])
          includeItem(child.ItemID, depth + 1, viaPool);
        if (item.DropID)
          for (const groupId of dropGroups.get(Number(item.DropID)) || []) {
            for (const drop of dropItems.get(groupId) || [])
              if (items.has(Number(drop.DropItemID)))
                includeItem(drop.DropItemID, depth + 1, true);
          }
      }
      // A task ID, payment item or hidden drop group is not release evidence.
      for (const ref of section.references || []) {
        const path = ref.path || "";
        if (
          ref.type === "道具" &&
          ref.resolved &&
          /reward|award|prize|drop|gift|product|pack/i.test(path) &&
          !/(?:^|\.)(?:cost|consume|condition|price|require)/i.test(path)
        )
          includeItem(ref.id, 0);
      }
      for (const pool of section.rewardPools || []) {
        for (const groupId of dropGroups.get(Number(pool.id)) || [])
          for (const item of dropItems.get(groupId) || [])
            includeItem(item.DropItemID, 0, true);
      }
    }
  }
  function details(id) {
    const g = generals.get(id) || {},
      c = characters.get(id) || {};
    const linked = generalItems.get(id) || [];
    const permanent =
      items.get(Number(g.GeneralItemId)) ||
      linked.find((item) => !Number(item.IsLimit) && !Number(item.ValidPeriod));
    const skin =
      skins.get(Number(permanent?.DefaultSkinID)) || classicSkins.get(id);
    const resource = String(skin?.Resource ?? "");
    const portrait =
      /^\d+$/.test(resource) && Number(resource) > 0
        ? "https://web.sanguosha.com/10/pc/res/assets/runtime/general/head/" +
          resource +
          ".png"
        : "";
    let name =
      clean(
        permanent?.ItemName || g.GeneralName || c.Name || linked[0]?.ItemName,
      ) || "未公开姓名 #" + id;
    const displayPrefix = (Array.isArray(g.NamePrefix) ? g.NamePrefix : [])
      .map(clean)
      .join("");
    if (
      displayPrefix &&
      !name.startsWith(displayPrefix) &&
      !name.startsWith("未公开姓名")
    )
      name = displayPrefix + name;
    const skillIds = Array.isArray(c.Spell)
      ? c.Spell
      : (g.SkillDesc || [])
          .map((value) => String(value).split("&")[0])
          .filter((value) => /^\d+$/.test(value));
    return {
      id,
      name,
      portrait,
      rawName: clean(g.GeneralName || c.Name),
      country:
        { 1: "魏", 2: "蜀", 3: "吴", 4: "群", 5: "神" }[
          g.GeneralCountry ?? c.country
        ] || "未公开",
      gender: { 1: "男", 2: "女" }[g.GeneralGender ?? c.gender] || "未公开",
      hp: number(c.hp),
      initialHp: number(c.InitHP) ?? number(c.hp),
      skills: [...new Set(skillIds.map(Number))]
        .filter((id) => id > 0)
        .map((skillId) => {
          const s = spells.get(skillId);
          return {
            id: skillId,
            name: clean(s?.Name) || "未公开技能 #" + skillId,
            description: clean(s?.Desc) || "当前配置未公开技能说明",
          };
        }),
      releaseAt: time(g.SellTimeStartStr),
      releaseRaw: clean(g.SellTimeStartStr),
      trialCards: linked
        .filter(
          (item) =>
            Number(item.IsLimit) === 1 && /体验|试用/.test(item.ItemName || ""),
        )
        .map((item) => ({
          id: Number(item.ItemID),
          name: clean(item.ItemName),
          start: time(item.ExperienceStartTimeStr),
          end: time(item.ExpireTimeStr),
          duration: number(item.ValidPeriod),
        })),
    };
  }
  const day = 86400000,
    horizon = now + 10 * 366 * day;
  // 身份保留界/谋/神/SP 等版本前缀；体验后缀与方案编号不构成新武将。
  function identity(id) {
    const g = generals.get(id) || {},
      d = details(id);
    let name = clean(g.GeneralName || d.name)
      .replace(/[·・\-\s]*(体验|试用|测试).*$/, "")
      .replace(/[一二三四五六七八九十\d]+号$/, "")
      .trim();
    if (!name || /^(未公开姓名|体验)/.test(name)) return "";
    const prefix = (Array.isArray(g.NamePrefix) ? g.NamePrefix : [])
      .map(clean)
      .join("");
    if (prefix && !name.startsWith(prefix)) name = prefix + name;
    return name;
  }
  const released = new Map();
  for (const [id, g] of generals) {
    const linked = generalItems.get(id) || [];
    const playable =
      (g.InRuleType || []).length > 0 && Number(g.GeneralItemId) > 0;
    const date = time(g.SellTimeStartStr);
    if (
      !playable ||
      /体验|试用|测试/.test(g.GeneralName || "") ||
      (date != null && date > now)
    )
      continue;
    // 获取入口的文字“运营活动”本身不是已上线证据；日期或具体获取渠道才是。
    const ways =
      (g.GetValue || []).length > 0 ||
      /武将招募|将星招募|首充|会员专属|列传获取|初始武将|新手赠送|公会商店/.test(
        g.GetTitle || "",
      ) ||
      (Number(g.IsCanGet) === 1 &&
        !!clean(g.GetTips) &&
        !/暂无|敬请|未开放|即将|暂未/.test(g.GetTips));
    if (!(date != null && date <= now) && !ways) continue;
    if (
      !linked.some((item) => !Number(item.IsLimit) && !Number(item.ValidPeriod))
    )
      continue;
    const key = identity(id);
    if (key && !released.has(key))
      released.set(key, {
        id,
        name: details(id).name,
        date,
        basis: date != null ? "正式开放日期已到达" : "已配置正式获取渠道",
      });
  }
  const unreleased = [],
    generalArchive = [];
  for (const id of new Set([
    ...generals.keys(),
    ...characters.keys(),
    ...generalItems.keys(),
  ])) {
    if (!Number.isFinite(id) || id <= 0) continue;
    const g = generals.get(id),
      c = characters.get(id),
      linked = generalItems.get(id) || [];
    const playable =
      !!g &&
      ((Array.isArray(g.InRuleType) &&
        g.InRuleType.length > 0 &&
        Number(g.GeneralItemId) > 0) ||
        linked.length > 0);
    const detail = details(id);
    const future =
      playable && detail.releaseAt != null && detail.releaseAt > now;
    const trialName = playable && /体验|试用|测试/.test(g?.GeneralName || "");
    const experienceOnly =
      playable &&
      !detail.releaseAt &&
      !g?.GetTitle &&
      !(g?.GetValue || []).length &&
      detail.trialCards.some((item) => item.start != null);
    const preset = !g && c?.exType != null && (c.Spell || []).length > 0;
    if (!future && !trialName && !experienceOnly && !preset) continue;
    if (detail.releaseAt != null && detail.releaseAt <= now) continue;
    const trial = trialName || experienceOnly;
    const evidence = upcomingEvidence.get(id) || [];
    const permanentEvidence = evidence.filter((entry) => !entry.trial);
    const soon = permanentEvidence.length > 0;
    const scheduled = future && detail.releaseAt < horizon;
    const trialTimes = detail.trialCards
      .flatMap((item) => [item.start])
      .filter((value) => value != null && value < horizon);
    const trialAt = trialTimes.length ? Math.max(...trialTimes) : null;
    const related = released.get(identity(id));
    const recentTrial = detail.trialCards.some(
      (item) =>
        item.start != null &&
        item.start >= now - 180 * day &&
        item.start < horizon &&
        (item.start <= now || item.start < now + 90 * day),
    );
    const historical =
      related ||
      (trialAt != null && !recentTrial && !scheduled && !evidence.length);
    const uncertain =
      !historical && !scheduled && !recentTrial && !evidence.length;
    const timelineAt = scheduled ? detail.releaseAt : trialAt;
    const record = {
      ...detail,
      trial,
      soon,
      nextTrial: !soon && evidence.some((entry) => entry.trial),
      evidence,
      category: historical
        ? "history"
        : uncertain
          ? "uncertain"
          : trial
            ? "trial"
            : "unreleased",
      status: related
        ? "已上线关联记录"
        : historical
          ? "历史体验记录"
          : uncertain
            ? "待确认"
            : trial
              ? "体验武将"
              : "未上线",
      reason: related
        ? `同版本武将 ${related.name}（${related.id}）${related.basis}；此记录可能为旧体验或调整方案，不计入未上线`
        : historical
          ? "体验开始已超过 180 天，暂无新日程或下期关联，移入历史记录"
          : uncertain
            ? preset
              ? "只有战斗资料，暂时没看到体验或开放时间"
              : "只有占位日期或缺少有效时间，暂不计入未上线"
            : trial
              ? "近 180 天体验记录，尚未匹配到已上线的同版本武将"
              : "正式开放时间尚未到达",
      scheduled,
      relatedReleased: related || null,
      timelineAt,
      timelineSource: scheduled
        ? "正式开放"
        : trialAt != null
          ? "体验开始"
          : "时间未知",
      timelineMonth:
        timelineAt == null
          ? "unknown"
          : new Date(timelineAt + 8 * 3600000).toISOString().slice(0, 7),
    };
    if (related) {
      record.soon = false;
      record.nextTrial = false;
    }
    (historical || uncertain ? generalArchive : unreleased).push(record);
  }
  const compare = (a, b) =>
    Number(b.soon) - Number(a.soon) ||
    Number(b.nextTrial) - Number(a.nextTrial) ||
    (b.timelineAt || 0) - (a.timelineAt || 0) ||
    a.name.localeCompare(b.name, "zh-CN") ||
    a.id - b.id;
  unreleased.sort(compare);
  generalArchive.sort(compare);
  const scoreRows = rows(
    "FightLandlordConfig.sgs",
    "GameFightLord2022GeneralConf",
  );
  const alternateScores = new Map(
    rows("AthleticsSeasonConf.sgs", "AthleticGeneralConf").map((row) => [
      Number(row.GeneralID),
      row,
    ]),
  );
  const landlord = scoreRows
    .map((row) => {
      const id = Number(row.GeneralID),
        detail = details(id);
      const matchScore = number(
        alternateScores.get(id)?.FightLandlordMatchScore,
      );
      return {
        id,
        name: clean(row.GeneralName) || detail.name,
        portrait: detail.portrait,
        aliases: detail.rawName + " " + detail.name,
        displayScore: number(row.GeneralScore),
        matchScore,
      };
    })
    .filter((row) => Number.isFinite(row.id) && row.id > 0);
  return {
    schema: 4,
    generatedAt: now,
    unreleased,
    generalArchive,
    landlord,
    coverage: {
      generals: generals.size,
      characters: characters.size,
      skills: spells.size,
      items: items.size,
      landlord: scoreRows.length,
      hasGeneralTables:
        !!tables["GameGeneralConfig.sgs"] && !!tables["GeneralCards.sgs"],
      hasLandlordTable: Array.isArray(
        tables["FightLandlordConfig.sgs"]?.GameFightLord2022GeneralConf,
      ),
      hasAdjustedScores: Array.isArray(
        tables["AthleticsSeasonConf.sgs"]?.AthleticGeneralConf,
      ),
      hasUpcomingActivities: upcoming.length > 0,
    },
  };
}
