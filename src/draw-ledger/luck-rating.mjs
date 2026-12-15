import { FAMILIES } from "./catalog.mjs";
import { isGeneralRecruitPool } from "./special-stats.mjs";

const JADE_ITEM_ID = 760770;
const JADE_FRAGMENT_ID = 761550;

export const SHARE_BRAND_FOOTER = "观星问计·作者CDphantom";
export const DEFAULT_SHARE_THEME = "light";
export const SHARE_THEMES = Object.freeze(["light", "dark"]);
export const DEFAULT_TITLE_PACK = "classic";
export const MAX_SHARE_NAME_LENGTH = 16;
export const LOW_SAMPLE_THRESHOLD = 10;

export const SHAREABLE_SINGLE_POOL_CATEGORIES = Object.freeze([
  "recruit",
  "pray",
  "skin",
  "jade-box",
]);

const SHAREABLE_SET = new Set(SHAREABLE_SINGLE_POOL_CATEGORIES);

const TIER_ORDER = Object.freeze(["S", "A", "B", "C", "D", "E"]);

const OFFICIAL_RATES = Object.freeze({
  recruit: Object.freeze({
    rate: 0.005,
    defaultPity: 120,
    unhitHighDraws: 60,
    unit: "抽",
  }),
  skin: Object.freeze({
    rate: 0.004,
    unhitHighDraws: 120,
    unit: "抽",
  }),
  pray: Object.freeze({
    rate: 0.001,
    unhitHighDraws: 300,
    loveKnotCritMin: 200,
    unit: "抽",
  }),
  "jade-box": Object.freeze({
    generalRate: 0.00042,
    jadeRate: 0.00099,
    fragmentExpectedPerBox: 0.0196,
    unhitHighBoxes: 100,
    pityGiftStep: 50,
    unit: "盒",
  }),
});

export const TITLE_PACKS = Object.freeze({
  classic: Object.freeze({
    id: "classic",
    label: "观星雅称版",
    tiers: Object.freeze({
      S: Object.freeze({
        title: "天命欧皇",
        seal: "天命",
        quote: "观星吉兆拉满，别人刚热身你已收工！",
      }),
      A: Object.freeze({
        title: "星宿眷顾",
        seal: "眷顾",
        quote: "稳稳提前落袋，今天宜抽卡不宜停手。",
      }),
      B: Object.freeze({
        title: "小有欧气",
        seal: "欧气",
        quote: "比保底省下一大截，已经赢在起跑线。",
      }),
      C: Object.freeze({
        title: "稳健发挥",
        seal: "稳健",
        quote: "不偏不倚，属于正常人的观星轨迹。",
      }),
      D: Object.freeze({
        title: "保底战神",
        seal: "保底",
        quote: "天道酬勤，一抽不多一抽不少，保底最踏实。",
      }),
      E: Object.freeze({
        title: "非气护体",
        seal: "非酋",
        quote: "星象暂暗，建议洗把脸明天再战！",
      }),
      "low-sample": Object.freeze({
        title: "浅尝观星",
        seal: "试水",
        quote: "目前抽数较少，多抽几轮再来看手气吧。",
      }),
    }),
  }),
  empire: Object.freeze({
    id: "empire",
    label: "主公玩梗版",
    tiers: Object.freeze({
      S: Object.freeze({
        title: "恭喜爹可以称帝了",
        seal: "称帝",
        quote: "如此天命之姿，这把直接黄袍加身！",
      }),
      A: Object.freeze({
        title: "狗托可是帝王之征啊",
        seal: "帝征",
        quote: "提前出货气势如虹，主公这手气不讲道理！",
      }),
      B: Object.freeze({
        title: "二者为主公道喜",
        seal: "道喜",
        quote: "稳稳拿下好彩头，全营上下同喜同贺。",
      }),
      C: Object.freeze({
        title: "竟然不狗托！",
        seal: "平常",
        quote: "既没上天也没入地，竟是罕见的正常发挥。",
      }),
      D: Object.freeze({
        title: "败兵必哀",
        seal: "败兵",
        quote: "一路拉满才见结果，但好歹稳稳落袋为安。",
      }),
      E: Object.freeze({
        title: "哀兵必胜！",
        seal: "哀兵",
        quote: "此刻非气攒到极点，下一发必是翻盘之时！",
      }),
      "low-sample": Object.freeze({
        title: "主公暂且试水",
        seal: "试水",
        quote: "兵马未动先探虚实，多抽几轮再论输赢。",
      }),
    }),
  }),
});

export const TITLE_PACK_IDS = Object.freeze(Object.keys(TITLE_PACKS));

export function normalizeShareName(raw, maxLen = MAX_SHARE_NAME_LENGTH) {
  if (typeof raw !== "string") return "";
  const limit =
    Number.isInteger(maxLen) && maxLen > 0 ? maxLen : MAX_SHARE_NAME_LENGTH;
  const cleaned = raw
    .replace(/[\r\n\t]+/g, " ")
    .replace(/[\p{Cc}\p{Cf}]/gu, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return "";
  return Array.from(cleaned).slice(0, limit).join("").trim();
}

export function normalizeShareOptions(options = {}) {
  const titlePack = Object.prototype.hasOwnProperty.call(
    TITLE_PACKS,
    options?.titlePack,
  )
    ? options.titlePack
    : DEFAULT_TITLE_PACK;
  const theme = SHARE_THEMES.includes(options?.theme)
    ? options.theme
    : DEFAULT_SHARE_THEME;
  return {
    titlePack,
    theme,
    customName: normalizeShareName(options?.customName),
    hideDetails: options?.hideDetails !== false,
    showBasis: options?.showBasis !== false,
    showDate: Boolean(options?.showDate),
  };
}

export function sharePoolCategory(pool) {
  if (!pool) return "other";
  if (
    isGeneralRecruitPool(pool) ||
    pool.category === "general-recruit"
  )
    return "general-recruit";
  if (pool.periodStart == null && !pool.month) return "pending";
  if (pool.category === "recruit" || pool.family === "recruit")
    return "recruit";
  if (pool.family === "skin") return "skin";
  if (pool.family === "pray") return "pray";
  if (pool.family === "jade-box") return "jade-box";
  if (pool.family === "resource-box") return "resource-box";
  if (
    pool.family === "wheel" ||
    pool.family === "wheel-new" ||
    pool.family === "wheel-phoenix"
  )
    return "wheel";
  return pool.periodStart == null ? "pending" : "other";
}

function poolDisplayName(pool) {
  return (
    pool?.name ||
    FAMILIES[pool?.family] ||
    "未命名活动池"
  );
}

function unitForCategory(category) {
  if (category === "jade-box") return "盒";
  if (category === "resource-box") return "箱";
  return "抽";
}

function formatHitRange(hit, category) {
  const unit = unitForCategory(category);
  if (hit.exact || hit.firstDraw === hit.lastDraw)
    return `第 ${hit.firstDraw} ${unit}`;
  const groupText = category === "jade-box" ? "本次连开内" : "这次十连内";
  return `第 ${hit.firstDraw}–${hit.lastDraw} ${unit}（${groupText}）`;
}

function chinaDateText(ms) {
  const date = new Date(Number(ms) + 8 * 3600000);
  if (!Number.isFinite(date.getTime())) return "";
  return date.toISOString().slice(0, 10);
}

function chinaMonthText(ms) {
  const day = chinaDateText(ms);
  return day ? day.slice(0, 7) : "";
}

function poolPeriodLabel(pool) {
  if (pool?.month) return `按月 · ${pool.month}`;
  if (pool?.periodStart != null && pool?.periodEnd != null) {
    const start = chinaDateText(pool.periodStart);
    const end = chinaDateText(pool.periodEnd);
    if (start && end) return `${start} — ${end}`;
  }
  if (pool?.pendingDay) return `待归期 · ${pool.pendingDay}`;
  return "活动期未知";
}

function cumulativeProbability(draws, rate) {
  if (!Number.isFinite(draws) || draws <= 0 || !Number.isFinite(rate) || rate <= 0)
    return 0;
  if (rate >= 1) return 1;
  return 1 - Math.pow(1 - rate, draws);
}

function tierFromCumulative(prob) {
  if (prob <= 0.05) return "S";
  if (prob <= 0.18) return "A";
  if (prob <= 0.35) return "B";
  return "C";
}

function formatPercent(prob) {
  if (!Number.isFinite(prob)) return "";
  const pct = prob * 100;
  if (pct < 0.1 && pct > 0) return `${pct.toFixed(2)}%`;
  return `${pct.toFixed(1)}%`;
}

function resolveTierMeta(tier, titlePack) {
  const classic = TITLE_PACKS.classic.tiers[tier] || TITLE_PACKS.classic.tiers.C;
  const empire = TITLE_PACKS.empire.tiers[tier] || TITLE_PACKS.empire.tiers.C;
  const active = titlePack === "empire" ? empire : classic;
  const meterIndex = TIER_ORDER.indexOf(tier);
  return {
    tier,
    meterIndex: meterIndex >= 0 ? meterIndex : null,
    title: active.title,
    seal: active.seal,
    quote: active.quote,
    titles: {
      classic: { title: classic.title, seal: classic.seal, quote: classic.quote },
      empire: { title: empire.title, seal: empire.seal, quote: empire.quote },
    },
  };
}

function positiveTotalDraws(pool, batches) {
  const fromPool = Number(pool?.totalDraws);
  if (Number.isFinite(fromPool) && fromPool > 0) return Math.floor(fromPool);
  if (Array.isArray(batches) && batches.length) {
    return batches.reduce(
      (sum, batch) => sum + (Number.isFinite(batch?.count) && batch.count > 0 ? batch.count : 0),
      0,
    );
  }
  return 0;
}

export function canShareSinglePool(pool) {
  if (!pool) {
    return {
      eligible: false,
      category: "other",
      reason: "请先选择一个抽卡活动池。",
    };
  }
  const category = sharePoolCategory(pool);
  if (!SHAREABLE_SET.has(category)) {
    const labelMap = {
      "general-recruit": "武将／将星招募只统计转换将符，不做单池欧非定级",
      "resource-box": "三国资源宝箱无统一官方概率表，不做单池欧非定级",
      wheel: "转盘／夺宝各期概率不统一，暂不支持单池欧非定级",
      pending: "待归期记录尚未确认所属活动期规则，暂不支持单池欧非定级",
      other: "该类活动暂无统一官方概率，暂不支持单池欧非定级",
    };
    const prefix = labelMap[category] || "该池暂不支持单池欧非定级";
    return {
      eligible: false,
      category,
      reason: `${prefix}；可使用「导出本期活动抽卡总结」一起导出。`,
    };
  }
  if (
    category === "skin" &&
    pool.keyRules &&
    Array.isArray(pool.keyRules.prizes) &&
    pool.keyRules.prizes.length === 0
  ) {
    return {
      eligible: false,
      category,
      reason: "该锦绣副池未配置主推皮肤奖项，暂不评定单池欧非；可使用「导出本期活动抽卡总结」导出。",
    };
  }
  const total = Number(pool.totalDraws);
  if (Number.isFinite(total) && total <= 0) {
    return {
      eligible: false,
      category,
      reason: "该池暂无有效抽卡记录。",
    };
  }
  return { eligible: true, category, reason: "" };
}

function filterMainHits(pool, keyHits, excludeIds = []) {
  const list = Array.isArray(keyHits) ? keyHits : [];
  const excluded = new Set(excludeIds);
  const rulesPrizes = Array.isArray(pool?.keyRules?.prizes)
    ? pool.keyRules.prizes.filter((id) => !excluded.has(id))
    : null;
  if (rulesPrizes && rulesPrizes.length > 0) {
    const allowed = new Set(rulesPrizes);
    return list.filter((hit) => allowed.has(hit.id));
  }
  return list.filter((hit) => !excluded.has(hit.id));
}

function detectMultiHitBadges(mainHits, batches, category) {
  const badges = [];
  if (mainHits.length) {
    const first = mainHits[0];
    if (first.exact && first.firstDraw === 1) {
      badges.push({ id: "one-shot", text: "一发入魂", style: "crimson" });
    }
    const byBatch = new Map();
    let totalMainCount = 0;
    for (const hit of mainHits) {
      const qty =
        Number.isFinite(hit.quantity) && hit.quantity > 0 ? hit.quantity : 1;
      totalMainCount += qty;
      const bKey = hit.batchId || `${hit.firstDraw}:${hit.lastDraw}`;
      byBatch.set(bKey, (byBatch.get(bKey) || 0) + qty);
    }
    const hasDoubleInBatch = [...byBatch.values()].some((cnt) => cnt >= 2);
    if (hasDoubleInBatch) {
      badges.push({ id: "double-hit", text: "双黄蛋", style: "crimson" });
    } else if (totalMainCount >= 2) {
      badges.push({ id: "multi-hit", text: "连环出货", style: "gold" });
    }
  }
  // Detect mid-pool recording if first recorded batch does not start at draw 1
  if (Array.isArray(batches) && batches.length > 0 && batches[0]?.firstDraw > 1) {
    badges.push({ id: "mid-pool", text: "半路记账", style: "slate" });
  }
  void category;
  return badges;
}

function detectPrayLoveKnotCrit(pool, batches, keyHits) {
  const loveKnotId = pool?.keyRules?.loveKnotId;
  if (!loveKnotId) return null;
  let maxSingle = 0;
  let bestHit = null;
  if (Array.isArray(batches) && batches.length > 0) {
    for (const batch of batches) {
      for (const item of batch?.items || []) {
        if (
          item?.id === loveKnotId &&
          Number.isFinite(item.quantity) &&
          item.quantity >= OFFICIAL_RATES.pray.loveKnotCritMin
        ) {
          if (item.quantity > maxSingle) {
            maxSingle = item.quantity;
            bestHit = {
              id: item.id,
              name: item.name || "同心结",
              quantity: item.quantity,
              exact: batch.firstDraw === batch.lastDraw,
              firstDraw: batch.firstDraw,
              lastDraw: batch.lastDraw,
            };
          }
        }
      }
    }
  } else if (Array.isArray(keyHits)) {
    for (const hit of keyHits) {
      if (
        hit?.id === loveKnotId &&
        Number.isFinite(hit.quantity) &&
        hit.quantity >= OFFICIAL_RATES.pray.loveKnotCritMin &&
        hit.exact
      ) {
        if (hit.quantity > maxSingle) {
          maxSingle = hit.quantity;
          bestHit = hit;
        }
      }
    }
  }
  return bestHit ? { maxSingle, hit: bestHit } : null;
}

function evaluateTenPullBoundary(hit, rate, pityThreshold = null, unit = "抽") {
  if (!hit || hit.exact || hit.firstDraw === hit.lastDraw) {
    return { crossed: false, note: "" };
  }
  const tierAt = (n) =>
    pityThreshold && n >= pityThreshold
      ? "D"
      : tierFromCumulative(cumulativeProbability(n, rate));
  const startTier = tierAt(hit.firstDraw);
  const endTier = tierAt(hit.lastDraw);
  const groupText = unit === "盒" ? "本次连开" : "本次十连";
  if (startTier !== endTier) {
    return {
      crossed: true,
      note: `${groupText}横跨档位，按末尾第 ${hit.lastDraw} ${unit}保守评定`,
    };
  }
  return {
    crossed: false,
    note: `按${groupText}末尾第 ${hit.lastDraw} ${unit}保守评定`,
  };
}

function resolveRecruitPity(pool, options) {
  const candidate = Number(options?.pityThreshold ?? pool?.pityThreshold);
  if (candidate === 100 || candidate === 120) return candidate;
  return OFFICIAL_RATES.recruit.defaultPity;
}

function rateRecruit(pool, batches, keyHits, opts, rawOptions) {
  const cfg = OFFICIAL_RATES.recruit;
  const totalDraws = positiveTotalDraws(pool, batches);
  const pity = resolveRecruitPity(pool, rawOptions);
  const mainHits = filterMainHits(pool, keyHits);
  const badges = detectMultiHitBadges(mainHits, batches, "recruit");
  if (rawOptions?.midPoolStart && !badges.some((b) => b.id === "mid-pool")) {
    badges.push({ id: "mid-pool", text: "半路记账", style: "slate" });
  }

  let tier;
  let prob = null;
  let conservativeDraw = null;
  let tenPull = { crossed: false, note: "" };
  let stats;

  if (mainHits.length > 0) {
    const first = mainHits[0];
    conservativeDraw = first.lastDraw;
    prob = cumulativeProbability(conservativeDraw, cfg.rate);
    tenPull = evaluateTenPullBoundary(first, cfg.rate, pity, "抽");
    if (conservativeDraw >= pity) {
      tier = "D";
      badges.unshift({
        id: "pity-hit",
        text: `达 ${pity} 抽保底档位`,
        style: "slate",
      });
    } else {
      tier = tierFromCumulative(prob);
      if (first.exact && conservativeDraw === pity - 1) {
        badges.push({ id: "one-short", text: "极限差一抽", style: "crimson" });
      }
      badges.push({
        id: "prob-badge",
        text: `理论概率约 ${formatPercent(prob)}`,
        style: "gold",
      });
    }
    const saved = Math.max(0, pity - conservativeDraw);
    stats = [
      { label: "累计抽数", value: `${totalDraws} 抽`, sub: "本机记录总数" },
      {
        label: "首次出货",
        value: first.exact
          ? `第 ${first.firstDraw} 抽`
          : `第 ${first.firstDraw}–${first.lastDraw} 抽`,
        sub: first.exact ? "单抽直接命中" : "这次十连内命中",
      },
      {
        label: "对比保底",
        value: saved > 0 ? `省 ${saved} 抽` : "已达保底线",
        sub: `按 ${pity} 抽保底参考`,
      },
    ];
  } else if (totalDraws < LOW_SAMPLE_THRESHOLD) {
    tier = "low-sample";
    stats = [
      { label: "累计抽数", value: `${totalDraws} 抽`, sub: "样本较少暂不定级" },
      { label: "主推命中", value: "0 次", sub: "暂未出货" },
      { label: "保底参考", value: `${pity} 抽`, sub: "累计自选档位" },
    ];
  } else if (totalDraws >= pity) {
    tier = "D";
    const pityShare = 1 - cumulativeProbability(pity - 1, cfg.rate);
    badges.unshift({
      id: "pity-full",
      text: `满 ${pity} 抽保底档 · 约 ${formatPercent(pityShare)} 玩家同路`,
      style: "slate",
    });
    stats = [
      { label: "累计抽数", value: `${totalDraws} 抽`, sub: "已达保底线" },
      { label: "出货方式", value: "保底自选", sub: `满 ${pity} 抽可自选` },
      { label: "提前命中", value: "0 次", sub: `前 ${pity - 1} 抽未自然出` },
    ];
  } else if (totalDraws >= cfg.unhitHighDraws) {
    tier = "E";
    prob = cumulativeProbability(totalDraws, cfg.rate);
    badges.unshift({
      id: "unhit-deep",
      text: `${totalDraws} 抽未出主推`,
      style: "slate",
    });
    stats = [
      { label: "累计抽数", value: `${totalDraws} 抽`, sub: "本机记录总数" },
      { label: "主推命中", value: "0 次", sub: "暂未出货" },
      { label: "距保底线", value: `差 ${pity - totalDraws} 抽`, sub: `按 ${pity} 抽保底参考` },
    ];
  } else {
    tier = "C";
    stats = [
      { label: "累计抽数", value: `${totalDraws} 抽`, sub: "正常试水区间" },
      { label: "主推命中", value: "0 次", sub: "暂未出货" },
      { label: "距保底线", value: `差 ${pity - totalDraws} 抽`, sub: `按 ${pity} 抽保底参考` },
    ];
  }

  return {
    tier,
    badges,
    stats,
    mainHits,
    extraHits: [],
    probability: {
      officialRate: cfg.rate,
      cumulative: prob,
      percentText: prob == null ? "" : formatPercent(prob),
      conservativeDraw,
      tenPullBoundaryCrossed: tenPull.crossed,
      tenPullNote: tenPull.note,
    },
    basis: `官网概率依据：招贤纳士单抽主推武将 0.50%，常见累计 100／120 抽可自选保底（本卡按 ${pity} 抽参考）。仅按本机记录与官方理论概率测算，不代表全服排名。`,
  };
}

function rateSkin(pool, batches, keyHits, opts, rawOptions) {
  const cfg = OFFICIAL_RATES.skin;
  const totalDraws = positiveTotalDraws(pool, batches);
  const pity =
    Number.isInteger(rawOptions?.pityThreshold) && rawOptions.pityThreshold > 0
      ? rawOptions.pityThreshold
      : null;
  const mainHits = filterMainHits(pool, keyHits);
  const badges = detectMultiHitBadges(mainHits, batches, "skin");
  if (rawOptions?.midPoolStart && !badges.some((b) => b.id === "mid-pool")) {
    badges.push({ id: "mid-pool", text: "半路记账", style: "slate" });
  }

  let tier;
  let prob = null;
  let conservativeDraw = null;
  let tenPull = { crossed: false, note: "" };
  let stats;

  if (mainHits.length > 0) {
    const first = mainHits[0];
    conservativeDraw = first.lastDraw;
    prob = cumulativeProbability(conservativeDraw, cfg.rate);
    tenPull = evaluateTenPullBoundary(first, cfg.rate, pity, "抽");
    if (pity && conservativeDraw >= pity) {
      tier = "D";
      badges.unshift({ id: "skin-pity", text: "触发故人保底", style: "slate" });
    } else {
      tier = tierFromCumulative(prob);
      badges.push({
        id: "prob-badge",
        text: `基础理论概率约 ${formatPercent(prob)}`,
        style: "gold",
      });
    }
    stats = [
      { label: "累计寻觅", value: `${totalDraws} 抽`, sub: "本机记录总数" },
      {
        label: "大奖出货",
        value: first.exact
          ? `第 ${first.firstDraw} 抽`
          : `第 ${first.firstDraw}–${first.lastDraw} 抽`,
        sub: first.exact ? "单抽命中" : "这次十连内命中",
      },
      {
        label: "主奖命中",
        value: `${mainHits.reduce((s, h) => s + (h.quantity || 1), 0)} 次`,
        sub: "锦绣主推大奖",
      },
    ];
  } else if (totalDraws < LOW_SAMPLE_THRESHOLD) {
    tier = "low-sample";
    stats = [
      { label: "累计寻觅", value: `${totalDraws} 抽`, sub: "样本较少暂不定级" },
      { label: "主奖命中", value: "0 次", sub: "暂未出大奖" },
      { label: "基础概率", value: "0.40%", sub: "相知翻倍 · 故人必出" },
    ];
  } else if (totalDraws >= cfg.unhitHighDraws) {
    tier = "E";
    prob = cumulativeProbability(totalDraws, cfg.rate);
    badges.unshift({
      id: "skin-unhit-deep",
      text: `${totalDraws} 抽未出大奖`,
      style: "slate",
    });
    stats = [
      { label: "累计寻觅", value: `${totalDraws} 抽`, sub: "本机记录总数" },
      { label: "主奖命中", value: "0 次", sub: "暂未出大奖" },
      { label: "基础理论", value: `约 ${formatPercent(prob)}`, sub: "按基础 0.40% 估算" },
    ];
  } else {
    tier = "C";
    stats = [
      { label: "累计寻觅", value: `${totalDraws} 抽`, sub: "正常寻觅区间" },
      { label: "主奖命中", value: "0 次", sub: "暂未出大奖" },
      { label: "基础概率", value: "0.40%", sub: "相知翻倍 · 故人必出" },
    ];
  }

  return {
    tier,
    badges,
    stats,
    mainHits,
    extraHits: [],
    probability: {
      officialRate: cfg.rate,
      cumulative: prob,
      percentText: prob == null ? "" : formatPercent(prob),
      conservativeDraw,
      tenPullBoundaryCrossed: tenPull.crossed,
      tenPullNote: tenPull.note,
    },
    basis:
      "官网概率依据：锦绣大奖基础单抽概率 0.40%，好感度达「相知」翻倍至 0.80%，达「故人」下次必出（具体好感度档位以当期规则为准）。本卡按基础概率与本机记录测算，不代表全服排名。",
  };
}

function ratePray(pool, batches, keyHits, opts, rawOptions) {
  const cfg = OFFICIAL_RATES.pray;
  const totalDraws = positiveTotalDraws(pool, batches);
  const loveKnotId = pool?.keyRules?.loveKnotId || null;
  const generalHits = filterMainHits(
    pool,
    keyHits,
    loveKnotId ? [loveKnotId] : [],
  );
  const badges = detectMultiHitBadges(generalHits, batches, "pray");
  const loveKnotCrit = detectPrayLoveKnotCrit(pool, batches, keyHits);
  if (loveKnotCrit) {
    badges.push({
      id: "love-knot-crit",
      text: `同心暴击 ×${loveKnotCrit.maxSingle}`,
      style: "crimson",
    });
  }
  if (rawOptions?.midPoolStart && !badges.some((b) => b.id === "mid-pool")) {
    badges.push({ id: "mid-pool", text: "半路记账", style: "slate" });
  }

  let tier;
  let prob = null;
  let conservativeDraw = null;
  let tenPull = { crossed: false, note: "" };
  let stats;

  if (generalHits.length > 0) {
    const first = generalHits[0];
    conservativeDraw = first.lastDraw;
    prob = cumulativeProbability(conservativeDraw, cfg.rate);
    tenPull = evaluateTenPullBoundary(first, cfg.rate, null, "抽");
    tier = tierFromCumulative(prob);
    badges.push({
      id: "prob-badge",
      text: `理论概率约 ${formatPercent(prob)}`,
      style: "gold",
    });
    stats = [
      { label: "累计抽数", value: `${totalDraws} 抽`, sub: "本机记录总数" },
      {
        label: "首次出将",
        value: first.exact
          ? `第 ${first.firstDraw} 抽`
          : `第 ${first.firstDraw}–${first.lastDraw} 抽`,
        sub: first.exact ? "单抽命中祈福将" : "这次十连内命中",
      },
      {
        label: "大额同心结",
        value: loveKnotCrit ? `${loveKnotCrit.maxSingle} ×1+` : "未触发",
        sub: loveKnotCrit ? "单条 ≥200 亮标" : "单条 200／300 档",
      },
    ];
  } else if (totalDraws < LOW_SAMPLE_THRESHOLD) {
    tier = "low-sample";
    stats = [
      { label: "累计抽数", value: `${totalDraws} 抽`, sub: "样本较少暂不定级" },
      { label: "祈福武将", value: "0 位", sub: "暂未直接出将" },
      {
        label: "大额同心结",
        value: loveKnotCrit ? `${loveKnotCrit.maxSingle} 档` : "无",
        sub: "单条 ≥200 亮标",
      },
    ];
  } else if (totalDraws >= cfg.unhitHighDraws) {
    tier = "E";
    prob = cumulativeProbability(totalDraws, cfg.rate);
    badges.unshift({
      id: "pray-unhit-deep",
      text: `${totalDraws} 抽未出武将`,
      style: "slate",
    });
    stats = [
      { label: "累计抽数", value: `${totalDraws} 抽`, sub: "本机记录总数" },
      { label: "祈福武将", value: "0 位", sub: "暂未直接出将" },
      {
        label: "大额同心结",
        value: loveKnotCrit ? `${loveKnotCrit.maxSingle} 档` : "无",
        sub: loveKnotCrit ? "同心结单条高亮" : "单条 ≥200 亮标",
      },
    ];
  } else {
    tier = "C";
    stats = [
      { label: "累计抽数", value: `${totalDraws} 抽`, sub: "正常攒结区间" },
      { label: "祈福武将", value: "0 位", sub: "暂未直接出将" },
      {
        label: "大额同心结",
        value: loveKnotCrit ? `${loveKnotCrit.maxSingle} 档` : "无",
        sub: loveKnotCrit ? "同心结单条高亮" : "单条 ≥200 亮标",
      },
    ];
  }

  return {
    tier,
    badges,
    stats,
    mainHits: generalHits,
    extraHits: loveKnotCrit ? [loveKnotCrit.hit] : [],
    probability: {
      officialRate: cfg.rate,
      cumulative: prob,
      percentText: prob == null ? "" : formatPercent(prob),
      conservativeDraw,
      tenPullBoundaryCrossed: tenPull.crossed,
      tenPullNote: tenPull.note,
    },
    basis:
      "官网概率依据：祈福武将公示概率 0.10%（无低抽数直接硬保底）。单条 200／300 同心结单独点亮「同心暴击」徽章，不混算为出武将。仅按本机记录与理论概率测算，不代表全服排名。",
  };
}

function rateJadeBox(pool, batches, keyHits, opts, rawOptions) {
  const cfg = OFFICIAL_RATES["jade-box"];
  const totalBoxes = positiveTotalDraws(pool, batches);
  const list = Array.isArray(keyHits) ? keyHits : [];
  const generalHits = filterMainHits(pool, list, [JADE_ITEM_ID, JADE_FRAGMENT_ID]);

  // Direct full jade drops exclude compensation jade converted from duplicate generals.
  const directJadeHits = [];
  let directJadeQty = 0;
  let fragmentQty = 0;
  for (const hit of list) {
    if (hit.id === JADE_ITEM_ID) {
      const comp = Number.isFinite(hit.compensationQuantity) ? hit.compensationQuantity : 0;
      const direct = Math.max(0, (hit.quantity || 0) - comp);
      if (direct > 0) {
        directJadeQty += direct;
        directJadeHits.push({ ...hit, quantity: direct });
      }
    } else if (hit.id === JADE_FRAGMENT_ID) {
      fragmentQty += hit.quantity || 0;
    }
  }

  const primaryHits = generalHits.length > 0 ? generalHits : directJadeHits;
  const badges = detectMultiHitBadges(primaryHits, batches, "jade-box");
  if (rawOptions?.midPoolStart && !badges.some((b) => b.id === "mid-pool")) {
    badges.push({ id: "mid-pool", text: "半路记账", style: "slate" });
  }

  let tier;
  let prob = null;
  let officialRate = cfg.jadeRate;
  let conservativeDraw = null;
  let tenPull = { crossed: false, note: "" };

  if (generalHits.length > 0) {
    const first = generalHits[0];
    conservativeDraw = first.lastDraw;
    officialRate = cfg.generalRate;
    prob = cumulativeProbability(conservativeDraw, cfg.generalRate);
    tenPull = evaluateTenPullBoundary(first, cfg.generalRate, null, "盒");
    tier = tierFromCumulative(prob);
    badges.unshift({
      id: "jade-general",
      text: "礼盒直出武将",
      style: "crimson",
    });
  } else if (directJadeHits.length > 0) {
    const first = directJadeHits[0];
    conservativeDraw = first.lastDraw;
    officialRate = cfg.jadeRate;
    prob = cumulativeProbability(conservativeDraw, cfg.jadeRate);
    tenPull = evaluateTenPullBoundary(first, cfg.jadeRate, null, "盒");
    tier = tierFromCumulative(prob);
    badges.push({
      id: "jade-direct",
      text: `整玉理论概率约 ${formatPercent(prob)}`,
      style: "gold",
    });
  } else if (totalBoxes < LOW_SAMPLE_THRESHOLD) {
    tier = "low-sample";
  } else {
    const expectedFrags = totalBoxes * cfg.fragmentExpectedPerBox;
    if (totalBoxes >= cfg.unhitHighBoxes) {
      if (fragmentQty < expectedFrags * 0.5) {
        tier = "E";
        badges.unshift({
          id: "jade-dry",
          text: `${totalBoxes} 盒无整玉且碎片偏少`,
          style: "slate",
        });
      } else {
        tier = "D";
        badges.unshift({
          id: "jade-pity-only",
          text: "暂靠 50 盒累计赠送拿玉",
          style: "slate",
        });
      }
    } else if (fragmentQty >= Math.max(3, expectedFrags * 2)) {
      tier = "B";
      badges.push({
        id: "jade-frag-rich",
        text: "碎片产出高于期望",
        style: "gold",
      });
    } else {
      tier = "C";
    }
  }

  const stats = [
    { label: "累计开盒", value: `${totalBoxes} 盒`, sub: "本机记录总数" },
    {
      label: "随机整玉",
      value: `${directJadeQty} 玉`,
      sub: generalHits.length > 0 ? `另出武将 ${generalHits.length} 次` : "不含 50 盒累计赠送",
    },
    {
      label: "宝玉碎片",
      value: `${fragmentQty} 碎片`,
      sub: `理论约 ${(totalBoxes * cfg.fragmentExpectedPerBox).toFixed(1)} 碎片`,
    },
  ];

  const extraHits = list.filter(
    (h) => h.id === JADE_FRAGMENT_ID || (generalHits.length > 0 && h.id === JADE_ITEM_ID),
  );

  return {
    tier,
    badges,
    stats,
    mainHits: primaryHits,
    extraHits,
    probability: {
      officialRate,
      cumulative: prob,
      percentText: prob == null ? "" : formatPercent(prob),
      conservativeDraw,
      tenPullBoundaryCrossed: tenPull.crossed,
      tenPullNote: tenPull.note,
    },
    basis:
      "官网概率依据（以武庙礼盒口径为例）：全武将合计 0.042%，随机完整传世宝玉合计 0.099%，宝玉碎片合计 1.160%（期望约 0.0196 碎片/盒）。每 50 盒累计赠送的宝玉不计入随机爆率，仅按本机记录测算。",
  };
}

export function rateSinglePool(detail, options = {}) {
  const opts = normalizeShareOptions(options);
  const pool = detail?.pool || null;
  const check = canShareSinglePool(pool);
  if (!check.eligible) {
    return {
      eligible: false,
      category: check.category,
      reason: check.reason,
      poolKey: pool?.key || null,
      poolName: pool ? poolDisplayName(pool) : "",
      periodLabel: pool ? poolPeriodLabel(pool) : "",
      theme: opts.theme,
      titlePack: opts.titlePack,
      customName: opts.customName,
      playerHeading: opts.customName ? `${opts.customName} · 抽卡战绩` : "",
      brandFooter: SHARE_BRAND_FOOTER,
    };
  }

  const batches = Array.isArray(detail?.batches) ? detail.batches : [];
  const keyHits = Array.isArray(detail?.keyHits) ? detail.keyHits : [];
  const totalDraws = positiveTotalDraws(pool, batches);
  if (totalDraws <= 0) {
    return {
      eligible: false,
      category: check.category,
      reason: "该池暂无有效抽卡记录。",
      poolKey: pool.key,
      poolName: poolDisplayName(pool),
      periodLabel: poolPeriodLabel(pool),
      theme: opts.theme,
      titlePack: opts.titlePack,
      customName: opts.customName,
      playerHeading: opts.customName ? `${opts.customName} · 抽卡战绩` : "",
      brandFooter: SHARE_BRAND_FOOTER,
    };
  }

  let evaluated;
  if (check.category === "recruit") {
    evaluated = rateRecruit(pool, batches, keyHits, opts, options);
  } else if (check.category === "skin") {
    evaluated = rateSkin(pool, batches, keyHits, opts, options);
  } else if (check.category === "pray") {
    evaluated = ratePray(pool, batches, keyHits, opts, options);
  } else {
    evaluated = rateJadeBox(pool, batches, keyHits, opts, options);
  }

  const tierMeta = resolveTierMeta(evaluated.tier, opts.titlePack);
  const unit = unitForCategory(check.category);

  const formattedHits = evaluated.mainHits.map((hit) => ({
    id: hit.id,
    name: hit.name || "关键奖励",
    quantity: hit.quantity || 1,
    replacedQuantity: hit.replacedQuantity || 0,
    exact: Boolean(hit.exact),
    firstDraw: hit.firstDraw,
    lastDraw: hit.lastDraw,
    rangeText: formatHitRange(hit, check.category),
    kind: "main",
  }));
  const formattedExtraHits = evaluated.extraHits.map((hit) => ({
    id: hit.id,
    name: hit.name || "亮点道具",
    quantity: hit.quantity || 1,
    exact: Boolean(hit.exact),
    firstDraw: hit.firstDraw,
    lastDraw: hit.lastDraw,
    rangeText: formatHitRange(hit, check.category),
    kind: "extra",
  }));

  return {
    eligible: true,
    category: check.category,
    unit,
    poolKey: pool.key,
    poolName: poolDisplayName(pool),
    familyName: FAMILIES[pool.family] || poolDisplayName(pool),
    periodLabel: poolPeriodLabel(pool),
    totalDraws,
    ...tierMeta,
    badges: evaluated.badges,
    stats: evaluated.stats,
    hits: formattedHits,
    extraHits: formattedExtraHits,
    probability: evaluated.probability,
    basis: evaluated.basis,
    options: opts,
    theme: opts.theme,
    titlePack: opts.titlePack,
    customName: opts.customName,
    playerHeading: opts.customName ? `${opts.customName} · 抽卡战绩` : "",
    brandFooter: SHARE_BRAND_FOOTER,
  };
}

function poolMatchesPeriod(pool, target) {
  if (!pool) return false;
  if (target.kind === "all") return true;
  if (target.kind === "month") {
    if (pool.month) return pool.month === target.month;
    if (pool.periodStart != null) return chinaMonthText(pool.periodStart) === target.month;
    if (pool.pendingDay) return pool.pendingDay.slice(0, 7) === target.month;
    if (pool.lastAt != null) return chinaMonthText(pool.lastAt) === target.month;
    return false;
  }
  if (target.kind === "period") {
    if (pool.periodStart == null || pool.periodEnd == null) return false;
    return pool.periodStart <= target.end && pool.periodEnd >= target.start;
  }
  return false;
}

function parsePeriodKey(periodKey) {
  if (!periodKey || periodKey === "all") return { kind: "all" };
  if (periodKey.startsWith("month:")) {
    return { kind: "month", month: periodKey.slice(6) };
  }
  if (periodKey.startsWith("period:")) {
    const parts = periodKey.slice(7).split(":");
    const start = Number(parts[0]);
    const end = Number(parts[1]);
    if (Number.isFinite(start) && Number.isFinite(end)) {
      return { kind: "period", start, end };
    }
  }
  return { kind: "all" };
}

export function selectPoolsForPeriod(pools, periodKey) {
  const list = Array.isArray(pools) ? pools : [];
  const target = parsePeriodKey(periodKey);
  return list
    .filter((pool) => poolMatchesPeriod(pool, target))
    .sort((a, b) => (b.lastAt || 0) - (a.lastAt || 0) || String(a.key).localeCompare(String(b.key)));
}

export function listActivityPeriods(pools) {
  const list = Array.isArray(pools) ? pools : [];
  const exactPeriods = new Map();
  const months = new Map();

  for (const pool of list) {
    if (!pool) continue;
    if (pool.periodStart != null && pool.periodEnd != null) {
      const pKey = `period:${pool.periodStart}:${pool.periodEnd}`;
      if (!exactPeriods.has(pKey)) {
        exactPeriods.set(pKey, {
          key: pKey,
          kind: "period",
          start: pool.periodStart,
          end: pool.periodEnd,
          month: chinaMonthText(pool.periodStart),
          label: `${chinaDateText(pool.periodStart)} — ${chinaDateText(pool.periodEnd)}`,
        });
      }
    }
    const month =
      pool.month ||
      (pool.periodStart != null ? chinaMonthText(pool.periodStart) : "") ||
      (pool.pendingDay ? pool.pendingDay.slice(0, 7) : "") ||
      (pool.lastAt != null ? chinaMonthText(pool.lastAt) : "");
    if (month && !months.has(month)) {
      months.set(month, {
        key: `month:${month}`,
        kind: "month",
        start: Date.parse(`${month}-01T00:00:00Z`),
        end: Date.parse(`${month}-01T00:00:00Z`),
        month,
        label: `${month} 全月活动总结`,
      });
    }
  }

  const enrich = (entry) => {
    const matched = selectPoolsForPeriod(list, entry.key);
    return {
      ...entry,
      poolKeys: matched.map((p) => p.key),
      poolCount: matched.length,
      totalDraws: matched.reduce((sum, p) => sum + (Number(p.totalDraws) || 0), 0),
    };
  };

  const periodItems = [...exactPeriods.values()]
    .map(enrich)
    .filter((e) => e.poolCount > 0)
    .sort((a, b) => b.start - a.start || b.end - a.end);

  const monthItems = [...months.values()]
    .map(enrich)
    .filter((e) => e.poolCount > 0)
    .sort((a, b) => b.month.localeCompare(a.month));

  return [...periodItems, ...monthItems];
}

function summarizeFactualPool(detail, category) {
  const pool = detail.pool;
  const unit = unitForCategory(category);
  const totalDraws = positiveTotalDraws(pool, detail.batches);
  const base = {
    poolKey: pool.key,
    poolName: poolDisplayName(pool),
    familyName: FAMILIES[pool.family] || poolDisplayName(pool),
    category,
    unit,
    periodLabel: poolPeriodLabel(pool),
    totalDraws,
  };

  if (category === "general-recruit") {
    const stats = detail.recruitStats || {
      draws: totalDraws,
      convertedTokens: 0,
      tokensPerDraw: null,
    };
    const avgText =
      stats.tokensPerDraw == null ? "—" : stats.tokensPerDraw.toFixed(2);
    return {
      ...base,
      cardTag: "将符收成卡",
      summaryLine: `${stats.draws} 抽 · 转换将符 ${stats.convertedTokens} · 均 ${avgText} 符/抽`,
      note: "仅统计重复武将转换所得将符，不做欧非概率定级。",
      recruitStats: stats,
    };
  }

  if (category === "resource-box") {
    const stats = detail.resourceBoxStats || {
      opened: totalDraws,
      sample: 0,
      excluded: totalDraws,
      items: [],
    };
    const topItems = (stats.items || [])
      .filter((item) => item.hits > 0 || item.quantity > 0)
      .slice(0, 3)
      .map((item) => ({
        id: item.id,
        name: item.name,
        quantity: item.quantity,
        hits: item.hits,
        rateText: item.rate == null ? "样本不足" : formatPercent(item.rate),
      }));
    const topText = topItems.length
      ? topItems.map((i) => `${i.name} ${i.rateText}`).join(" · ")
      : "暂无可核验样本";
    return {
      ...base,
      cardTag: "开箱实测卡",
      summaryLine: `共开 ${stats.opened} 箱 · ${topText}`,
      note: "官网无统一公开概率表，仅展示本机实际开箱统计。",
      resourceBoxStats: {
        opened: stats.opened,
        sample: stats.sample,
        excluded: stats.excluded,
        topItems,
      },
    };
  }

  const hits = Array.isArray(detail.keyHits) ? detail.keyHits : [];
  const hitNames = hits.slice(0, 3).map((h) => `${h.name}×${h.quantity}`);
  return {
    ...base,
    cardTag: "抽卡纪念卡",
    summaryLine: hitNames.length
      ? `共 ${totalDraws} ${unit} · 关键出货：${hitNames.join("、")}`
      : `共 ${totalDraws} ${unit} · 暂无关键出货`,
    note: "该池暂无统一官方概率口径，仅作战绩留念。",
    keyHits: hits.map((h) => ({
      id: h.id,
      name: h.name,
      quantity: h.quantity,
      rangeText: formatHitRange(h, category),
    })),
  };
}

function buildPeriodTextSummary(summary) {
  const lines = [];
  const header = summary.customName
    ? `【${summary.customName} · 观星问计本期活动抽卡总结】`
    : "【观星问计 · 本期活动抽卡总结】";
  lines.push(header);
  lines.push(`活动期：${summary.periodLabel}`);
  lines.push(
    `总览：共 ${summary.totals.poolCount} 个活动池（抽奖 ${summary.totals.drawCount} 抽、宝玉盒子 ${summary.totals.jadeBoxCount} 盒、资源宝箱 ${summary.totals.resourceBoxCount} 箱）`,
  );

  if (summary.ratedPools.length > 0) {
    lines.push("");
    lines.push("一、官方概率欧非定级池：");
    for (const item of summary.ratedPools) {
      const hitDesc =
        item.hits.length > 0
          ? item.hits.map((h) => `${h.name}(${h.rangeText})`).join("、")
          : "暂未出主奖";
      const badgeDesc = item.badges.length
        ? ` [${item.badges.map((b) => b.text).join(" / ")}]`
        : "";
      lines.push(
        `- ${item.poolName}：${item.totalDraws} ${item.unit}｜称号「${item.title}」${badgeDesc}｜${hitDesc}`,
      );
    }
  }

  if (summary.factualPools.length > 0) {
    lines.push("");
    lines.push("二、其他活动统计：");
    for (const item of summary.factualPools) {
      lines.push(`- ${item.poolName}（${item.cardTag}）：${item.summaryLine}`);
    }
  }

  lines.push("");
  lines.push(summary.brandFooter);
  return lines.join("\n");
}

export function buildPeriodDrawSummary(poolDetails, options = {}) {
  const opts = normalizeShareOptions(options);
  const details = Array.isArray(poolDetails)
    ? poolDetails.filter((d) => d?.pool)
    : [];

  const ratedPools = [];
  const factualPools = [];

  let drawCount = 0;
  let jadeBoxCount = 0;
  let resourceBoxCount = 0;
  let keyHitCount = 0;

  for (const detail of details) {
    const category = sharePoolCategory(detail.pool);
    const count = positiveTotalDraws(detail.pool, detail.batches);
    if (category === "jade-box") jadeBoxCount += count;
    else if (category === "resource-box") resourceBoxCount += count;
    else drawCount += count;

    const check = canShareSinglePool(detail.pool);
    if (check.eligible && count > 0) {
      const rated = rateSinglePool(detail, options);
      if (rated.eligible) {
        ratedPools.push(rated);
        keyHitCount += rated.hits.length;
        continue;
      }
    }
    const factual = summarizeFactualPool(detail, category);
    factualPools.push(factual);
    keyHitCount += Array.isArray(detail.keyHits) ? detail.keyHits.length : 0;
  }

  const periodLabel =
    typeof options?.periodLabel === "string" && options.periodLabel.trim()
      ? options.periodLabel.trim()
      : details.length > 0
        ? poolPeriodLabel(details[0].pool)
        : "暂无记录";

  const summary = {
    empty: details.length === 0,
    periodLabel,
    theme: opts.theme,
    titlePack: opts.titlePack,
    customName: opts.customName,
    playerHeading: opts.customName
      ? `${opts.customName} · 本期活动抽卡总结`
      : "",
    options: opts,
    totals: {
      poolCount: details.length,
      ratedPoolCount: ratedPools.length,
      factualPoolCount: factualPools.length,
      drawCount,
      jadeBoxCount,
      resourceBoxCount,
      totalActions: drawCount + jadeBoxCount + resourceBoxCount,
      keyHitCount,
    },
    ratedPools,
    factualPools,
    brandFooter: SHARE_BRAND_FOOTER,
  };
  summary.textSummary = buildPeriodTextSummary(summary);
  return summary;
}
