// Langue du rapport : anglais par défaut, français si la langue du système est le français
// (ou --lang fr). Toutes les phrases affichées à l'utilisateur sont ici, dans les deux langues.
import { NATURES as NATURES_FR } from './figures.js';

export const LANGS = ['en', 'fr'];

export function detectLang(env = process.env, explicit) {
  if (explicit) {
    const l = String(explicit).toLowerCase().slice(0, 2);
    if (!LANGS.includes(l)) throw new Error(`--lang: "${explicit}" is not supported (en, fr)`);
    return l;
  }
  let raw = env.ROUTIVA_LANG || env.LC_ALL || env.LC_MESSAGES || env.LANG || '';
  if (!raw) {
    try {
      raw = Intl.DateTimeFormat().resolvedOptions().locale || '';
    } catch {
      raw = '';
    }
  }
  return /^fr/i.test(raw) ? 'fr' : 'en';
}

// Formats de nombres.
export function formatters(lang) {
  if (lang === 'fr') {
    const int = (n) => Math.round(n).toLocaleString('fr-FR');
    return {
      int,
      usd: (n) => (Math.abs(n) >= 100 ? `${int(n)} $` : `${n.toFixed(2).replace('.', ',')} $`),
      pct: (x) => `${Math.round(x * 100)} %`,
      dec: (n, d = 2) => n.toFixed(d).replace('.', ','),
    };
  }
  const int = (n) => Math.round(n).toLocaleString('en-US');
  return {
    int,
    usd: (n) => (Math.abs(n) >= 100 ? `$${int(n)}` : `$${n.toFixed(2)}`),
    pct: (x) => `${Math.round(x * 100)}%`,
    dec: (n, d = 2) => n.toFixed(d),
  };
}

const NATURES_EN = {
  observe: { label: 'observed', meaning: 'Counter read as-is from your local logs (tokens, calls, sessions).' },
  exact: { label: 'exact', meaning: 'Billed amount known for certain (imported invoice or vendor export). Not available in v0.1: local logs do not contain your invoice.' },
  estime: { label: 'estimated', meaning: 'Tokens counted × public API price on the date shown. Close to your bill only if you pay per API usage.' },
  abonnement: { label: 'covered by subscription', meaning: 'API-price equivalent of usage covered by a plan (Claude Pro/Max, ChatGPT). This is NOT spending: the plan price is fixed, usage consumes a quota.' },
  simule: { label: 'simulated', meaning: 'The same tokens recomputed with another model. Upper bound: guarantees neither the same quality nor the same token count.' },
  non_prouve: { label: 'unproven hypothesis', meaning: 'Estimate based on indirect signals (fix loops). Nothing in your logs proves the recommendation would have the effect described: only the before/after measurement will tell.' },
  constate: { label: 'measured', meaning: 'Difference observed between two real periods (before/after a change). Measures a variation, not its cause.' },
};

export const natures = (lang) => (lang === 'fr' ? NATURES_FR : NATURES_EN);

const CATEGORY_EN = {
  exploration: 'Exploration (reading, searching)',
  simple: 'Short exchange',
  edition: 'Code edits / commands',
  delegation: 'Delegation to a subagent',
  raisonnement: 'Reasoning / design',
};
export const categoryLabel = (lang, key, fallback) => (lang === 'fr' ? fallback : CATEGORY_EN[key] || fallback);

const CONFIDENCE_EN = { haute: 'high', moyenne: 'medium', faible: 'low' };
export const confidenceLabel = (lang, c) => (lang === 'fr' ? c : CONFIDENCE_EN[c] || c);

// Diagnostics : titre, constat et action, à partir des variables calculées par chaque règle.
export function diagnosticText(lang, id, v) {
  const { pct } = formatters(lang);
  const T = {
    fr: {
      'gros-modele-taches-simples': {
        title: 'Un modèle haut de gamme fait du travail de lecture',
        evidence: `${v.n} appels de lecture/recherche ou d'échange court (${pct(v.share)} de la valeur totale) passent par un modèle plus cher que nécessaire.`,
        action: "Déléguer l'exploration à un sous-agent sur un petit modèle (fichier explorateur.md généré par --config).",
      },
      'cache-faible': {
        title: 'Le cache de prompt est peu réutilisé',
        evidence: `${v.n} session(s) relisent moins de 50 % de leur contexte depuis le cache (${pct(v.share)} de la valeur totale). Une lecture en cache coûte ~10 fois moins qu'une entrée normale.`,
        action: 'Éviter de changer de modèle ou de modifier CLAUDE.md/AGENTS.md en cours de session ; éviter les pauses de plus de 5 minutes en pleine tâche (le cache expire).',
      },
      'contexte-gonfle': {
        title: 'Le contexte grossit trop avant chaque appel',
        evidence: `${v.n} appels envoient plus de 150 000 tokens de contexte (${pct(v.share)} de la valeur totale).`,
        action: 'Repartir sur un contexte propre entre deux tâches (/clear), résumer plus tôt (/compact), confier les recherches longues à un sous-agent qui ne renvoie que la conclusion.',
      },
      'sessions-marathon': {
        title: 'Quelques sessions concentrent la dépense',
        evidence: `${v.n} session(s) sur ${v.total} représentent ${pct(v.share)} de la valeur totale (voir « Sessions les plus coûteuses »).`,
        action: 'Découper les longues sessions par sous-tâche ; une session courte garde un contexte petit et un cache efficace.',
      },
      'mode-rapide': {
        title: 'Le mode rapide double le prix de nombreux appels',
        evidence: `${v.n} appels en mode rapide (${pct(v.share)} de la valeur totale), facturé environ 2 fois le tarif standard.`,
        action: 'Réserver le mode rapide (/fast) aux moments où vous attendez activement la réponse ; le désactiver pour les tâches longues ou en arrière-plan.',
      },
      'version-ancienne': {
        title: 'Une ancienne version de modèle coûte plus cher que la nouvelle',
        evidence: `${v.n} appels utilisent ${v.ids}, plus cher que la version la plus récente de la même famille.`,
        action: 'Choisir explicitement la version récente (alias « opus », « sonnet », « haiku » dans Claude Code).',
      },
      'exploration-en-boucle': {
        title: "Des boucles d'exploration sans action",
        evidence: `${v.n} série(s) d'au moins 12 appels de lecture consécutifs sans modification (${pct(v.share)} de la valeur totale).`,
        action: "Indiquer d'emblée les fichiers ou dossiers concernés, ou documenter la structure du projet dans CLAUDE.md / AGENTS.md pour raccourcir la recherche.",
      },
    },
    en: {
      'gros-modele-taches-simples': {
        title: 'A top-tier model is doing read-only work',
        evidence: `${v.n} read/search or short-exchange calls (${pct(v.share)} of total value) go through a more expensive model than needed.`,
        action: 'Delegate exploration to a subagent on a small model (explorer.md file generated by --config).',
      },
      'cache-faible': {
        title: 'The prompt cache is poorly reused',
        evidence: `${v.n} session(s) read less than 50% of their context from cache (${pct(v.share)} of total value). A cache read costs ~10 times less than regular input.`,
        action: 'Avoid switching models or editing CLAUDE.md/AGENTS.md mid-session; avoid pauses longer than 5 minutes in the middle of a task (the cache expires).',
      },
      'contexte-gonfle': {
        title: 'Context grows too large before each call',
        evidence: `${v.n} calls send more than 150,000 tokens of context (${pct(v.share)} of total value).`,
        action: 'Start from a clean context between tasks (/clear), summarize earlier (/compact), hand long searches to a subagent that only returns its conclusion.',
      },
      'sessions-marathon': {
        title: 'A few sessions account for most of the spend',
        evidence: `${v.n} of ${v.total} session(s) represent ${pct(v.share)} of total value (see "Most expensive sessions").`,
        action: 'Split long sessions by subtask; a short session keeps a small context and an effective cache.',
      },
      'mode-rapide': {
        title: 'Fast mode doubles the price of many calls',
        evidence: `${v.n} calls in fast mode (${pct(v.share)} of total value), billed at about 2 times the standard price.`,
        action: 'Keep fast mode (/fast) for moments when you are actively waiting for the answer; turn it off for long or background tasks.',
      },
      'version-ancienne': {
        title: 'An older model version costs more than the new one',
        evidence: `${v.n} calls use ${v.ids}, more expensive than the latest version in the same family.`,
        action: 'Pick the latest version explicitly (aliases "opus", "sonnet", "haiku" in Claude Code).',
      },
      'exploration-en-boucle': {
        title: 'Exploration loops with no action',
        evidence: `${v.n} run(s) of at least 12 consecutive read calls with no edit (${pct(v.share)} of total value).`,
        action: 'Point to the relevant files or folders up front, or document the project layout in CLAUDE.md / AGENTS.md to shorten the search.',
      },
    },
  };
  return T[lang === 'fr' ? 'fr' : 'en'][id];
}

// Seconde opinion : libellés des profils et raisons.
const PROFILE_EN = {
  'boucle-correction': {
    label: 'Fix loop (edit, test, edit again)',
    review: 'Review of the diff by a model from another family, then rerun the tests',
    why: 'Gains measured in research when the review is followed by an executable check (tests), especially on code.',
  },
  'plan-couteux': {
    label: 'Long plan followed by a large implementation',
    review: 'Review of the plan by a model from another family before implementing',
    why: 'A design mistake is paid for across the whole implementation; weaker evidence, no executable check of the plan.',
  },
  'relance-humaine': {
    label: 'Fix you requested right after (short message)',
    review: 'Review of the result by a second model before it is handed back to you',
    why: 'Indirect signal: a short follow-up suggests an unsatisfying result, without proving it.',
  },
  'passe-unique': {
    label: 'Edit that worked the first time',
    review: null,
    why: 'Nothing to fix: a review would only add cost.',
  },
  lecture: {
    label: 'Reading, search, commands without edits, short exchange',
    review: null,
    why: 'Research shows no gain from multi-model approaches on simple tasks.',
  },
};

export function profileText(lang, key, conf) {
  if (lang === 'fr' || !PROFILE_EN[key]) return { label: conf.label, review: conf.review, why: conf.why };
  const en = PROFILE_EN[key];
  // Une revue désactivée dans les paramètres reste désactivée, quelle que soit la langue.
  return { label: en.label, review: conf.review ? en.review : null, why: en.why };
}

export function secondOpinionReason(lang, code, v = {}) {
  const T = {
    fr: {
      'few-tasks': `trop peu de tâches (${v.tasks}) pour conclure`,
      'low-share': 'les reprises pèsent trop peu dans votre consommation',
      'not-worth': 'la revue coûterait plus que ce qu’elle éviterait probablement',
      'some-worth': 'au moins un type de tâche où une revue vaut probablement son coût',
      'none-worth': 'aucun type de tâche où une revue vaudrait probablement son coût',
    },
    en: {
      'few-tasks': `too few tasks (${v.tasks}) to conclude`,
      'low-share': 'rework weighs too little in your usage',
      'not-worth': 'the review would cost more than it would probably save',
      'some-worth': 'at least one task type where a review is probably worth its cost',
      'none-worth': 'no task type where a review would probably be worth its cost',
    },
  };
  return T[lang === 'fr' ? 'fr' : 'en'][code];
}

// Forfait ou API : verdict par fournisseur.
export function planVerdict(lang, code, v = {}) {
  const fr = lang === 'fr';
  if (code === 'no-plan') return fr ? 'Aucun forfait connu pour ce fournisseur.' : 'No known plan for this provider.';
  if (code === 'api-cheaper') {
    return fr
      ? `À l'API, votre usage actuel coûterait moins que ${v.label} (${v.usd} $) : si vous êtes abonné, vérifiez que le forfait vous sert vraiment.`
      : `At API prices, your current usage would cost less than ${v.label} ($${v.usd}): if you subscribe, check that the plan really pays off for you.`;
  }
  if (code === 'routed-cheaper') {
    return fr
      ? `Votre usage actuel vaut plus que ${v.label} au tarif API, mais avec un routage adapté il pourrait coûter moins à l'API (simulé, borne haute).`
      : `Your current usage is worth more than ${v.label} at API prices, but with better routing it could cost less at the API (simulated, upper bound).`;
  }
  return fr
    ? `Votre usage vaut ${v.ratio} fois le prix de ${v.label} en tarif API : un forfait est probablement plus avantageux, si ses limites suffisent (non publiées en tokens).`
    : `Your usage is worth ${v.ratio} times the price of ${v.label} at API prices: a plan is probably the better deal, if its limits are enough (not published in tokens).`;
}
