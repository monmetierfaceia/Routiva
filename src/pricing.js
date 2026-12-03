// Tarification : retrouve le tarif d'un modèle et calcule le coût d'un tour.
import { readFileSync } from 'node:fs';

const DEFAULT_PRICES = JSON.parse(readFileSync(new URL('./prices.json', import.meta.url), 'utf8'));

export function loadPrices(overridePath) {
  if (!overridePath) return DEFAULT_PRICES;
  const override = JSON.parse(readFileSync(overridePath, 'utf8'));
  // Les modèles surchargés passent devant les modèles par défaut (le premier qui correspond gagne).
  return {
    ...DEFAULT_PRICES,
    ...override,
    models: [...(override.models || []), ...DEFAULT_PRICES.models],
    routing: { ...DEFAULT_PRICES.routing, ...(override.routing || {}) },
  };
}

export function findModel(prices, modelName) {
  if (!modelName) return null;
  const name = String(modelName).toLowerCase();
  for (const m of prices.models) {
    if (new RegExp(m.match).test(name)) return m;
  }
  return null;
}

export function findModelById(prices, id) {
  return prices.models.find((m) => m.id === id) || null;
}

// usage = { input, output, cacheWrite, cacheWrite1h, cacheRead } en tokens. cacheWrite1h est la
// part de cacheWrite écrite avec une durée de vie d'1 heure (facturée 2 × le prix d'entrée, au lieu
// de 1,25 × pour 5 minutes). speed = 'fast' : mode rapide, multiplicateur sur tous les tarifs.
// Retourne un coût en USD.
export function costOf(priceEntry, usage, { speed = 'standard', fastMultiplier = 1 } = {}) {
  if (!priceEntry) return null;
  let p = priceEntry;
  const promptTokens = (usage.input || 0) + (usage.cacheWrite || 0) + (usage.cacheRead || 0);
  if (p.longContext && promptTokens > p.longContext.threshold) p = { ...p, ...p.longContext };
  const m = speed === 'fast' ? fastMultiplier : 1;
  const write1h = Math.min(usage.cacheWrite1h || 0, usage.cacheWrite || 0);
  const write5m = (usage.cacheWrite || 0) - write1h;
  const price1h = p.cacheWrite1h ?? 2 * p.input;
  return (
    m *
    ((usage.input || 0) * p.input +
      (usage.output || 0) * p.output +
      write5m * p.cacheWrite +
      write1h * price1h +
      (usage.cacheRead || 0) * p.cacheRead) /
    1e6
  );
}
