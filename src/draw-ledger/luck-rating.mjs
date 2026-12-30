import { RANK_CATEGORIES, shareRankSummary, signedScore } from "../rank-ledger/periods.mjs";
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
  if (tier === "unknown-pity") {
    const title = { title: "保底待核实", seal: "待核", quote: "此池保底档位未知，暂不判断是否达到保底。" };
    return { tier, meterIndex: null, ...title, titles: { classic: title, empire: title } };
  }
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
  if (!isActivityPool(pool) || !SHAREABLE_SET.has(category)) {
    return { eligible:false, category, reason:isActivityPool(pool)
      ? "该池可在本期活动总结中分享。" : "请选择已归期的限时活动池。" };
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
  const candidate = Number(pool?.pityThreshold ?? options?.pityThreshold);
  if (candidate === 100 || candidate === 120) return candidate;
  return null;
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
    if (!pity && conservativeDraw >= 100) {
      tier = "unknown-pity";
    } else if (pity && conservativeDraw >= pity) {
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
        value: !pity ? "待核实" : saved > 0 ? `省 ${saved} 抽` : "已达保底线",
        sub: pity ? `按 ${pity} 抽保底参考` : "保底档位未知",
      },
    ];
  } else if (totalDraws < LOW_SAMPLE_THRESHOLD) {
    tier = "low-sample";
    stats = [
      { label: "累计抽数", value: `${totalDraws} 抽`, sub: "样本较少暂不定级" },
      { label: "主推命中", value: "0 次", sub: "暂未出货" },
      { label: "保底参考", value: pity ? `${pity} 抽` : "待核实", sub: "累计自选档位" },
    ];
  } else if (pity && totalDraws >= pity) {
    tier = "D";
    badges.unshift({
      id: "pity-full",
      text: `满 ${pity} 抽保底档`,
      style: "slate",
    });
    stats = [
      { label: "累计抽数", value: `${totalDraws} 抽`, sub: "已达保底线" },
      { label: "保底参考", value: `已记录 ${pity} 抽以上`, sub: "未记录累计领奖" },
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
      { label: "距保底线", value: pity ? `差 ${pity - totalDraws} 抽` : "待核实", sub: pity ? `按 ${pity} 抽保底参考` : "保底档位未知" },
    ];
  } else {
    tier = "C";
    stats = [
      { label: "累计抽数", value: `${totalDraws} 抽`, sub: "正常试水区间" },
      { label: "主推命中", value: "0 次", sub: "暂未出货" },
      { label: "距保底线", value: pity ? `差 ${pity - totalDraws} 抽` : "待核实", sub: pity ? `按 ${pity} 抽保底参考` : "保底档位未知" },
    ];
  }

  return {
    tier: !pity && !mainHits.length && totalDraws >= 100 ? "unknown-pity" : tier,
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
    pityThreshold: pity,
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

    ];
  } else {
    tier = "C";
    stats = [
      { label: "累计寻觅", value: `${totalDraws} 抽`, sub: "正常寻觅区间" },
      { label: "主奖命中", value: "0 次", sub: "暂未出大奖" },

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
      text: "整玉直出",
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
        text: "碎片丰收",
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
    ...(check.category === "recruit" ? { pityThreshold: evaluated.pityThreshold } : {}),

    options: opts,
    theme: opts.theme,
    titlePack: opts.titlePack,
    customName: opts.customName,
    playerHeading: opts.customName ? `${opts.customName} · 抽卡战绩` : "",
    brandFooter: SHARE_BRAND_FOOTER,
  };
}

export function isActivityPool(pool) {
  if (!pool || pool.month || pool.pendingDay || pool.family === "pending" || /^(month|pending)(:|$)/.test(pool.key) ||
      ["general-recruit", "resource-box", "pending", "month"].includes(sharePoolCategory(pool)) ||
      ["general-recruit", "resource-box", "pending", "month"].includes(pool.category)) return false;
  return Number.isSafeInteger(pool.periodStart) && Number.isSafeInteger(pool.periodEnd) &&
    pool.periodStart > 0 && pool.periodEnd >= pool.periodStart && pool.totalDraws !== 0;
}

export function selectPoolsForPeriod(pools, periodKey) {
  const match = /^period:(\d+):(\d+)$/.exec(periodKey);
  if (!match || +match[1] > +match[2]) return [];
  return (Array.isArray(pools) ? pools : [])
    .filter(p => isActivityPool(p) && p.periodStart <= +match[2] && p.periodEnd >= +match[1])
    .sort((a,b) => (b.lastAt || 0) - (a.lastAt || 0) || String(a.key).localeCompare(String(b.key)));
}

export function listActivityPeriods(pools) {
  const list = Array.isArray(pools) ? pools.filter(isActivityPool) : [];
  const exactPeriods = new Map();

  for (const { periodStart: start, periodEnd: end } of list) {
    const key = "period:" + start + ":" + end;
    exactPeriods.set(key, {
      key, kind: "period", start, end,
      label: chinaDateText(start) + " — " + chinaDateText(end),
    });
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

  return periodItems;
}

export function periodShareChoices(details, options = {}) {
  return details.filter(d => isActivityPool(d?.pool)).flatMap(d => {
    const count = positiveTotalDraws(d.pool, d.batches);
    if (!count) return [];
    const rated = rateSinglePool(d, options);
    const shallow = rated.tier === "low-sample" || (!rated.eligible && count < LOW_SAMPLE_THRESHOLD && !d.keyHits?.length);
    return [{
      key: d.pool.key, name: poolDisplayName(d.pool), count,
      unit: unitForCategory(sharePoolCategory(d.pool)), shallow,
      label: shallow ? "浅尝" : !rated.eligible ? "实录" :
        rated.meterIndex == null ? rated.title : rated.tier + " 阶",
    }];
  });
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

  const hits = Array.isArray(detail.keyHits) ? detail.keyHits : [];
  const hitNames = hits.slice(0, 3).map((h) => `${h.name}×${h.quantity}`);
  return {
    ...base,
    cardTag: "抽卡纪念卡",
    summaryLine: hitNames.length
      ? `共 ${totalDraws} ${unit} · 关键出货：${hitNames.join("、")}`
      : `共 ${totalDraws} ${unit} · 暂无关键出货`,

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
  lines.push(summary.totals.poolCount ? header : header.replace("本期活动抽卡总结","本期帅点记录"));
  lines.push(`活动期：${summary.periodLabel}`);
  if (summary.totals.poolCount) lines.push(
    `总览：共 ${summary.totals.poolCount} 个活动池（抽奖 ${summary.totals.drawCount} 抽、宝玉盒子 ${summary.totals.jadeBoxCount} 盒）`,
  );

  if (summary.rankSummary) {
    const rank = summary.rankSummary;
    lines.push("");
    lines.push("帅点记录：" + rank.firstScore + " → " + rank.latestScore +
      "｜" + (rank.net === null ? "变化待观测" : "净变化 " + signedScore(rank.net)) + "｜" + rank.coverage);
    if (rank.crossPeriod)
      lines.push("跨期未定位：" + signedScore(rank.crossPeriod.change));
    lines.push("观测日期：" + chinaDateText(rank.firstAt) + " — " + chinaDateText(rank.lastAt));
    if (rank.sessionGap) lines.push("存在登录会话间隔。");
    if (rank.categories.length)
      lines.push("来源变化：" + rank.categories.map(row => RANK_CATEGORIES[row.type - 1] + " " + signedScore(row.change)).join("、"));
  }

  if (summary.ratedPools.length > 0) {
    lines.push("");
    lines.push("活动池战绩：");
    for (const item of summary.ratedPools) {
      const hitDesc =
        item.hits.length > 0
          ? item.hits.map((h) => `${h.name}(${h.rangeText})`).join("、")
          : "暂未出主奖";
      const badgeDesc = item.badges.length
        ? ` [${item.badges.map((b) => b.text).join(" / ")}]`
        : "";
      lines.push(
        `- ${item.poolName}${item.category === "recruit" ? `（${item.pityThreshold ? item.pityThreshold + " 抽保底" : "保底待核实"}）` : ""}：${item.totalDraws} ${item.unit}｜称号「${item.title}」${badgeDesc}｜${hitDesc}`,
      );
    }
  }

  if (summary.factualPools.length > 0) {
    lines.push("");
    lines.push("其他活动统计：");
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
  const selected = options?.selectedPoolKeys == null ? null : new Set(options.selectedPoolKeys);
  const details = Array.isArray(poolDetails)
    ? poolDetails.filter(d => isActivityPool(d?.pool) && positiveTotalDraws(d.pool,d.batches)>0 &&
        (!selected || selected.has(d.pool.key)))
    : [];

  const ratedPools = [];
  const factualPools = [];

  let drawCount = 0;
  let jadeBoxCount = 0;

  let keyHitCount = 0;

  for (const detail of details) {
    const category = sharePoolCategory(detail.pool);
    const count = positiveTotalDraws(detail.pool, detail.batches);
    if (category === "jade-box") jadeBoxCount += count;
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

  const rankSummary = shareRankSummary(options?.rankSummary);
  const summary = {
    empty: details.length === 0 && !rankSummary,
    ...(rankSummary ? { rankSummary } : {}),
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
      totalActions: drawCount + jadeBoxCount,
      keyHitCount,
    },
    ratedPools,
    factualPools,
    brandFooter: SHARE_BRAND_FOOTER,
  };
  summary.textSummary = buildPeriodTextSummary(summary);
  return summary;
}
