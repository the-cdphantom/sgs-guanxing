const z = 1.959963984540054;
const z2 = z * z;
const LIMIT = 64;
const TOP_PAIR_LIMIT = 5;
export const MIN_MATCHES_EXCLUSIVE = 50;

function wilson(wins, total) {
  const rate = wins / total;
  return (
    (rate +
      z2 / (2 * total) -
      z * Math.sqrt((rate * (1 - rate) + z2 / (4 * total)) / total)) /
    (1 + z2 / total)
  );
}

export function createLineupIndex(manifest, rows) {
  const { names, idToNameIndex, rows: expected } = manifest;
  if (!Array.isArray(rows) || rows.length !== expected)
    throw new Error("胜率表行数与清单不符");
  const namesToIndex = new Map(names.map((name, index) => [name, index]));
  const n = names.length;
  const keys = new Uint32Array(expected);
  const wins = new Uint32Array(expected);
  const totals = new Uint32Array(expected);
  const key = (order, odd, even) => (order * n + odd) * n + even;
  if (!n || 2 * n * n > 0x100000000) throw new Error("胜率表武将字典超过容量");
  for (let i = 0; i < rows.length; i++) {
    const [order, odd, even, won, total] = rows[i];
    const packed = key(order, odd, even);
    if (
      ![order, odd, even, won, total].every(Number.isInteger) ||
      (order !== 0 && order !== 1) ||
      odd < 0 ||
      odd >= n ||
      even < 0 ||
      even >= n ||
      (i && packed <= keys[i - 1]) ||
      won < 0 ||
      total <= 0 ||
      won > total ||
      total > 0xffffffff
    )
      throw new Error("胜率表的键或计数无效");
    keys[i] = packed;
    wins[i] = won;
    totals[i] = total;
  }

  function find(packed) {
    let low = 0,
      high = keys.length;
    while (low < high) {
      const mid = Math.floor((low + high) / 2);
      if (keys[mid] < packed) low = mid + 1;
      else high = mid;
    }
    return keys[low] === packed ? low : -1;
  }

  function resolveIndex(value) {
    const id = value?.id;
    // Explicit names are for manual lookup. Observed candidates use approved IDs.
    if (typeof value === "string") return namesToIndex.get(value);
    if (Number.isSafeInteger(id) && Object.hasOwn(idToNameIndex, id))
      return idToNameIndex[id];
  }

  function resolve(candidates) {
    if (!Array.isArray(candidates) || candidates.length > LIMIT)
      throw new Error("奇数位和偶数位各最多选择 64 名武将");
    const resolved = new Set();
    let unknown = 0;
    for (const value of new Set(candidates)) {
      const index = resolveIndex(value);
      if (index === undefined) unknown++;
      else resolved.add(index);
    }
    return { resolved, unknown };
  }

  function compare(a, b, field) {
    return (
      b[field] - a[field] ||
      b.total - a.total ||
      a.odd.localeCompare(b.odd, "zh-CN") ||
      a.even.localeCompare(b.even, "zh-CN")
    );
  }

  function stats(row, odd, even) {
    const total = totals[row];
    return {
      odd: names[odd],
      even: names[even],
      wins: wins[row],
      total,
      rate: wins[row] / total,
      lowerBound: wilson(wins[row], total),
      lowSample: total <= MIN_MATCHES_EXCLUSIVE,
    };
  }

  function recommendAvatars({
    round,
    revision,
    order,
    selfSeat,
    teammateSeat,
    locks,
    self,
    teammate,
    poolKind = "split",
    modeName = null,
    includeLow = false,
  }) {
    if (
      ![1, 2, 3, 4].includes(selfSeat) ||
      selfSeat + teammateSeat !== 5 ||
      order !== (selfSeat === 1 || selfSeat === 4 ? "first" : "second")
    )
      throw new Error("双方座次或先后手尚未确认");
    function side(candidates, lock) {
      if (
        !Array.isArray(candidates) ||
        candidates.length > LIMIT ||
        candidates.some(
          (card) => !Number.isSafeInteger(card?.id) || card.id < 1,
        )
      )
        throw new Error("出框武将编号无效");
      if (!lock || (lock.state !== "open" && lock.state !== "locked"))
        throw new Error("选定武将尚未确认");
      const available = new Map(
        candidates.map((card) => [card.id, resolveIndex(card)]),
      );
      if (lock.state === "locked") {
        if (!available.has(lock.id)) throw new Error("已定武将未出现在将框中");
        return new Map([[lock.id, available.get(lock.id)]]);
      }
      return available;
    }
    const selfIds = side(self, locks?.self),
      teammateIds = side(teammate, locks?.teammate);
    const ownLocked = locks.self.state === "locked",
      allyLocked = locks.teammate.state === "locked";
    if (poolKind === "shared") {
      const excludeLocked = (available, id) => {
        const lockedIndex = idToNameIndex[id];
        for (const [candidate, index] of available)
          if (candidate === id || (lockedIndex !== undefined && index === lockedIndex))
            available.delete(candidate);
      };
      if (!ownLocked && allyLocked) excludeLocked(selfIds, locks.teammate.id);
      if (ownLocked && !allyLocked) excludeLocked(teammateIds, locks.self.id);
    }
    const make = (id, index) => ({
      id,
      index,
      matches: [],
      low: 0,
      best: false,
    });
    const ownCards = [...selfIds].map(([id, index]) => make(id, index));
    const teammateCards = [...teammateIds].map(([id, index]) =>
      make(id, index),
    );
    const selfOdd = selfSeat % 2 === 1;
    const qualified = [];
    for (const own of ownCards) {
      if (own.index === undefined) continue;
      for (const ally of teammateCards) {
        if (
          ally.index === undefined ||
          own.id === ally.id ||
          own.index === ally.index
        )
          continue;
        const [odd, even] = selfOdd ? [own, ally] : [ally, own];
        const row = find(key(order === "first" ? 0 : 1, odd.index, even.index));
        if (row < 0) continue;
        const match = {
          ...stats(row, odd.index, even.index),
          selfId: own.id,
          teammateId: ally.id,
        };
        if (match.lowSample) {
          own.low++;
          ally.low++;
          if (!includeLow) continue;
        } else {
          qualified.push(match);
        }
        own.matches.push(match);
        ally.matches.push(match);
      }
    }
    const mode = ownLocked
      ? allyLocked
        ? "both-locked"
        : "self-locked"
      : allyLocked
        ? "teammate-locked"
        : "both-open";
    qualified.sort(
      (a, b) =>
        compare(a, b, "rate") ||
        a.selfId - b.selfId ||
        a.teammateId - b.teammateId,
    );
    const first = qualified[0];
    if (first && (ownLocked || allyLocked)) {
      const candidates = ownLocked ? teammateCards : ownCards;
      const bestId = ownLocked ? first.teammateId : first.selfId;
      for (const candidate of candidates)
        if (candidate.index === idToNameIndex[bestId]) candidate.best = true;
    }
    function output(cards, counterparts) {
      const hasMappedCounterpart = counterparts.some(
        ({ index }) => index !== undefined,
      );
      return cards.map(({ id, index, matches, low, best }) => {
        matches.sort(
          (a, b) =>
            Number(a.lowSample) - Number(b.lowSample) ||
            compare(a, b, "lowerBound"),
        );
        const status =
          matches.length && !matches[0].lowSample
            ? "ready"
            : low
              ? "low-sample"
              : index === undefined || !hasMappedCounterpart
                ? "unmapped"
                : "no-record";
        // Keep the physical card for hover, but show each partner only once.
        const seen = new Set(), options = [];
        for (const match of matches) {
          const partner = idToNameIndex[match.selfId === id ? match.teammateId : match.selfId];
          if (seen.has(partner)) continue;
          seen.add(partner);
          options.push(match);
          if (options.length === 3) break;
        }
        return { id, status, best, options };
      });
    }
    const ranked = [];
    const seenPairs = new Set();
    for (const match of qualified) {
      const a = idToNameIndex[match.selfId], b = idToNameIndex[match.teammateId];
      const pair = poolKind === "shared" && a > b ? b * n + a : a * n + b;
      if (seenPairs.has(pair)) continue;
      seenPairs.add(pair);
      ranked.push(match);
      if (ranked.length === TOP_PAIR_LIMIT) break;
    }
    return {
      month: manifest.month,
      round,
      revision,
      mode,
      poolKind,
      modeName,
      self: output(ownCards, teammateCards),
      teammate: output(teammateCards, ownCards),
      topPairs: ranked.map((match) => ({
        selfId: match.selfId,
        selfName: selfOdd ? match.odd : match.even,
        teammateId: match.teammateId,
        teammateName: selfOdd ? match.even : match.odd,
        wins: match.wins,
        total: match.total,
        rate: match.rate,
      })),
    };
  }

  function recommend({
    revision,
    order,
    odd,
    even,
    includeLow = false,
    sort = "conservative",
    limit = 12,
  }) {
    if (order !== "first" && order !== "second")
      throw new Error("请选择先手或后手");
    if (sort !== "conservative" && sort !== "rate")
      throw new Error("推荐排序方式不受支持");
    if (!Number.isInteger(limit) || limit < 1 || limit > 100)
      throw new Error("推荐条数须为 1 至 100");
    const oddOptions = resolve(odd),
      evenOptions = resolve(even);
    const matches = [];
    let lowSampleCount = 0,
      missingPairs = 0;
    for (const a of oddOptions.resolved) {
      for (const b of evenOptions.resolved) {
        if (a === b) continue;
        const row = find(key(order === "first" ? 0 : 1, a, b));
        if (row < 0) {
          missingPairs++;
          continue;
        }
        const match = stats(row, a, b);
        if (match.lowSample) {
          lowSampleCount++;
          if (!includeLow) continue;
        }
        matches.push(match);
      }
    }
    const field = sort === "rate" ? "rate" : "lowerBound";
    matches.sort((a, b) => compare(a, b, field));
    return {
      month: manifest.month,
      revision,
      order,
      entries: matches.slice(0, limit),
      eligibleCount: matches.length,
      lowSampleCount,
      missingPairs,
      unknownOdd: oddOptions.unknown,
      unknownEven: evenOptions.unknown,
    };
  }

  return (query) =>
    query.kind === "avatars" ? recommendAvatars(query) : recommend(query);
}
