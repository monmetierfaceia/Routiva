// Agrège les appels : valeur au tarif API, simulation d'un routage adapté, sessions coûteuses.
import { findModel, findModelById, costOf } from './pricing.js';
import { classifyTurn, CATEGORIES, THRESHOLDS } from './classify.js';
import { assessSecondOpinion } from './second-opinion.js';

export const QUALIFIED_MIN_CALLS = 20;

function latestOfFamily(prices, entry) {
  let best = entry;
  for (const m of prices.models) {
    if (m.provider === entry.provider && m.family === entry.family && (m.rank || 0) > (best.rank || 0)) best = m;
  }
  return best;
}

// Modèle cible d'un appel. Règles prudentes :
// - jamais de montée en gamme proposée ;
// - le raisonnement garde son niveau ;
// - à niveau égal : version la plus récente de la même famille (si moins chère).
export function recommendModel(prices, current, category) {
  if (!current) return null;
  const needed = CATEGORIES[category].tier;
  const targetTier = category === 'raisonnement' ? current.tier : Math.min(current.tier, needed);
  if (targetTier === current.tier) return latestOfFamily(prices, current);
  const id = prices.routing[current.provider] && prices.routing[current.provider][String(targetTier)];
  return (id && findModelById(prices, id)) || latestOfFamily(prices, current);
}

const emptyAgg = () => ({ calls: 0, value: 0, simulated: 0, tokens: { input: 0, output: 0, cacheWrite: 0, cacheWrite1h: 0, cacheRead: 0, thinking: 0 }, fastCalls: 0 });

function add(agg, c) {
  agg.calls += 1;
  agg.value += c.value;
  agg.simulated += c.simulated;
  for (const k of Object.keys(agg.tokens)) agg.tokens[k] += c.usage[k] || 0;
  if (c.speed === 'fast') agg.fastCalls += 1;
}

function grow(map, key, init) {
  if (!map.has(key)) map.set(key, init());
  return map.get(key);
}

// Enrichit chaque appel : catégorie, modèle reconnu, valeur au tarif API, valeur simulée.
export function priceCalls(calls, prices, { thresholds = THRESHOLDS } = {}) {
  return calls.map((call) => {
    const category = classifyTurn(call, thresholds);
    const current = findModel(prices, call.model);
    const target = recommendModel(prices, current, category);
    const fast = { speed: call.speed, fastMultiplier: (prices.fastMode && prices.fastMode.multiplier) || 1 };
    const value = costOf(current, call.usage, fast) ?? 0;
    let simulated = value;
    let targetId = current ? current.id : null;
    let sameFamily = false;
    if (current && target && target.id !== current.id) {
      // Même vitesse pour le modèle cible : l'écart mesure le changement de modèle seul
      // (le surcoût du mode rapide fait l'objet d'un diagnostic séparé).
      const v = costOf(target, call.usage, fast);
      if (v != null && v < value) {
        simulated = v;
        targetId = target.id;
        sameFamily = target.family === current.family;
      }
    }
    return { ...call, fastPremium: call.speed === 'fast' && fast.fastMultiplier > 1 ? value * (1 - 1 / fast.fastMultiplier) : 0, category, priceId: current ? current.id : null, verified: current ? current.verified : false, value, simulated, targetId, sameFamily };
  });
}

export function analyze(rawCalls, prices, opts = {}) {
  const calls = priceCalls(rawCalls, prices, opts);
  const maps = { model: new Map(), category: new Map(), source: new Map(), project: new Map(), session: new Map() };
  const switches = new Map();
  const unknownModels = new Map();
  const total = emptyAgg();
  let first = null;
  let last = null;
  let unverifiedValue = 0;

  for (const c of calls) {
    add(total, c);
    add(grow(maps.model, c.model, emptyAgg), c);
    add(grow(maps.category, c.category, emptyAgg), c);
    add(grow(maps.source, c.source, emptyAgg), c);
    add(grow(maps.project, c.project || '(inconnu)', emptyAgg), c);
    const s = grow(maps.session, `${c.source}:${c.sessionId}`, () => ({ ...emptyAgg(), source: c.source, sessionId: c.sessionId, project: c.project, first: c.timestamp, last: c.timestamp }));
    add(s, c);
    if (c.timestamp) {
      if (!s.first || c.timestamp < s.first) s.first = c.timestamp;
      if (!s.last || c.timestamp > s.last) s.last = c.timestamp;
      if (!first || c.timestamp < first) first = c.timestamp;
      if (!last || c.timestamp > last) last = c.timestamp;
    }
    if (!c.priceId) grow(unknownModels, c.model, () => ({ calls: 0 })).calls += 1;
    else if (!c.verified) unverifiedValue += c.value;
    if (c.simulated < c.value) {
      const sw = grow(switches, `${c.priceId}→${c.targetId}`, () => ({ from: c.priceId, to: c.targetId, categories: new Set(), calls: 0, saving: 0 }));
      sw.calls += 1;
      sw.saving += c.value - c.simulated;
      sw.categories.add(c.category);
    }
  }

  const list = (m) => [...m.entries()].map(([key, v]) => ({ key, ...v })).sort((a, b) => b.value - a.value);
  return {
    calls,
    callCount: total.calls,
    sessionCount: maps.session.size,
    period: { first, last },
    total: { ...total, saving: total.value - total.simulated },
    byModel: list(maps.model),
    byCategory: list(maps.category).map((c) => ({ ...c, label: CATEGORIES[c.key].label })),
    bySource: list(maps.source),
    byProject: list(maps.project),
    sessions: list(maps.session),
    switches: [...switches.values()].map((s) => ({ ...s, categories: [...s.categories] })).sort((a, b) => b.saving - a.saving),
    unknownModels: [...unknownModels.entries()].map(([model, v]) => ({ model, ...v })),
    unverifiedValue,
    meetsMinCalls: total.calls >= QUALIFIED_MIN_CALLS,
  };
}

// Mesure avant/après : compare deux périodes réelles autour d'une date de changement.
export function compareAt(rawCalls, prices, dateIso) {
  const cut = Date.parse(dateIso);
  if (Number.isNaN(cut)) throw new Error(`--compare-at invalide : « ${dateIso} » (format AAAA-MM-JJ)`);
  const dated = rawCalls.filter((c) => c.timestamp);
  const before = analyze(dated.filter((c) => Date.parse(c.timestamp) < cut), prices);
  const after = analyze(dated.filter((c) => Date.parse(c.timestamp) >= cut), prices);
  const perCall = (r) => (r.callCount ? r.total.value / r.callCount : 0);
  const perSession = (r) => (r.sessionCount ? r.total.value / r.sessionCount : 0);
  const days = (r) => (r.period.first ? Math.max(1, (Date.parse(r.period.last) - Date.parse(r.period.first)) / 86400e3) : 0);
  const summary = (r) => ({ calls: r.callCount, sessions: r.sessionCount, days: days(r), value: r.total.value, perCall: perCall(r), perSession: perSession(r), mix: r.byModel.map((m) => ({ model: m.key, share: r.total.value ? m.value / r.total.value : 0 })) });
  const signals = (r) => {
    const so = assessSecondOpinion(r);
    return { loopsPerSession: so.loopsPerSession, errorsPerTask: so.tasks ? so.toolErrors / so.tasks : 0, sameFileCyclesPerTask: so.tasks ? so.sameFileCycles / so.tasks : 0, tasks: so.tasks };
  };
  const b = { ...summary(before), ...signals(before) };
  const a = { ...summary(after), ...signals(after) };
  return {
    date: dateIso,
    before: b,
    after: a,
    perCallChange: b.perCall ? (a.perCall - b.perCall) / b.perCall : null,
    perSessionChange: b.perSession ? (a.perSession - b.perSession) / b.perSession : null,
    enoughData: before.callCount >= QUALIFIED_MIN_CALLS && after.callCount >= QUALIFIED_MIN_CALLS,
  };
}
