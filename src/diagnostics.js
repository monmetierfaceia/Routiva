// Diagnostic : explique POURQUOI la consommation est élevée, avec la preuve chiffrée
// et une action concrète. Chaque règle est indépendante, testable, et n'utilise que des métadonnées.

import { diagnosticText } from './i18n.js';

const share = (part, whole) => (whole > 0 ? part / whole : 0);
const promptTokens = (u) => (u.input || 0) + (u.cacheWrite || 0) + (u.cacheRead || 0);

export const RULES = [
  {
    id: 'gros-modele-taches-simples',
    run(res) {
      const hits = res.calls.filter((c) => (c.category === 'exploration' || c.category === 'simple') && c.simulated < c.value);
      const value = hits.reduce((n, c) => n + c.value, 0);
      if (hits.length < 5 || share(value, res.total.value) < 0.05) return null;
      const saving = hits.reduce((n, c) => n + c.value - c.simulated, 0);
      return {
        vars: { n: hits.length, share: share(value, res.total.value) },
        impact: saving,
        stake: value,
        exportId: 'claude-subagent-explorateur',
        confidence: 'moyenne',
      };
    },
  },
  {
    id: 'cache-faible',
    run(res) {
      const bad = res.sessions.filter((s) => s.calls >= 10 && share(s.tokens.cacheRead, promptTokens(s.tokens)) < 0.5);
      const value = bad.reduce((n, s) => n + s.value, 0);
      if (!bad.length || share(value, res.total.value) < 0.05) return null;
      return {
        vars: { n: bad.length, share: share(value, res.total.value) },
        impact: null,
        stake: value,
        confidence: 'moyenne',
      };
    },
  },
  {
    id: 'contexte-gonfle',
    run(res) {
      const big = res.calls.filter((c) => promptTokens(c.usage) > 150000);
      const value = big.reduce((n, c) => n + c.value, 0);
      if (big.length < 5 || share(value, res.total.value) < 0.1) return null;
      return {
        vars: { n: big.length, share: share(value, res.total.value) },
        impact: null,
        stake: value,
        confidence: 'haute',
      };
    },
  },
  {
    id: 'sessions-marathon',
    run(res) {
      if (res.sessions.length < 3) return null;
      const top = res.sessions.slice(0, Math.max(1, Math.ceil(res.sessions.length * 0.1)));
      const value = top.reduce((n, s) => n + s.value, 0);
      if (share(value, res.total.value) < 0.4) return null;
      return {
        vars: { n: top.length, total: res.sessions.length, share: share(value, res.total.value) },
        impact: null,
        stake: value / 2,
        confidence: 'haute',
      };
    },
  },
  {
    id: 'mode-rapide',
    run(res) {
      const fast = res.calls.filter((c) => c.speed === 'fast');
      const premium = fast.reduce((n, c) => n + (c.fastPremium || 0), 0);
      if (!fast.length || share(premium, res.total.value) < 0.05) return null;
      return {
        vars: { n: fast.length, share: share(fast.reduce((n, c) => n + c.value, 0), res.total.value) },
        impact: premium,
        stake: premium,
        confidence: 'haute',
      };
    },
  },
  {
    id: 'version-ancienne',
    run(res) {
      const hits = res.calls.filter((c) => c.sameFamily);
      if (!hits.length) return null;
      const saving = hits.reduce((n, c) => n + c.value - c.simulated, 0);
      if (share(saving, res.total.value) < 0.02) return null;
      const ids = [...new Set(hits.map((c) => c.priceId))].join(', ');
      return {
        vars: { n: hits.length, ids },
        impact: saving,
        stake: saving,
        exportId: 'claude-model',
        confidence: 'haute',
      };
    },
  },
  {
    id: 'exploration-en-boucle',
    run(res) {
      // Répétitions : longues suites d'appels en lecture seule dans une même session.
      const bySession = new Map();
      for (const c of res.calls) {
        const k = `${c.source}:${c.sessionId}`;
        if (!bySession.has(k)) bySession.set(k, []);
        bySession.get(k).push(c);
      }
      let loops = 0;
      let value = 0;
      for (const list of bySession.values()) {
        list.sort((a, b) => String(a.timestamp).localeCompare(String(b.timestamp)));
        let run = [];
        const flush = () => {
          if (run.length >= 12) {
            loops += 1;
            value += run.reduce((n, c) => n + c.value, 0);
          }
          run = [];
        };
        for (const c of list) (c.category === 'exploration' ? run.push(c) : flush());
        flush();
      }
      if (!loops) return null;
      return {
        vars: { n: loops, share: share(value, res.total.value) },
        impact: null,
        stake: value,
        confidence: 'faible',
      };
    },
  },
];

// Retourne au plus `max` causes, les plus coûteuses d'abord (valeur concernée).
export function diagnose(res, { max = 3, lang = 'en' } = {}) {
  if (!res.callCount) return [];
  const out = [];
  for (const r of RULES) {
    const f = r.run(res);
    if (f) out.push({ id: r.id, ...diagnosticText(lang, r.id, f.vars), ...f });
  }
  return out.sort((a, b) => b.stake - a.stake).slice(0, max);
}
