const scoped = new Set([
  "jade-box",
  "recruit",
  "chest",
  "skin",
  "pray",
  "wheel",
  "wheel-new",
  "wheel-phoenix",
]);

export const usesPoolKeyRules = (family) => scoped.has(family);

export function drawKeyMinimum(pool, itemId) {
  const rules = pool.keyRules;
  if (!rules) return null;
  if (itemId === rules.loveKnotId) return 100;
  return rules.prizes.includes(itemId) ? 1 : null;
}

export function isDefaultDrawKey(pool, itemId, quantity, legacy = false) {
  if (!usesPoolKeyRules(pool.family)) return Boolean(legacy);
  const minimum = drawKeyMinimum(pool, itemId);
  return minimum !== null && quantity >= minimum;
}
