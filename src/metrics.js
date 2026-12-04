// Indicateurs de suivi calculés à partir des signaux anonymes reçus (quelle que soit leur voie :
// base de données ou tickets GitHub). Mêmes règles que les vues SQL de supabase/migrations/ :
// - utilisation qualifiée = signal externe (internal = false), rapport délivré, au moins 20 appels,
//   au plus une par installation et par jour (heure de Paris) ;
// - critère d'arrêt = sur les 100 premières installations qualifiées, au moins 20 % appliquent une
//   recommandation et au moins 25 % reviennent à J+7 ou plus.
const parisDay = (iso) => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'Europe/Paris' });
const DAY = 86400e3;

export function qualifiedUsages(events) {
  const byKey = new Map();
  for (const e of events) {
    if (e.internal || !e.report_delivered || !e.meets_min_calls) continue;
    const jour = parisDay(e.received_at);
    const k = `${e.install_id}|${jour}`;
    const q = byKey.get(k) || { install_id: e.install_id, jour, premier_signal: e.received_at, config_generee: false, mesure_avant_apres: false, reco_appliquee: false, seconde_opinion_recommandee: false };
    if (e.received_at < q.premier_signal) q.premier_signal = e.received_at;
    q.config_generee ||= Boolean(e.config_written);
    q.mesure_avant_apres ||= Boolean(e.compare_run);
    q.reco_appliquee ||= Boolean(e.reco_applied);
    q.seconde_opinion_recommandee ||= Boolean(e.second_opinion_recommended);
    byKey.set(k, q);
  }
  return [...byKey.values()];
}

export function computeKpis(events) {
  const q = qualifiedUsages(events);
  const installs = new Map();
  for (const u of q) {
    const i = installs.get(u.install_id) || { first: u.premier_signal, firstDay: u.jour, days: [] };
    if (u.premier_signal < i.first) [i.first, i.firstDay] = [u.premier_signal, u.jour];
    i.days.push(u);
    installs.set(u.install_id, i);
  }
  const first100 = [...installs.entries()].sort((a, b) => a[1].first.localeCompare(b[1].first)).slice(0, 100);
  const followed = first100.map(([, i]) => ({
    applied: i.days.some((d) => d.reco_appliquee),
    back7: i.days.some((d) => Date.parse(d.jour) - Date.parse(i.firstDay) >= 7 * DAY),
  }));
  const n = followed.length;
  const applied = followed.filter((f) => f.applied).length;
  const back7 = followed.filter((f) => f.back7).length;
  return {
    qualifiedUsages: q.length,
    qualifiedInstalls: installs.size,
    returningInstalls: [...installs.values()].filter((i) => i.days.length > 1).length,
    configsGenerated: q.filter((u) => u.config_generee).length,
    beforeAfterMeasured: q.filter((u) => u.mesure_avant_apres).length,
    internalExcluded: events.filter((e) => e.internal).length,
    stopCriterion: {
      installsFollowed: n,
      pctApplied: n ? Math.round((1000 * applied) / n) / 10 : null,
      pctBackDay7: n ? Math.round((1000 * back7) / n) / 10 : null,
      met: n >= 100 && applied >= 0.2 * n && back7 >= 0.25 * n,
    },
  };
}
