const normal = (s) =>
  String(s || "")
    .replace(/\s|[，、。,:：；;（）()＊*×]/g, "")
    .replace(/达到|消费满|可领取奖励|可获得奖励/g, (m) =>
      m === "消费满" ? "消费" : "",
    )
    .replace(/且/g, "");
const textRewards = (refs) =>
  refs.map((r) => r.name + (r.num == null ? "" : ` × ${r.num}`)).join("、");
export function checkOfficial(entry, article) {
  if (!Array.isArray(article?.sections)) return { status: "未核实", detail: "尚无对应期官网公告" };
  const names = activityIdentity(entry);
  const daily = names.name === "每日消费";
  let condition = normal(entry.condition)
    .replace(/每累计/g, "累计")
    .replace(daily ? /^累计消费/ : /$^/, "每日消费");
  if (entry.row?.TaskResetType === 1 && /^每日累计/.test(entry.name))
    condition = "每日" + condition;
  const facts = article.sections.flatMap((s) =>
    s.facts.map((text) => ({ section: s, text })),
  );
  const aliases = {
    祈福有礼: "累计祈福奖励",
    累计充值: "累充活动",
    充值赠礼: "单笔充值",
    长假纪念: "长假纪念活跃",
    领联动皮肤: "升星挑战拿联动皮肤",
    金秋赐福: "金秋赐福",
  };
  const sectionName = aliases[names.name] || names.name;
  const named = facts.filter((f) => f.section.name === sectionName);
  const scope = article.sections.some((s) => s.name === sectionName)
    ? named
    : /\d/.test(condition) && !/登录|官阶/.test(condition)
      ? facts
      : [];
  const candidates = scope.filter((f) => {
    const c = normal(f.text.split(/可领取奖励|可获得奖励/)[0]).replace(
      /每累计/g,
      "累计",
    );
    return c && condition && c === condition;
  });
  if (candidates.length === 1) {
    const match = candidates[0];
    const rewardText =
      match.text
        .split(/可领取奖励[：:]|可获得奖励[：:]/)[1]
        ?.split(/[，,](?:每日|累计|限完成)/)[0] || "";
    // Exact reward comparison only for fixed grants; optional/drop rewards remain unverified.
    const fixed = entry.references.filter((r) => /^TaskReward\[/.test(r.path));
    const choice = /选[一\d]|任选/.test(rewardText);
    let equal = null;
    if (fixed.length && !choice && !fixed.some((r) => r.name === "战功道具")) {
      const pairs = rewardText
        .replace(/[。.]$/, "")
        .split(/[、，,]/)
        .map((x) => x.trim())
        .filter(Boolean);
      const expected = fixed
        .map((r) => JSON.stringify([normal(r.name), Number(r.num ?? 1)]))
        .sort();
      const actual = pairs
        .map((s) => {
          const m = s.match(/^(.*?)[*＊×]\s*(\d+)$/);
          return JSON.stringify([normal(m ? m[1] : s), m ? Number(m[2]) : 1]);
        })
        .sort();
      equal = JSON.stringify(expected) === JSON.stringify(actual);
    }
    const dateOK =
      entry.start >= match.section.start && entry.end <= match.section.end;
    const descReward = (entry.name + " " + entry.description).match(
      /(?:可领取奖励[：:]|可领取\d+次奖励[：:])([^。]+)/,
    )?.[1];
    const staleDescription =
      descReward &&
      /立秋|立夏|腊八|开黑/.test(descReward) &&
      !/立秋|立夏|腊八|开黑/.test(rewardText);
    return {
      status: staleDescription
        ? "描述有差异"
        : equal === false || !dateOK
          ? "有差异"
          : equal === true
            ? "条件/奖励一致"
            : "条件匹配",
      section: match.section.name,
      detail:
        (staleDescription
          ? "配置旧描述与公告不同；实际奖励请对照道具列。"
          : "") + match.text,
      url: article.url,
    };
  }
  const section = article.sections.find(
    (s) => s.name === entry.group || s.name === entry.name,
  );
  return {
    status: section ? "名称匹配" : "未核实",
    detail: section
      ? "公告含同名小活动，具体门槛与奖励仍以逐项核对为准"
      : "官网未匹配到唯一条目",
    url: article.url,
  };
}
export function activityIdentity(entry) {
  if (entry.evidenceType === "announcement" || entry.category === "活动商店")
    return { name: entry.group || entry.name, category: entry.category };
  let name = entry.name.replace(/[（(]\d+[）)]$/, "");
  let category = entry.category;
  if (entry.table === "TaskConf") {
    if (entry.references.some((r) => r.name === "丝路次数"))
      return { name: "丝路任务", category: "其他活动" };
    if (entry.group === "单笔额外赠")
      return {
        name: entry.condition.includes("；") ? "金秋特惠" : "金秋限定额外赠",
        category: "充值",
      };
    if (entry.group === "金秋特惠" && /^拥有.*皮肤/.test(entry.condition))
      return { name: "金秋送爽，佳节献礼！", category: "皮肤夺宝" };
    if (/每累计开启.*礼盒/.test(name))
      return { name: "珍宝助力", category: "珍宝" };
    if (/^累计消费/.test(name)) return { name: "累计消费", category: "消费" };
    if (/^每日消费/.test(name)) return { name: "每日消费", category: "消费" };
    if (/^累计充值/.test(name) && !/激活/.test(name))
      return { name: "累计充值", category: "充值" };
    if (entry.group === "充值赠礼" && /^单笔充值/.test(name))
      return { name: "单笔充值", category: "充值" };
    if (entry.group) name = entry.group;
    else if (/^消耗\d+零件/.test(name)) name = "累计修复奖励";
    else if (/^单笔充值\d+元宝$/.test(name)) name = "丝路充值任务";
    else if (name === "TaskConf") name = entry.condition || "未命名任务";
    if (/祈福有礼/.test(name)) category = "祈福";
    else if (/赐福|充值|单笔额外赠|金秋特惠/.test(name)) category = "充值";
    else if (/消费|金秋红包/.test(name)) category = "消费";
    else if (/联动皮肤|皮肤有礼/.test(name)) category = "皮肤夺宝";
    else if (/活跃|登录|长假|修理|美食/.test(name)) category = "福利任务";
  }
  if (entry.table === "NewDrawActivityConf") {
    const own = entry.references.find((r) => r.path === "OwnItemID")?.name;
    name =
      entry.category === "皮肤返场"
        ? "返场夺宝 · " + (own || entry.id)
        : "夺宝 · " + (own || entry.id);
  }
  if (entry.file?.includes("DrawLots")) category = "签筒";
  return { name, category };
}
export function groupEvents(entries) {
  const groups = new Map();
  for (const entry of entries) {
    const { name, category } = activityIdentity(entry);
    const key = JSON.stringify([category, entry.file, entry.table, name]);
    if (!groups.has(key))
      groups.set(key, {
        key,
        name,
        category,
        start: entry.start,
        end: entry.end,
        entries: [],
      });
    const group = groups.get(key);
    group.start = Math.min(group.start, entry.start);
    group.end = Math.max(group.end, entry.end);
    group.entries.push(entry);
  }
  const result = [...groups.values()];
  for (const g of result)
    g.entries.sort(
      (a, b) =>
        a.start - b.start ||
        (a.condition || a.name).localeCompare(b.condition || b.name, "zh-CN", {
          numeric: true,
        }),
    );
  return result.sort(
    (a, b) =>
      a.category.localeCompare(b.category, "zh-CN") ||
      a.name.localeCompare(b.name, "zh-CN", { numeric: true }),
  );
}
export { textRewards };

export function rewardGroups(entry) {
  if (entry.commerce)
    return [
      { label: "售价", text: entry.commerce.price },
      ...(entry.commerce.originalPrice
        ? [{ label: "原价", text: entry.commerce.originalPrice }]
        : []),
      { label: "商品内容", text: entry.commerce.content },
    ];
  if (entry.catalogRewards) return entry.catalogRewards;
  const refs = entry.references || [];
  const format = (r) =>
    r.name === "战功道具"
      ? `${r.name}（参数 ${r.num}，非已核实数量）`
      : r.name + (r.num === null ? "" : ` × ${r.num}`);
  if (entry.table === "TaskConf")
    return [
      {
        label: "奖励",
        text:
          refs
            .filter((r) => /^TaskReward\[/.test(r.path))
            .map(format)
            .join("、") || "配置未提供固定奖励",
      },
    ];
  const groups = [];
  for (const [key, label] of [
    ["LoopChooseRewards", "累计自选"],
    ["AccumulateConsumeReward", "累计奖励"],
  ]) {
    const tiers = new Map();
    (entry.row[key] || []).forEach((r, i) => {
      const n = r.OpenTimes ?? "?";
      const item = refs.find((ref) => ref.path === `${key}[${i}].ItemID`);
      if (item) tiers.set(n, [...(tiers.get(n) || []), format(item)]);
    });
    for (const [n, items] of tiers)
      groups.push({
        label: `${label} ${n} 次${key === "LoopChooseRewards" ? "（任选 1）" : ""}`,
        text: items.join("、"),
      });
  }
  const consumed = refs.filter(
    (r) => /Consume|Cost/.test(r.path) && !/Reward/.test(r.path),
  );
  if (consumed.length)
    groups.push({
      label: "消耗 / 币种",
      text: consumed.map(format).join("、"),
    });
  const other = refs.filter(
    (r) =>
      !/Consume|Cost|LoopChooseRewards|AccumulateConsumeReward|Audit/.test(
        r.path,
      ),
  );
  if (other.length)
    groups.push({
      label: "关联道具 / 武将",
      text: other.map(format).join("、"),
    });
  return groups.length
    ? groups
    : [{ label: "奖励", text: "请展开奖池或对照官网表格" }];
}
