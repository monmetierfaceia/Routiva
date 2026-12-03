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

// usage = { input, output, cacheWrite, cacheRead } en tokens. Retourne un coût en USD.
export function costOf(priceEntry, usage) {
  if (!priceEntry) return null;
  let p = priceEntry;
  const promptTokens = (usage.input || 0) + (usage.cacheWrite || 0) + (usage.cacheRead || 0);
  if (p.longContext && promptTokens > p.longContext.threshold) p = { ...p, ...p.longContext };
  return (
    ((usage.input || 0) * p.input +
      (usage.output || 0) * p.output +
      (usage.cacheWrite || 0) * p.cacheWrite +
      (usage.cacheRead || 0) * p.cacheRead) /
    1e6
  );
}
