const DAY = 86400000;
export const RANK_CATEGORIES = [
  "武将基础",
  "武将升阶",
  "武将突破",
  "将灯",
  "名将堂",
  "皮肤基础",
  "动态皮肤",
  "皮肤册",
  "将灵基础",
  "将灵培养",
];

const validTime = (value) =>
  Number.isSafeInteger(value) && value > 0 && value < 8640000000000000;
const second = (value) => Math.floor(value / 1000) * 1000;
const within = (at, period) =>
  second(at) >= period.start && second(at) <= period.end;
const validScore = (value) => Number.isSafeInteger(value) && value >= 0;
export const signedScore = (value) => (value > 0 ? "+" + value : String(value));

export function officialRankPeriods(articles) {
  const periods = new Map();
  for (const row of articles || []) {
    if (
      !validTime(row?.start) ||
      !validTime(row?.end) ||
      row.end < row.start ||
      row.end - row.start > 31 * DAY ||
      typeof row.url !== "string" ||
      !/^https:\/\/x\.sanguosha\.com\/news\/\d{8}_\d+_\d+\.html$/.test(row.url)
    )
      continue;
    const key = "period:" + row.start + ":" + row.end;
    const fetchedAt =
      typeof row.fetchedAt === "string" &&
      Number.isFinite(Date.parse(row.fetchedAt))
        ? row.fetchedAt
        : "";
    if ((periods.get(key)?.fetchedAt || "") > fetchedAt) continue;
    periods.set(key, {
      key,
      start: row.start,
      end: row.end,
      title: typeof row.title === "string" ? row.title.slice(0, 200) : "",
      sourceUrl: row.url,
      fetchedAt,
    });
  }
  return [...periods.values()];
}

export function periodFor(at, periods) {
  return (
    periods
      .filter((p) => within(at, p))
      .sort((a, b) => b.start - a.start || a.end - b.end)[0] || null
  );
}

export function summarizeRankHistory(samples, periods) {
  const observations = samples
    .flatMap((row) => {
      const first = {
        at: row.at,
        score: row.score,
        breakdown: row.breakdown,
        sessionId: row.sessionId,
        id: row.id,
      };
      return row.lastAt > row.at
        ? [first, { ...first, at: row.lastAt }]
        : [first];
    })
    .sort((a, b) => a.at - b.at || a.id - b.id);
  const groups = new Map(periods.map((p) => [p.key, []]));
  groups.set(null, []);
  let prior = null,
    unknownSegments = 0;
  const previous = new Map();
  for (const row of observations) {
    const key = periodFor(row.at, periods)?.key ?? null;
    const group = groups.get(key);
    if (!group.length) previous.set(key, prior);
    if (key === null && (!prior || periodFor(prior.at, periods)))
      unknownSegments++;
    group.push(row);
    prior = row;
  }
  const summarize = (period, rows) => {
    const first = rows[0],
      latest = rows.at(-1),
      before = previous.get(period?.key ?? null);
    const disjoint = !period && unknownSegments > 1;
    const net =
      rows.length > 1 && !disjoint ? latest.score - first.score : null;
    const categories = [];
    if (net !== null)
      for (let type = 1; type <= 10; type++) {
        const a = first.breakdown?.[type],
          b = latest.breakdown?.[type];
        if (validScore(a) && validScore(b))
          categories.push({ type, change: b - a });
      }
    const crossPeriod = !!(
      period &&
      first &&
      before &&
      second(before.at) < period.start &&
      before.at < first.at
    );
    const sameSession =
      !!first && rows.every((row) => row.sessionId === first.sessionId);
    const startsAtBoundary = !!(
      period &&
      first &&
      second(first.at) === period.start
    );
    const endsAtBoundary = !!(
      period &&
      latest &&
      second(latest.at) === period.end
    );
    return {
      key: period?.key ?? null,
      start: period?.start ?? null,
      end: period?.end ?? null,
      title: period?.title ?? "",
      firstAt: first?.at ?? null,
      lastAt: latest?.at ?? null,
      firstScore: first?.score ?? null,
      latestScore: latest?.score ?? null,
      net,
      categories,
      observed: rows.length,
      sameSession,
      startsAtBoundary,
      endsAtBoundary,
      crossPeriod: crossPeriod
        ? {
            change: first.score - before.score,
            fromAt: before.at,
            toAt: first.at,
          }
        : null,
      coverage: !first
        ? "无记录"
        : disjoint
          ? "多个待归期区间"
          : net === null
            ? "变化待观测"
            : startsAtBoundary && endsAtBoundary && sameSession
              ? "覆盖期初期末"
              : "仅统计已观测区间",
    };
  };
  return {
    latest: observations.length
      ? { score: prior.score, at: prior.at, breakdown: { ...prior.breakdown } }
      : null,
    periods: periods
      .slice()
      .sort((a, b) => b.start - a.start)
      .map((p) => summarize(p, groups.get(p.key))),
    unassigned: summarize(null, groups.get(null)),
  };
}

// Explicit whitelist at the boundary shared by the text and Canvas export paths.
export function shareRankSummary(value) {
  if (
    !value ||
    !validScore(value.firstScore) ||
    !validScore(value.latestScore) ||
    !validTime(value.firstAt) ||
    !validTime(value.lastAt) ||
    value.lastAt < value.firstAt
  )
    return null;
  const net = value.net == null ? null : value.latestScore - value.firstScore;
  const categories = [];
  for (let type = 1; type <= 10; type++) {
    const change = value.categories?.find((row) => row?.type === type)?.change;
    if (Number.isSafeInteger(change) && net !== null)
      categories.push({ type, change });
  }
  const cross = value.crossPeriod;
  const crossPeriod =
    cross &&
    Number.isSafeInteger(cross.change) &&
    validTime(cross.fromAt) &&
    validTime(cross.toAt) &&
    cross.toAt === value.firstAt &&
    cross.fromAt < cross.toAt
      ? { change: cross.change, fromAt: cross.fromAt, toAt: cross.toAt }
      : null;
  return {
    firstScore: value.firstScore,
    latestScore: value.latestScore,
    firstAt: value.firstAt,
    lastAt: value.lastAt,
    net,
    categories,
    crossPeriod,
    sameSession: value.sameSession === true,
    startsAtBoundary: value.startsAtBoundary === true,
    endsAtBoundary: value.endsAtBoundary === true,
    coverage:
      net === null
        ? "变化待观测"
        : value.startsAtBoundary && value.endsAtBoundary && value.sameSession
          ? "覆盖期初期末"
          : "仅统计已观测区间",
    sessionGap: !value.sameSession,
  };
}
