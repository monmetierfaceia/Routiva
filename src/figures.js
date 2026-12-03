// Nature de chaque chiffre affiché. Aucun chiffre ne sort sans son étiquette.
export const NATURES = {
  observe: {
    label: 'observé',
    meaning: 'Compteur lu tel quel dans vos journaux locaux (tokens, appels, sessions).',
  },
  exact: {
    label: 'exact',
    meaning: "Montant facturé, connu avec certitude (import d'une facture ou d'un export de l'éditeur). Non disponible en v0.1 : les journaux locaux ne contiennent pas la facture.",
  },
  estime: {
    label: 'estimé',
    meaning: "Tokens relevés × tarif public de l'API à la date indiquée. Approche votre facture uniquement si vous payez à l'API.",
  },
  abonnement: {
    label: 'couvert par abonnement',
    meaning: "Valeur équivalente au tarif API d'un usage couvert par un forfait (Claude Pro/Max, ChatGPT). Ce n'est PAS une dépense : le forfait est fixe, l'usage consomme un quota.",
  },
  simule: {
    label: 'simulé',
    meaning: "Recalcul des mêmes tokens avec un autre modèle. Borne haute : ne garantit ni une qualité équivalente, ni le même nombre de tokens.",
  },
  non_prouve: {
    label: 'hypothèse non prouvée',
    meaning: "Estimation fondée sur des signaux indirects (boucles de correction). Rien dans vos journaux ne prouve que la recommandation aurait l'effet décrit : seule la mesure avant/après le dira.",
  },
  constate: {
    label: 'constaté',
    meaning: "Écart observé entre deux périodes réelles (avant/après un changement). Mesure une variation, pas sa cause.",
  },
};

export const BILLING_MODES = ['api', 'abonnement', 'inconnu'];
// Noms anglais acceptés : subscription = abonnement, unknown = inconnu.
const BILLING_ALIASES = { subscription: 'abonnement', sub: 'abonnement', unknown: 'inconnu' };

// "--billing api" ou "--billing claude-code=abonnement,codex=api"
export function parseBilling(value, sources) {
  const res = Object.fromEntries(sources.map((s) => [s, 'inconnu']));
  if (!value) return res;
  for (const part of value.split(',')) {
    const [a, b] = part.split('=').map((x) => x.trim());
    const raw = b === undefined ? a : b;
    const mode = BILLING_ALIASES[raw] || raw;
    if (!BILLING_MODES.includes(mode)) throw new Error(`invalid --billing: "${raw}" (api, subscription or unknown)`);
    if (b === undefined) for (const s of sources) res[s] = mode;
    else res[a] = mode;
  }
  return res;
}

export function costNature(billingMode) {
  return billingMode === 'abonnement' ? 'abonnement' : 'estime';
}

export const fig = (value, nature, method) => ({ value, nature, ...(method ? { method } : {}) });
