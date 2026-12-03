// Rapport Markdown (lisible tel quel dans un terminal). Chaque chiffre porte son étiquette.
import { NATURES, costNature } from './figures.js';

const usd = (n) => (Math.abs(n) >= 100 ? `${Math.round(n).toLocaleString('fr-FR')} $` : `${n.toFixed(2).replace('.', ',')} $`);
const pct = (part, whole) => (whole > 0 ? `${Math.round((part / whole) * 100)} %` : '0 %');
const signedPct = (x) => `${x > 0 ? '+' : ''}${Math.round(x * 100)} %`;
const int = (n) => Math.round(n).toLocaleString('fr-FR');
const day = (iso) => (iso ? iso.slice(0, 10) : '?');
const tag = (nature) => `[${NATURES[nature].label}]`;

function table(headers, rows) {
  return [`| ${headers.join(' | ')} |`, `|${headers.map(() => '---').join('|')}|`, ...rows.map((r) => `| ${r.join(' | ')} |`)].join('\n');
}

const VALUE_LABEL = {
  api: 'coût API estimé',
  abonnement: 'équivalent API d’un usage couvert par votre abonnement : ce n’est pas une dépense',
  inconnu: 'équivalent au tarif API ; c’est votre facture seulement si vous payez à l’API (précisez avec --billing)',
};

const EXPORT_HINT = {
  'claude-subagent-explorateur': 'fichier `claude-code/agents/explorateur.md`',
  'claude-model': 'fichier `claude-code/settings.json`',
};

export function renderReport(res, opts = {}) {
  const { version = '', billing = {}, diagnostics = [], comparison = null, plans = null, prices = {}, followUp = null, secondOpinion = null, waitlist = null, topN = 8 } = opts;
  const out = [];
  const used = new Set(['observe']);
  const isSub = (src) => (billing[src] || 'inconnu') === 'abonnement';
  const anySub = res.bySource.some((s) => isSub(s.key));
  // Pas de dollars simulés sur un usage couvert par abonnement : on parle en part de consommation.
  const money = (v, nature) => (anySub ? `${pct(v, res.total.value)} de la consommation` : usd(v)) + ` ${tag(nature)}`;

  out.push(`# Routiva Audit${version ? ` v${version}` : ''}`, '');
  if (res.callCount === 0) {
    out.push('Aucun appel de modèle trouvé dans les journaux analysés. Vérifiez la période (--since) ou les dossiers (--claude-dir, --codex-dir).');
    return out.join('\n');
  }
  out.push(`Période ${day(res.period.first)} → ${day(res.period.last)} : **${int(res.sessionCount)} sessions**, **${int(res.callCount)} appels de modèle** ${tag('observe')}`, '');

  if (followUp) out.push(...renderFollowUp(followUp), '');

  out.push('## Où part votre budget', '');
  for (const s of res.bySource) {
    const mode = billing[s.key] || 'inconnu';
    const nature = costNature(mode);
    used.add(nature);
    out.push(`- ${s.key} : **${usd(s.value)}** ${tag(nature)}, ${VALUE_LABEL[mode]}`);
  }
  used.add('simule');
  for (const s of res.bySource) {
    const saving = s.value - s.simulated;
    out.push(isSub(s.key)
      ? `- ${s.key}, avec un routage adapté : consommation pondérée au tarif API réduite de **${pct(saving, s.value)}** ${tag('simule')}, soit du quota préservé, pas de l'argent.`
      : `- ${s.key}, avec un routage adapté : **${usd(s.simulated)}**, soit **${usd(saving)} (${pct(saving, s.value)})** de moins ${tag('simule')}, borne haute.`);
  }
  out.push('');
  out.push(table(['Modèle', 'Appels', 'Part de la valeur'], res.byModel.slice(0, topN).map((m) => [m.key, int(m.calls), pct(m.value, res.total.value)])));
  out.push('');
  out.push(table(['Type de travail', 'Appels', 'Part de la valeur'], res.byCategory.map((c) => [c.label, int(c.calls), pct(c.value, res.total.value)])));
  out.push('');
  out.push('Sessions les plus coûteuses :', '');
  out.push(table(['Date', 'Outil', 'Projet', 'Appels', 'Part', 'Contexte moyen'], res.sessions.slice(0, 5).map((s) => [day(s.first), s.source, s.project || '?', int(s.calls), pct(s.value, res.total.value), `${int((s.tokens.input + s.tokens.cacheRead + s.tokens.cacheWrite) / s.calls / 1000)} k tokens`])));
  out.push('');

  out.push('## Les causes principales et quoi changer', '');
  if (!diagnostics.length) out.push('Aucune habitude coûteuse détectée selon nos règles.', '');
  diagnostics.forEach((d, i) => {
    out.push(`### ${i + 1}. ${d.title}`);
    out.push(`- Constat : ${d.evidence} ${tag('observe')}`);
    if (d.impact) out.push(`- Gain possible : ${money(d.impact, 'simule')}`);
    out.push(`- À faire : ${d.action}`);
    if (d.exportId && EXPORT_HINT[d.exportId]) out.push(`- Prêt à coller : ${EXPORT_HINT[d.exportId]} (avec --config)`);
    out.push(`- Fiabilité du diagnostic : ${d.confidence}`, '');
  });
  if (diagnostics.filter((d) => d.impact).length > 1) out.push('Les gains de plusieurs causes se recoupent en partie : ne pas les additionner.', '');

  if (secondOpinion) {
    const so = secondOpinion;
    used.add('non_prouve');
    out.push('## Seconde opinion : vaut-elle son coût ?', '');
    if (so.recommended) {
      out.push(`**Probablement oui, sur vos boucles de correction.** ${tag('non_prouve')}`, '');
      out.push(`- Constat : ${so.loops} demande(s) où le modèle a modifié le code, exécuté une commande puis re-modifié au moins 3 fois (${so.cycles} cycles au total). Ces reprises représentent ${pct(so.reworkValue, res.total.value)} de la valeur totale. ${tag('observe')}`);
      out.push(`- Coût estimé d'une revue croisée à chaque boucle : environ ${anySub ? pct(so.reviewCost, res.total.value) + ' de la consommation' : usd(so.reviewCost)}, soit ${Math.round(so.reworkValue / Math.max(so.reviewCost, 1e-9))} fois moins que les reprises observées. ${tag('estime')}`);
      out.push("- À essayer : quand une correction ne passe pas du premier coup, faire relire le diff par un modèle d'une autre famille (par exemple Codex qui relit Claude, ou l'inverse), puis relancer les tests. Une seule relecture, pas de débat : les études montrent qu'un débat à plusieurs tours ne fait pas mieux qu'un vote, alors qu'une revue suivie d'une vérification par les tests aide sur le code.");
      out.push("- Ce n'est pas prouvé : rien ne dit qu'une revue aurait évité ces reprises. Relancez Routiva Audit une semaine après l'avoir essayé : il comparera le nombre de boucles par session avant et après.");
    } else {
      out.push(`**Probablement pas pour l'instant** : ${so.reason}. ${tag('non_prouve')}`);
    }
    out.push(`- Inutile dans tous les cas pour l'exploration et les échanges courts (${pct(so.notWorthShare * res.total.value, res.total.value)} de votre valeur) : une seconde opinion y coûte sans rien apporter de mesurable.`);
    if (so.alreadyUsing) out.push('- Un outil de revue multi-modèles apparaît déjà dans vos sessions.');
    if (waitlist && so.recommended) out.push('', `Être prévenu si Routiva mesure aussi l'effet de vos revues multi-modèles : ${waitlist}`);
    out.push('');
  }

  if (plans && plans.providers.length) {
    used.add('estime');
    out.push('## Forfait ou API ?', '');
    out.push(`Projection sur 30 jours à partir de ${Math.round(plans.projection.days)} jour(s) observé(s)${plans.projection.reliable ? '' : ' : moins de 7 jours, projection fragile'}.`, '');
    const PROVIDER = { anthropic: 'Anthropic (Claude Code)', openai: 'OpenAI (Codex)' };
    for (const p of plans.providers) {
      out.push(`**${PROVIDER[p.provider] || p.provider}**`, '');
      out.push(table(['Option', 'Prix mensuel', 'Ce que l’on sait'], [
        ['API, usage actuel', `${usd(p.apiMonthly)} ${tag('estime')}`, 'tarif public × vos tokens'],
        ['API, routage adapté', `${usd(p.apiMonthlyRouted)} ${tag('simule')}`, 'borne haute de l’économie'],
        ...p.plans.map((pl) => [pl.label, `${pl.usd} $${pl.verified ? '' : ' (prix à vérifier)'}`, pl.usage]),
      ]));
      out.push('', `→ ${p.verdict}`, '');
    }
    out.push(`Les limites des abonnements ne sont pas publiées en tokens : Routiva ne peut pas garantir qu'un usage y tient. Prix des forfaits relevés le ${plans.checked}.`, '');
  }

  if (comparison) {
    used.add('constate');
    const c = comparison;
    out.push(`## Avant / après le ${c.date}`, '');
    out.push(table(['', 'Avant', 'Après'], [
      ['Appels', int(c.before.calls), int(c.after.calls)],
      ['Sessions', int(c.before.sessions), int(c.after.sessions)],
      ['Valeur par appel', usd(c.before.perCall), usd(c.after.perCall)],
      ['Valeur par session', usd(c.before.perSession), usd(c.after.perSession)],
      ['Boucles de correction par session', c.before.loopsPerSession.toFixed(2).replace('.', ','), c.after.loopsPerSession.toFixed(2).replace('.', ',')],
    ]));
    out.push('');
    if (c.perCallChange != null) out.push(`Variation de la valeur par appel : **${signedPct(c.perCallChange)}** ${tag('constate')}`);
    if (!c.enoughData) out.push("Attention : moins de 20 appels sur l'une des périodes, la comparaison n'est pas significative.");
    out.push('Cette variation est observée, pas expliquée : le type de travail a pu changer entre les deux périodes.', '');
  }

  out.push('## Méthode et hypothèses', '');
  for (const n of used) out.push(`- **${NATURES[n].label}** : ${NATURES[n].meaning}`);
  out.push(`- Tarifs API : grille publique vérifiée le ${prices.checked || '?'}. Remplaçable avec --prices.`);
  out.push('- Classement des appels : heuristique fondée sur les outils appelés et la taille de la réponse ; il ne mesure pas la qualité du résultat.');
  out.push("- Simulation : mêmes tokens, autre modèle. Borne haute : changer de modèle vide le cache, et un modèle plus petit peut demander plus d'échanges.");
  if (res.unverifiedValue > 0) out.push(`- ${pct(res.unverifiedValue, res.total.value)} de la valeur repose sur des tarifs non vérifiés (verified: false dans src/prices.json).`);
  if (res.unknownModels.length) out.push(`- Modèles sans tarif connu, comptés à 0 : ${res.unknownModels.map((u) => `${u.model} (${u.calls} appels)`).join(', ')}.`);
  out.push('- Confidentialité : analyse 100 % locale. Seules des métadonnées sont utilisées (modèle, compteurs de tokens, noms d’outils, horaires, longueur des messages) ; le texte des conversations et le code ne sont ni conservés, ni analysés, ni envoyés.');
  return out.join('\n');
}

function renderFollowUp(f) {
  const lines = [`## Suivi de votre configuration du ${day(f.at)}`, ''];
  lines.push(f.applied.length
    ? `Recommandations appliquées détectées : ${f.applied.join(', ')}.`
    : 'Aucune des recommandations générées ne semble appliquée (fichiers de configuration inchangés).');
  if (f.days < 7) lines.push(`Il y a ${f.days} jour(s) : revenez à partir du ${day(new Date(Date.parse(f.at) + 7 * 86400e3).toISOString())} pour une mesure avant/après fiable.`);
  else lines.push('La mesure avant/après est calculée plus bas.');
  return lines;
}
