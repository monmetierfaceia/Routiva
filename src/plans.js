// Comparaison des forfaits : API à l'usage contre abonnements, par fournisseur.
// Seule affirmation possible : le coût mensuel de chaque option et la valeur API projetée
// de votre usage. Les quotas des abonnements n'étant pas publiés en tokens, on ne dit jamais
// qu'un usage « tient » dans un forfait.

const DAY = 86400e3;

export function monthlyProjection(res) {
  if (!res.period.first || !res.period.last) return null;
  // Au moins 7 jours d'observation pour projeter sur un mois ; en dessous, on le signale.
  const days = Math.max(1, (Date.parse(res.period.last) - Date.parse(res.period.first)) / DAY);
  return { days, factor: 30 / days, reliable: days >= 7 };
}

export function comparePlans(res, prices) {
  const proj = monthlyProjection(res);
  if (!proj || !prices.plans) return null;
  const providers = new Map();
  for (const c of res.calls) {
    if (!c.priceId) continue;
    const prov = prices.models.find((m) => m.id === c.priceId).provider;
    const p = providers.get(prov) || { value: 0, simulated: 0, calls: 0 };
    p.value += c.value;
    p.simulated += c.simulated;
    p.calls += 1;
    providers.set(prov, p);
  }
  const out = [];
  for (const [provider, p] of providers) {
    const apiMonthly = p.value * proj.factor;
    const apiMonthlyRouted = p.simulated * proj.factor;
    const plans = prices.plans.list.filter((pl) => pl.provider === provider).map((pl) => ({ ...pl, ratio: apiMonthly / pl.usd }));
    const cheapest = plans.reduce((a, b) => (a && a.usd <= b.usd ? a : b), null);
    let verdict;
    if (!cheapest) verdict = 'Aucun forfait connu pour ce fournisseur.';
    else if (apiMonthly < cheapest.usd) verdict = `À l'API, votre usage actuel coûterait moins que ${cheapest.label} (${cheapest.usd} $) : si vous êtes abonné, vérifiez que le forfait vous sert vraiment.`;
    else if (apiMonthlyRouted < cheapest.usd) verdict = `Votre usage actuel vaut plus que ${cheapest.label} au tarif API, mais avec un routage adapté il pourrait coûter moins à l'API (simulé, borne haute).`;
    else {
      const fit = plans.filter((pl) => pl.usd <= apiMonthly).sort((a, b) => b.usd - a.usd)[0];
      verdict = `Votre usage vaut ${Math.round(apiMonthly / fit.usd)} fois le prix de ${fit.label} en tarif API : un forfait est probablement plus avantageux, si ses limites suffisent (non publiées en tokens).`;
    }
    out.push({ provider, calls: p.calls, apiMonthly, apiMonthlyRouted, plans, verdict });
  }
  return { projection: proj, providers: out, checked: prices.plans.checked };
}
