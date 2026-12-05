// Règle de décision par catégorie de tâche, destinée à Routiva Audit.
// Principe : « une seule IA » est la réponse par défaut. Une stratégie plus coûteuse n'est recommandée
// que si son gain de qualité est CONSTATÉ (borne basse de l'IC 95 % > 0 face à l'IA seule).
// Le coût compte les tokens (entrée + sortie) constatés ; la durée est le temps réel (étapes parallèles).
import { compare, summary } from './report.js';

const MARGIN = 0.05; // écart de précision jugé négligeable entre deux stratégies qui gagnent toutes deux

function costOf(s) {
  return s.input + s.output;
}

// rows : lignes du benchmark ; ref : identifiant du modèle de référence (participant n°1).
// Retourne { [catégorie]: { recommandation, statut, ... } }
export function decisionRule(rows, ref, { budgets = [1.5, 4, 12] } = {}) {
  const base = `seul:${ref}`;
  const out = {};
  for (const type of [...new Set(rows.filter((r) => !r.error).map((r) => r.type))]) {
    const sub = rows.filter((r) => r.type === type);
    const stats = new Map(summary(sub).map((s) => [s.arm, s]));
    const b = stats.get(base);
    if (!b) continue;
    const arms = [...stats.values()].map((s) => {
      const c = s.arm === base ? null : compare(sub, base, s.arm);
      return {
        mode: s.arm,
        precision: s.acc,
        gainVsSeule: c ? c.diff : 0,
        ic95: c ? [c.lo, c.hi] : [0, 0],
        bonnesReponsesCassees: c ? c.aRightBWrong : 0,
        multiplicateurCout: costOf(s) / Math.max(1, costOf(b)),
        multiplicateurDuree: b.wallMs ? s.wallMs / b.wallMs : null,
        gainConstate: c ? c.lo > 0 : false,
        perteConstatee: c ? c.hi < 0 : false,
      };
    });
    const winners = arms.filter((a) => a.gainConstate);
    const pick = (cands) => {
      if (!cands.length) return null;
      const best = Math.max(...cands.map((a) => a.precision));
      return cands.filter((a) => best - a.precision < MARGIN).sort((x, y) => x.multiplicateurCout - y.multiplicateurCout)[0];
    };
    const choice = pick(winners);
    // Autre IA seule, moins chère et non inférieure : c'est une ÉCONOMIE MESURÉE (pas un gain de qualité).
    const cheaperSingle = arms
      .filter((a) => a.mode.startsWith('seul:') && a.mode !== base && a.multiplicateurCout < 0.8 && a.ic95[0] > -MARGIN)
      .sort((x, y) => x.multiplicateurCout - y.multiplicateurCout)[0];
    const parBudget = Object.fromEntries(
      budgets.map((B) => {
        const p = pick(winners.filter((a) => a.multiplicateurCout <= B));
        return [`≤×${B}`, p ? p.mode : base];
      }),
    );
    out[type] = {
      recommandation: choice ? choice.mode : base,
      statut: choice
        ? `amélioration de qualité constatée : ${(100 * choice.gainVsSeule).toFixed(1)} pts (IC 95 % ${(100 * choice.ic95[0]).toFixed(1)} à ${(100 * choice.ic95[1]).toFixed(1)}) pour un coût ×${choice.multiplicateurCout.toFixed(1)}`
        : 'aucune amélioration constatée : une seule IA suffit',
      economieMesuree: cheaperSingle
        ? `${cheaperSingle.mode} : coût ×${cheaperSingle.multiplicateurCout.toFixed(2)}, écart ${(100 * cheaperSingle.gainVsSeule).toFixed(1)} pts (non inférieur à ${100 * MARGIN} pts près)`
        : null,
      parBudget,
      precisionIASeule: b.acc,
      n: b.n,
      strategies: arms,
    };
  }
  return out;
}

export function renderDecision(rule) {
  const L = ['## Règle de décision par catégorie (pour Routiva Audit)', ''];
  L.push('Par défaut : **une seule IA**. Une stratégie plus chère n\'est retenue que si son gain est constaté (IC 95 % > 0).', '');
  L.push('| Catégorie | Recommandation | Statut | Budget ≤×1,5 | ≤×4 | ≤×12 | Économie mesurée |', '|---|---|---|---|---|---|---|');
  for (const [type, r] of Object.entries(rule)) {
    const pb = Object.values(r.parBudget);
    L.push(`| ${type} (n=${r.n}) | ${r.recommandation} | ${r.statut} | ${pb[0]} | ${pb[1]} | ${pb[2]} | ${r.economieMesuree || '—'} |`);
  }
  L.push('', 'Les économies « théoriques » (tarifs × tokens supposés) sont dans docs/council/dossier-technique.md ; ici tout est constaté sur le benchmark.');
  return L.join('\n');
}
