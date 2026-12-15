// Public announcement records supplement product lists absent from Config.sgs.
// Keep their provenance explicit; announcement facts are never marked as a
// verified client price, inventory, probability, or prediction.
const text = (value) =>
  String(value ?? "")
    .replace(/<[^>]*>/g, "")
    .trim();
export function sectionCategory(section) {
  const name = `${section.major || ""} ${section.name}`;
  if (
    /钜惠商城|商城钜惠|礼包商城|限时商品|皮肤.*直购|特惠商城|叠券折上折|特惠勋章/.test(
      name,
    )
  )
    return "活动商店";
  if (/精品返场|返场夺宝|皮肤返场/.test(name)) return "皮肤返场";
  if (/锦绣商店/.test(name)) return "皮肤夺宝";
  return section.category;
}

export function announcementEntries(period, now) {
  const result = [];
  for (const article of [period.current, period.next].filter(Boolean)) {
    for (const section of article.sections || []) {
      if (
        section.start == null ||
        section.end == null ||
        section.end < section.start ||
        section.end < now ||
        section.start > article.end ||
        section.end < article.start ||
        (article === period.next && section.start < article.start) ||
        section.end - section.start > 31 * 86400000
      )
        continue;
      const category = sectionCategory(section);
      const create = (suffix, data) => ({
        start: section.start,
        end: section.end,
        startRaw: section.startRaw,
        endRaw: section.endRaw,
        file: "官网公告",
        table: "AnnouncementCatalog",
        id: `${article.url}#${section.name}:${suffix}`,
        name: data.name,
        group: section.name,
        category,
        status:
          article === period.next
            ? "下期公告条目"
            : section.start > now
              ? "本期内待开放"
              : "当期公告条目",
        conditionRows: [],
        references: [],
        rewardPools: [],
        row: data,
        condition: data.condition || data.name,
        limit: data.limit || "公告未注明",
        description: data.description || "",
        evidenceType: "announcement",
        verification: {
          status: "公告记录",
          detail:
            "来自官网公告，客户端售卖数据未逐项核实；以游戏实际展示为准。",
          url: article.url,
        },
        ...data,
      });
      for (const [ti, table] of (section.tables || []).entries()) {
        const headers = table.headers.map(text);
        const priceIndex = headers.findIndex((h) =>
          /售价|售卖价格|现价/.test(h),
        );
        const nameIndex = headers.findIndex((h) =>
          /商品|物品|皮肤.*名|^名称$/.test(h),
        );
        // Only the user's activity shop. Exclude prayer/treasure/sign exchanges
        // and ordinary draw-ticket listings even if they use a price column.
        if (category !== "活动商店" || priceIndex < 0 || nameIndex < 0)
          continue;
        const descIndex = headers.findIndex((h) => /说明|描述|内容/.test(h));
        const originalIndex = headers.findIndex((h) => /原价/.test(h));
        const limitIndex = headers.findIndex((h) => /限购|次数/.test(h));
        for (const [ri, cells] of table.rows.entries()) {
          const name = text(cells[nameIndex]),
            price = text(cells[priceIndex]);
          if (!name || !price) continue;
          const description = descIndex < 0 ? "" : text(cells[descIndex]);
          const limit =
            (limitIndex < 0 ? "" : text(cells[limitIndex])) ||
            description.match(
              /(?:每日|每周|本期|活动期间)?限(?:购买|购)\s*\d+\s*(?:次|个|份)?/,
            )?.[0] ||
            "公告未注明";
          const content =
            description.match(/购买后可获得[：:]?([^。]+)/)?.[1] ||
            description ||
            "公告未提供商品内容";
          const requirements = description
            .split(/[。]/)
            .filter((s) => /仅限|须购买|可购买|才购买|充值.*购买/.test(s))
            .join("；");
          const commerce = {
            price,
            originalPrice: originalIndex < 0 ? "" : text(cells[originalIndex]),
            content,
            requirements,
            limit,
          };
          result.push(
            create(`sale:${ti}:${ri}`, {
              name,
              condition: requirements || "活动期间购买",
              description,
              limit,
              commerce,
            }),
          );
        }
      }
      if (category === "皮肤返场") {
        for (const [index, fact] of (section.facts || []).entries()) {
          const match = text(fact).match(
            /^(.*?)，?可(?:领取|获得)奖励[：:]([^。]+)/,
          );
          if (!match) continue;
          result.push(
            create(`reward:${index}`, {
              name: section.name,
              condition: match[1].replace(/[，,]$/, ""),
              description: fact,
              catalogRewards: [{ label: "返场奖励", text: match[2] }],
              limit:
                text(fact).match(/(?:每日|本期)?限完成\s*\d+\s*次/)?.[0] ||
                "公告未注明",
            }),
          );
        }
        for (const [index, note] of (section.notes || []).entries()) {
          const match = text(note).match(
            /^(.+?(?:自选宝箱|自选礼包))[：:]([\s\S]+)$/,
          );
          if (!match) continue;
          result.push(
            create(`choice:${index}`, {
              name: match[1],
              condition: "返场皮肤自选清单（获取条件见返场奖励）",
              description: note,
              catalogRewards: [{ label: "自选内容", text: match[2] }],
              limit: /任选|选其一|选1/.test(match[2])
                ? "任选 1 项"
                : "以公告说明为准",
            }),
          );
        }
        // Preserve official pool data without silently inferring extra odds.
        for (const [ti, table] of (section.tables || []).entries()) {
          const ni = table.headers.findIndex((h) =>
            /道具|皮肤.*名|物品/.test(h),
          );
          const pi = table.headers.findIndex((h) => /概率/.test(h));
          if (ni < 0 || pi < 0) continue;
          result.push(
            create(`pool:${ti}`, {
              name: section.name,
              condition: "官网公示奖池",
              catalogRewards: [
                {
                  label: "公示概率",
                  text: table.rows
                    .map((c) => `${text(c[ni])}：${text(c[pi])}`)
                    .join("\n"),
                },
              ],
              limit: "以公告说明为准",
            }),
          );
        }
      }
    }
  }
  return result;
}
