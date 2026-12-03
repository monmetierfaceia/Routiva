// Diagnostic : explique POURQUOI la consommation est élevée, avec la preuve chiffrée
// et une action concrète. Chaque règle est indépendante, testable, et n'utilise que des métadonnées.

const share = (part, whole) => (whole > 0 ? part / whole : 0);
const promptTokens = (u) => (u.input || 0) + (u.cacheWrite || 0) + (u.cacheRead || 0);

export const RULES = [
  {
    id: 'gros-modele-taches-simples',
    title: 'Un modèle haut de gamme fait du travail de lecture',
    run(res) {
      const hits = res.calls.filter((c) => (c.category === 'exploration' || c.category === 'simple') && c.simulated < c.value);
      const value = hits.reduce((n, c) => n + c.value, 0);
      if (hits.length < 5 || share(value, res.total.value) < 0.05) return null;
      const saving = hits.reduce((n, c) => n + c.value - c.simulated, 0);
      return {
        evidence: `${hits.length} appels de lecture/recherche ou d'échange court (${pct(share(value, res.total.value))} de la valeur totale) passent par un modèle plus cher que nécessaire.`,
        impact: saving,
        stake: value,
        exportId: 'claude-subagent-explorateur',
        action: "Déléguer l'exploration à un sous-agent sur un petit modèle (fichier explorateur.md généré par --config).",
        confidence: 'moyenne',
      };
    },
  },
  {
    id: 'cache-faible',
    title: 'Le cache de prompt est peu réutilisé',
    run(res) {
      const bad = res.sessions.filter((s) => s.calls >= 10 && share(s.tokens.cacheRead, promptTokens(s.tokens)) < 0.5);
      const value = bad.reduce((n, s) => n + s.value, 0);
      if (!bad.length || share(value, res.total.value) < 0.05) return null;
      return {
        evidence: `${bad.length} session(s) relisent moins de 50 % de leur contexte depuis le cache (${pct(share(value, res.total.value))} de la valeur totale). Une lecture en cache coûte ~10 fois moins qu'une entrée normale.`,
        impact: null,
        stake: value,
        action: "Éviter de changer de modèle ou de modifier CLAUDE.md/AGENTS.md en cours de session ; éviter les pauses de plus de 5 minutes en pleine tâche (le cache expire).",
        confidence: 'moyenne',
      };
    },
  },
  {
    id: 'contexte-gonfle',
    title: 'Le contexte grossit trop avant chaque appel',
    run(res) {
      const big = res.calls.filter((c) => promptTokens(c.usage) > 150000);
      const value = big.reduce((n, c) => n + c.value, 0);
      if (big.length < 5 || share(value, res.total.value) < 0.1) return null;
      return {
        evidence: `${big.length} appels envoient plus de 150 000 tokens de contexte (${pct(share(value, res.total.value))} de la valeur totale).`,
        impact: null,
        stake: value,
        action: 'Repartir sur un contexte propre entre deux tâches (/clear), résumer plus tôt (/compact), confier les recherches longues à un sous-agent qui ne renvoie que la conclusion.',
        confidence: 'haute',
      };
    },
  },
  {
    id: 'sessions-marathon',
    title: 'Quelques sessions concentrent la dépense',
    run(res) {
      if (res.sessions.length < 3) return null;
      const top = res.sessions.slice(0, Math.max(1, Math.ceil(res.sessions.length * 0.1)));
      const value = top.reduce((n, s) => n + s.value, 0);
      if (share(value, res.total.value) < 0.4) return null;
      return {
        evidence: `${top.length} session(s) sur ${res.sessions.length} représentent ${pct(share(value, res.total.value))} de la valeur totale (voir « Sessions les plus coûteuses »).`,
        impact: null,
        stake: value / 2,
        action: 'Découper les longues sessions par sous-tâche ; une session courte garde un contexte petit et un cache efficace.',
        confidence: 'haute',
      };
    },
  },
  {
    id: 'mode-rapide',
    title: 'Le mode rapide double le prix de nombreux appels',
    run(res) {
      const fast = res.calls.filter((c) => c.speed === 'fast');
      const premium = fast.reduce((n, c) => n + (c.fastPremium || 0), 0);
      if (!fast.length || share(premium, res.total.value) < 0.05) return null;
      return {
        evidence: `${fast.length} appels en mode rapide (${pct(share(fast.reduce((n, c) => n + c.value, 0), res.total.value))} de la valeur totale), facturé environ 2 fois le tarif standard.`,
        impact: premium,
        stake: premium,
        action: "Réserver le mode rapide (/fast) aux moments où vous attendez activement la réponse ; le désactiver pour les tâches longues ou en arrière-plan.",
        confidence: 'haute',
      };
    },
  },
  {
    id: 'version-ancienne',
    title: "Une ancienne version de modèle coûte plus cher que la nouvelle",
    run(res) {
      const hits = res.calls.filter((c) => c.sameFamily);
      if (!hits.length) return null;
      const saving = hits.reduce((n, c) => n + c.value - c.simulated, 0);
      if (share(saving, res.total.value) < 0.02) return null;
      const ids = [...new Set(hits.map((c) => c.priceId))].join(', ');
      return {
        evidence: `${hits.length} appels utilisent ${ids}, plus cher que la version la plus récente de la même famille.`,
        impact: saving,
        stake: saving,
        exportId: 'claude-model',
        action: 'Choisir explicitement la version récente (alias « opus », « sonnet », « haiku » dans Claude Code).',
        confidence: 'haute',
      };
    },
  },
  {
    id: 'exploration-en-boucle',
    title: "Des boucles d'exploration sans action",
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
        evidence: `${loops} série(s) d'au moins 12 appels de lecture consécutifs sans modification (${pct(share(value, res.total.value))} de la valeur totale).`,
        impact: null,
        stake: value,
        action: "Indiquer d'emblée les fichiers ou dossiers concernés, ou documenter la structure du projet dans CLAUDE.md / AGENTS.md pour raccourcir la recherche.",
        confidence: 'faible',
      };
    },
  },
];

function pct(x) {
  return `${Math.round(x * 100)} %`;
}

// Retourne au plus `max` causes, les plus coûteuses d'abord (valeur concernée).
export function diagnose(res, { max = 3 } = {}) {
  if (!res.callCount) return [];
  const out = [];
  for (const r of RULES) {
    const f = r.run(res);
    if (f) out.push({ id: r.id, title: r.title, ...f });
  }
  return out.sort((a, b) => b.stake - a.stake).slice(0, max);
}
