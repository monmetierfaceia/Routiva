// Coût par requête. Deux sources possibles, toujours étiquetées :
//  - « constaté » : tokens renvoyés par l'API pendant le benchmark × tarif ;
//  - « estimé »  : formule ci-dessous avec des tailles de messages supposées.
// Sur les offres gratuites, le coût facturé est 0 $ ; on calcule aussi l'« équivalent payant » (estimé).
// Format de tarif identique à celui de Routiva Audit (USD par million de tokens) pour un futur moteur commun.

export function callCost(price, usage) {
  if (!price || usage?.input == null) return null;
  return ((usage.input || 0) * price.input + (usage.output || 0) * price.output) / 1e6;
}

// Modèle de coût analytique d'une requête selon le mode.
// q = tokens de la question, a = tokens d'une réponse, c = tokens d'une critique+révision,
// n = nombre de modèles participants, r = nombre de tours de critique.
// pIn/pOut = tarifs moyens (USD / M tokens) ; pArbIn/pArbOut = tarifs de l'arbitre.
export function estimate(mode, { q = 300, a = 600, c = 800, n = 3, r = 1, pIn, pOut, pArbIn = pIn, pArbOut = pOut, unanimityRate = 0 }) {
  const usd = (tin, tout, pi, po) => (tin * pi + tout * po) / 1e6;
  const solveOne = usd(q, a, pIn, pOut);
  if (mode === 'quick') return { calls: 1, usd: solveOne };
  if (mode === 'vote') return { calls: n, usd: n * solveOne };
  if (mode === 'cross-review') {
    const review = usd(q + a, c, pIn, pOut);
    const arb = usd(q + a + c, a, pArbIn, pArbOut);
    return { calls: 3, usd: solveOne + review + arb };
  }
  // council / deep debate : n réponses + r tours de n critiques + 1 arbitre.
  let total = n * solveOne;
  let calls = n;
  let ctx = a; // taille de la proposition d'un participant au tour courant
  for (let t = 0; t < r; t++) {
    total += n * usd(q + ctx + (n - 1) * ctx, c, pIn, pOut);
    calls += n;
    ctx = c;
  }
  // l'arbitre lit au pire n positions initiales + n révisées
  total += usd(q + n * a + n * c, a, pArbIn, pArbOut);
  calls += 1;
  const full = { calls, usd: total };
  if (!unanimityRate) return full;
  // Mode adaptatif : on n'engage le débat que si les réponses indépendantes divergent.
  return {
    calls: unanimityRate * n + (1 - unanimityRate) * calls,
    usd: unanimityRate * n * solveOne + (1 - unanimityRate) * total,
  };
}
