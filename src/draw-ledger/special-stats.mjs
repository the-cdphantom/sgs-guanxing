export const RESOURCE_BOX = 310088;
export const GENERAL_TOKEN = 790004;
export const TICKET_RECRUIT = 200007;

export const isGeneralRecruitPool = (pool) =>
  pool?.family === "general-ticket" || pool?.family === "general-star";

export const hasRewardConversion = (item) =>
  Boolean(item.replacedId && item.replacedId !== item.id);

export function convertedTokens(item) {
  // StarRecruitManager rearranges fields for the reveal animation. Use the
  // original response's granted quantity, which already includes multipliers.
  return item.id === GENERAL_TOKEN &&
    hasRewardConversion(item) &&
    Number.isSafeInteger(item.quantity) &&
    item.quantity > 0
    ? item.quantity
    : 0;
}

export function resourceBoxStats(batches, known = {}) {
  const rows = new Map(
    Object.entries(known).map(([id, drop]) => [
      Number(id),
      { id: Number(id), name: drop.name, quantity: 0, hits: 0, observed: true },
    ]),
  );
  let opened = 0,
    sample = 0;
  for (const batch of batches) {
    opened += batch.count;
    const drops = batch.items.map((item) =>
      hasRewardConversion(item)
        ? {
            id: item.replacedId,
            name: item.replacedName,
            // An older ledger could have saved the unit for the granted item.
            hits: item.resourceDropId === item.replacedId
              ? item.replacedQuantity / item.resourceUnit
              : NaN,
          }
        : {
            id: item.id,
            name: item.name,
            hits: item.quantity / item.resourceUnit,
          },
    );
    // Official configuration specifies one outcome per box. The reply may
    // combine multiple identical outcomes into one quantity.
    const eligible =
      drops.every(({ hits }) => Number.isSafeInteger(hits) && hits > 0) &&
      drops.reduce((sum, { hits }) => sum + hits, 0) === batch.count;
    if (eligible) sample += batch.count;
    for (const [index, item] of batch.items.entries()) {
      rewardRow(item.id, item.name).quantity += item.quantity;
      const { id, name, hits } = drops[index];
      const original = rewardRow(id, name);
      if (!eligible) continue;
      original.hits += hits;
      original.observed = true;
    }
  }
  function rewardRow(id, name) {
    if (!rows.has(id))
      rows.set(id, { id, name, quantity: 0, hits: 0, observed: false });
    return rows.get(id);
  }
  return {
    opened,
    sample,
    excluded: opened - sample,
    items: [...rows.values()]
      .sort((a, b) => b.hits - a.hits || a.id - b.id)
      .map(({ observed, ...row }) => ({
        ...row,
        rate: sample && observed ? row.hits / sample : null,
      })),
  };
}
