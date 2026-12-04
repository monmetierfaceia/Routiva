// Rapport Markdown (lisible tel quel dans un terminal). Chaque chiffre porte son étiquette.
// Deux langues : anglais (défaut) et français. Les phrases propres au rapport sont dans S.
import { costNature } from './figures.js';
import { formatters, natures, categoryLabel, confidenceLabel } from './i18n.js';

const day = (iso) => (iso ? iso.slice(0, 10) : '?');

function table(headers, rows) {
  return [`| ${headers.join(' | ')} |`, `|${headers.map(() => '---').join('|')}|`, ...rows.map((r) => `| ${r.join(' | ')} |`)].join('\n');
}

const lc = (s) => (s ? s.charAt(0).toLowerCase() + s.slice(1) : s);

const S = {
  fr: {
    sep: ' : ',
    listSep: ' ; ',
    noCalls: 'Aucun appel de modèle trouvé dans les journaux analysés. Vérifiez la période (--since) ou les dossiers (--claude-dir, --codex-dir).',
    period: (a, b, s, c, t) => `Période ${a} → ${b} : **${s} sessions**, **${c} appels de modèle** ${t}`,
    fewCalls: (n) => `> Seulement ${n} appels analysés : les chiffres ci-dessous sont fragiles. Relancez après quelques sessions de plus (ou --since all).`,
    budget: '## Où part votre budget',
    valueLabel: {
      api: 'coût API estimé',
      abonnement: 'équivalent API d’un usage couvert par votre abonnement : ce n’est pas une dépense',
      inconnu: 'équivalent au tarif API ; c’est votre facture seulement si vous payez à l’API (précisez avec --billing)',
    },
    shareOfUsage: (p) => `${p} de la consommation`,
    routedSub: (k, p, t) => `- ${k}, avec un routage adapté : consommation pondérée au tarif API réduite de **${p}** ${t}, soit du quota préservé, pas de l'argent.`,
    routedApi: (k, sim, sav, p, t) => `- ${k}, avec un routage adapté : **${sim}**, soit **${sav} (${p})** de moins ${t}, borne haute.`,
    thinking: (p, t) => `- Réflexion (thinking) : ${p} des tokens de sortie ${t}`,
    fast: (n, t) => `- Mode rapide : ${n} appels, comptés au tarif rapide (≈ 2 × le standard) ${t}`,
    model: 'Modèle', calls: 'Appels', valueShare: 'Part de la valeur', workType: 'Type de travail',
    topSessions: 'Sessions les plus coûteuses :',
    sessionCols: ['Date', 'Outil', 'Projet', 'Appels', 'Part', 'Contexte moyen'],
    ktokens: (n) => `${n} k tokens`,
    causes: '## Les causes principales et quoi changer',
    noCauses: 'Aucune habitude coûteuse détectée selon nos règles.',
    finding: 'Constat', gain: 'Gain possible', todo: 'À faire', paste: 'Prêt à coller', withConfig: '(avec --config)', confidence: 'Fiabilité du diagnostic',
    exportHint: { 'claude-subagent-explorateur': 'fichier `claude-code/agents/explorateur.md`', 'claude-model': 'fichier `claude-code/settings.json`' },
    overlap: 'Les gains de plusieurs causes se recoupent en partie : ne pas les additionner.',
    so: '## Une seconde IA vaudrait-elle son coût ?',
    soYes: (names, t) => `**Oui, probablement, mais seulement pour : ${names}.** Pour le reste, non. ${t}`,
    soNo: (reason, t) => `**Non : n'ajoutez pas de seconde IA pour l'instant.** Dans vos sessions, ${reason}. ${t}`,
    soCols: ['Type de tâche', 'Tâches', 'Part de la valeur', 'Reprises évitables', 'Coût des revues', 'Verdict'],
    soWorth: (r) => `revue probablement rentable : ${lc(r)}`,
    soNot: (r) => `pas de revue : ${lc(r)}`,
    vRule: (t) => `**Règle : une IA + une vérification exécutée (tests, build, linter) ; une seconde IA seulement quand cette vérification échoue.** ${t}`,
    vAdd: (p, n, t) => `- ${p} de vos ${n} tâches de modification se terminent sans aucune vérification exécutée ${t}. Avant toute seconde IA, demandez à l'agent de lancer les tests après chaque modification (par exemple une ligne dans CLAUDE.md ou AGENTS.md : « lance les tests après chaque changement »).`,
    vCond: (f, n, cond, always, t1, t2) => `- La vérification a échoué dans ${f} de vos ${n} tâches de modification ${t1}. Réserver la revue à ces tâches coûterait ${cond}, contre ${always} pour une revue systématique ${t2}.`,
    vFew: '- Trop peu de tâches de modification pour appliquer la règle à vos sessions.',
    soSignals: (e, f, t) => `- Signaux de résultat relevés : ${e} erreur(s) ou refus d'outils, ${f} correction(s) ratée(s) sur un fichier déjà modifié dans la même tâche. ${t}`,
    soMethod: (m) => `- Méthode : gain espéré = probabilité qu'une revue évite la reprise × reprises observées ; revue jugée rentable si ce gain dépasse ${m} fois son coût, sur au moins 3 tâches.`,
    soBench: (v) => `- Probabilités issues du benchmark Routiva (version ${v}). Elles restent des moyennes : votre cas peut différer.`,
    soHyp: (v) => `- Les probabilités utilisées sont des **hypothèses** (version ${v}), pas encore mesurées. Elles seront remplacées par les résultats de notre benchmark.`,
    soNever: "- Ce que Routiva ne recommande jamais : un débat à plusieurs tours entre IA. À calcul égal, il ne fait en général pas mieux qu'un vote ; ce qui aide, c'est une relecture par un modèle différent suivie d'une vérification (tests).",
    soTry: '- Pour savoir si ça marche : essayez sur les tâches indiquées, puis relancez Routiva Audit une semaine plus tard. Il comparera les boucles de correction par session avant et après.',
    soAlready: '- Un outil de revue multi-modèles apparaît déjà dans vos sessions.',
    soWaitlist: (u) => `Être prévenu si Routiva mesure aussi l'effet de vos revues multi-modèles : ${u}`,
    plans: '## Forfait ou API ?',
    projection: (d, ok) => `Projection sur 30 jours à partir de ${d} jour(s) observé(s)${ok ? '' : ' : moins de 7 jours, projection fragile'}.`,
    provider: { anthropic: 'Anthropic (Claude Code)', openai: 'OpenAI (Codex)' },
    planCols: ['Option', 'Prix mensuel', 'Ce que l’on sait'],
    apiNow: 'API, usage actuel', apiNowWhy: 'tarif public × vos tokens',
    apiRouted: 'API, routage adapté', apiRoutedWhy: 'borne haute de l’économie',
    planPrice: (usd, ok) => `${usd} $${ok ? '' : ' (prix à vérifier)'}`,
    planLimits: (d) => `Les limites des abonnements ne sont pas publiées en tokens : Routiva ne peut pas garantir qu'un usage y tient. Prix des forfaits relevés le ${d}.`,
    beforeAfter: (d) => `## Avant / après le ${d}`,
    baCols: ['', 'Avant', 'Après'],
    baRows: ['Appels', 'Sessions', 'Valeur par appel', 'Valeur par session', 'Boucles de correction par session', 'Erreurs d’outils par tâche', 'Corrections ratées sur le même fichier, par tâche', 'Tâches'],
    baChange: (p, t) => `Variation de la valeur par appel : **${p}** ${t}`,
    baThin: "Attention : moins de 20 appels sur l'une des périodes, la comparaison n'est pas significative.",
    baCause: 'Cette variation est observée, pas expliquée : le type de travail a pu changer entre les deux périodes.',
    method: '## Méthode et hypothèses',
    prices: (d) => `- Tarifs API : grille publique vérifiée le ${d}. Remplaçable avec --prices.`,
    classify: '- Classement des appels : heuristique fondée sur les outils appelés et la taille de la réponse ; il ne mesure pas la qualité du résultat.',
    simulation: "- Simulation : mêmes tokens, autre modèle. Borne haute : changer de modèle vide le cache, et un modèle plus petit peut demander plus d'échanges.",
    unverified: (p) => `- ${p} de la valeur repose sur des tarifs non vérifiés (verified: false dans src/prices.json).`,
    unknown: (l) => `- Modèles sans tarif connu, comptés à 0 : ${l}.`,
    unknownItem: (m, n) => `${m} (${n} appels)`,
    unusable: (src, n) => `- ${src} : ${n} fichier(s) sans compteur de tokens (ancienne version de l'outil ou format inconnu), ignoré(s).`,
    privacy: '- Confidentialité : analyse 100 % locale. Seules des métadonnées sont utilisées (modèle, compteurs de tokens, noms d’outils, horaires, longueur des messages) ; le texte des conversations et le code ne sont ni conservés, ni analysés, ni envoyés.',
    followUp: (d) => `## Suivi de votre configuration du ${d}`,
    applied: (l) => `Recommandations appliquées détectées : ${l}.`,
    notApplied: 'Aucune des recommandations générées ne semble appliquée (fichiers de configuration inchangés).',
    comeBack: (n, d) => `Il y a ${n} jour(s) : revenez à partir du ${d} pour une mesure avant/après fiable.`,
    below: 'La mesure avant/après est calculée plus bas.',
  },
  en: {
    sep: ': ',
    listSep: '; ',
    noCalls: 'No model calls found in the logs analyzed. Check the period (--since) or the folders (--claude-dir, --codex-dir).',
    period: (a, b, s, c, t) => `Period ${a} → ${b}: **${s} sessions**, **${c} model calls** ${t}`,
    fewCalls: (n) => `> Only ${n} calls analyzed: the figures below are fragile. Run again after a few more sessions (or with --since all).`,
    budget: '## Where your budget goes',
    valueLabel: {
      api: 'estimated API cost',
      abonnement: 'API equivalent of usage covered by your subscription: this is not spending',
      inconnu: 'equivalent at API prices; it is your bill only if you pay per API usage (set it with --billing)',
    },
    shareOfUsage: (p) => `${p} of usage`,
    routedSub: (k, p, t) => `- ${k}, with better routing: usage weighted at API prices down by **${p}** ${t}, i.e. quota saved, not money.`,
    routedApi: (k, sim, sav, p, t) => `- ${k}, with better routing: **${sim}**, i.e. **${sav} (${p})** less ${t}, upper bound.`,
    thinking: (p, t) => `- Thinking: ${p} of output tokens ${t}`,
    fast: (n, t) => `- Fast mode: ${n} calls, counted at the fast price (≈ 2 × standard) ${t}`,
    model: 'Model', calls: 'Calls', valueShare: 'Share of value', workType: 'Type of work',
    topSessions: 'Most expensive sessions:',
    sessionCols: ['Date', 'Tool', 'Project', 'Calls', 'Share', 'Average context'],
    ktokens: (n) => `${n}k tokens`,
    causes: '## Main causes and what to change',
    noCauses: 'No costly habit detected by our rules.',
    finding: 'Finding', gain: 'Possible gain', todo: 'What to do', paste: 'Ready to paste', withConfig: '(with --config)', confidence: 'Diagnosis confidence',
    exportHint: { 'claude-subagent-explorateur': 'file `claude-code/agents/explorer.md`', 'claude-model': 'file `claude-code/settings.json`' },
    overlap: 'Gains from several causes partly overlap: do not add them up.',
    so: '## Would a second AI be worth its cost?',
    soYes: (names, t) => `**Yes, probably, but only for: ${names}.** For everything else, no. ${t}`,
    soNo: (reason, t) => `**No: don't add a second AI for now.** In your sessions, there is ${reason}. ${t}`,
    soCols: ['Task type', 'Tasks', 'Share of value', 'Avoidable rework', 'Review cost', 'Verdict'],
    soWorth: (r) => `review probably worth it: ${lc(r)}`,
    soNot: (r) => `no review: ${lc(r)}`,
    vRule: (t) => `**Rule: one AI + an executed check (tests, build, linter); a second AI only when that check fails.** ${t}`,
    vAdd: (p, n, t) => `- ${p} of your ${n} edit tasks end without any executed check ${t}. Before any second AI, have the agent run the tests after each change (for instance one line in CLAUDE.md or AGENTS.md: "run the tests after every change").`,
    vCond: (f, n, cond, always, t1, t2) => `- The check failed in ${f} of your ${n} edit tasks ${t1}. Reviewing only those tasks would cost ${cond}, against ${always} for reviewing every task ${t2}.`,
    vFew: '- Too few edit tasks to apply the rule to your sessions.',
    soSignals: (e, f, t) => `- Outcome signals found: ${e} tool error(s) or refusal(s), ${f} failed fix(es) on a file already edited in the same task. ${t}`,
    soMethod: (m) => `- Method: expected gain = probability that a review avoids the rework × observed rework; a review is judged worth it if this gain exceeds ${m} times its cost, on at least 3 tasks.`,
    soBench: (v) => `- Probabilities from the Routiva benchmark (version ${v}). They remain averages: your case may differ.`,
    soHyp: (v) => `- The probabilities used are **hypotheses** (version ${v}), not yet measured. They will be replaced by the results of our benchmark.`,
    soNever: '- What Routiva never recommends: a multi-round debate between AIs. At equal compute, it generally does no better than a vote; what helps is a review by a different model followed by a check (tests).',
    soTry: '- To know if it works: try it on the tasks listed, then run Routiva Audit again a week later. It will compare fix loops per session before and after.',
    soAlready: '- A multi-model review tool already appears in your sessions.',
    soWaitlist: (u) => `Get notified if Routiva also measures the effect of your multi-model reviews: ${u}`,
    plans: '## Subscription or API?',
    projection: (d, ok) => `30-day projection from ${d} observed day(s)${ok ? '' : ': fewer than 7 days, fragile projection'}.`,
    provider: { anthropic: 'Anthropic (Claude Code)', openai: 'OpenAI (Codex)' },
    planCols: ['Option', 'Monthly price', 'What we know'],
    apiNow: 'API, current usage', apiNowWhy: 'public price × your tokens',
    apiRouted: 'API, better routing', apiRoutedWhy: 'upper bound of the saving',
    planPrice: (usd, ok) => `$${usd}${ok ? '' : ' (price to verify)'}`,
    planLimits: (d) => `Subscription limits are not published in tokens: Routiva cannot guarantee that your usage fits. Plan prices checked on ${d}.`,
    beforeAfter: (d) => `## Before / after ${d}`,
    baCols: ['', 'Before', 'After'],
    baRows: ['Calls', 'Sessions', 'Value per call', 'Value per session', 'Fix loops per session', 'Tool errors per task', 'Failed fixes on the same file, per task', 'Tasks'],
    baChange: (p, t) => `Change in value per call: **${p}** ${t}`,
    baThin: 'Warning: fewer than 20 calls in one of the periods, the comparison is not significant.',
    baCause: 'This change is observed, not explained: the kind of work may have changed between the two periods.',
    method: '## Method and assumptions',
    prices: (d) => `- API prices: public price list checked on ${d}. Can be replaced with --prices.`,
    classify: '- Call classification: heuristic based on the tools called and the response size; it does not measure the quality of the result.',
    simulation: '- Simulation: same tokens, another model. Upper bound: switching models empties the cache, and a smaller model may need more exchanges.',
    unverified: (p) => `- ${p} of the value relies on unverified prices (verified: false in src/prices.json).`,
    unknown: (l) => `- Models with no known price, counted as 0: ${l}.`,
    unknownItem: (m, n) => `${m} (${n} calls)`,
    unusable: (src, n) => `- ${src}: ${n} file(s) without token counts (older tool version or unknown format), ignored.`,
    privacy: '- Privacy: 100% local analysis. Only metadata is used (model, token counters, tool names, timestamps, message lengths); the text of your conversations and your code are never stored, analyzed or sent.',
    followUp: (d) => `## Follow-up on your configuration from ${d}`,
    applied: (l) => `Applied recommendations detected: ${l}.`,
    notApplied: 'None of the generated recommendations seems applied (configuration files unchanged).',
    comeBack: (n, d) => `${n} day(s) ago: come back from ${d} for a reliable before/after measurement.`,
    below: 'The before/after measurement is computed below.',
  },
};

export function renderReport(res, opts = {}) {
  const { version = '', billing = {}, diagnostics = [], comparison = null, plans = null, prices = {}, followUp = null, secondOpinion = null, waitlist = null, topN = 8, lang = 'en', unusable = {} } = opts;
  const L = S[lang === 'fr' ? 'fr' : 'en'];
  const F = formatters(lang);
  const N = natures(lang);
  const { usd, int } = F;
  const sep = L.sep;
  const pct = (part, whole) => F.pct(whole > 0 ? part / whole : 0);
  const signedPct = (x) => `${x > 0 ? '+' : ''}${F.pct(x)}`;
  const tag = (nature) => `[${N[nature].label}]`;
  const out = [];
  const used = new Set(['observe']);
  const isSub = (src) => (billing[src] || 'inconnu') === 'abonnement';
  const anySub = res.bySource.some((s) => isSub(s.key));
  // Pas de dollars simulés sur un usage couvert par abonnement : on parle en part de consommation.
  const amount = (v) => (anySub ? L.shareOfUsage(pct(v, res.total.value)) : usd(v));
  const money = (v, nature) => `${amount(v)} ${tag(nature)}`;

  out.push(`# Routiva Audit${version ? ` v${version}` : ''}`, '');
  if (res.callCount === 0) {
    out.push(L.noCalls);
    return out.join('\n');
  }
  out.push(L.period(day(res.period.first), day(res.period.last), int(res.sessionCount), int(res.callCount), tag('observe')), '');
  if (res.meetsMinCalls === false) out.push(L.fewCalls(int(res.callCount)), '');

  if (followUp) out.push(...renderFollowUp(followUp, L), '');

  out.push(L.budget, '');
  for (const s of res.bySource) {
    const mode = billing[s.key] || 'inconnu';
    const nature = costNature(mode);
    used.add(nature);
    out.push(`- ${s.key}${sep}**${usd(s.value)}** ${tag(nature)}, ${L.valueLabel[mode]}`);
  }
  used.add('simule');
  for (const s of res.bySource) {
    const saving = s.value - s.simulated;
    out.push(isSub(s.key)
      ? L.routedSub(s.key, pct(saving, s.value), tag('simule'))
      : L.routedApi(s.key, usd(s.simulated), usd(saving), pct(saving, s.value), tag('simule')));
  }
  if (res.total.tokens.thinking > 0) out.push(L.thinking(pct(res.total.tokens.thinking, res.total.tokens.output), tag('observe')));
  if (res.total.fastCalls > 0) out.push(L.fast(int(res.total.fastCalls), tag('observe')));
  out.push('');
  out.push(table([L.model, L.calls, L.valueShare], res.byModel.slice(0, topN).map((m) => [m.key, int(m.calls), pct(m.value, res.total.value)])));
  out.push('');
  out.push(table([L.workType, L.calls, L.valueShare], res.byCategory.map((c) => [categoryLabel(lang, c.key, c.label), int(c.calls), pct(c.value, res.total.value)])));
  out.push('');
  out.push(L.topSessions, '');
  out.push(table(L.sessionCols, res.sessions.slice(0, 5).map((s) => [day(s.first), s.source, s.project || '?', int(s.calls), pct(s.value, res.total.value), L.ktokens(int((s.tokens.input + s.tokens.cacheRead + s.tokens.cacheWrite) / s.calls / 1000))])));
  out.push('');

  out.push(L.causes, '');
  if (!diagnostics.length) out.push(L.noCauses, '');
  diagnostics.forEach((d, i) => {
    out.push(`### ${i + 1}. ${d.title}`);
    out.push(`- ${L.finding}${sep}${d.evidence} ${tag('observe')}`);
    if (d.impact) out.push(`- ${L.gain}${sep}${money(d.impact, 'simule')}`);
    out.push(`- ${L.todo}${sep}${d.action}`);
    if (d.exportId && L.exportHint[d.exportId]) out.push(`- ${L.paste}${sep}${L.exportHint[d.exportId]} ${L.withConfig}`);
    out.push(`- ${L.confidence}${sep}${confidenceLabel(lang, d.confidence)}`, '');
  });
  if (diagnostics.filter((d) => d.impact).length > 1) out.push(L.overlap, '');

  if (secondOpinion) {
    const so = secondOpinion;
    used.add('non_prouve');
    out.push(L.so, '');
    if (so.recommended) {
      const names = so.profiles.filter((p) => p.worth).map((p) => p.label.toLowerCase());
      out.push(L.soYes(names.join(L.listSep), tag('non_prouve')), '');
    } else {
      out.push(L.soNo(so.reason, tag('non_prouve')), '');
    }
    out.push(table(L.soCols, so.profiles.map((p) => [
      p.label,
      int(p.tasks),
      pct(p.value, res.total.value),
      p.review ? `${amount(p.avoidable)} ${tag('observe')}` : '—',
      p.review ? `${amount(p.reviewCost)} ${tag('estime')}` : '—',
      p.worth ? L.soWorth(p.review) : L.soNot(p.reason),
    ])));
    out.push('');
    const v = so.verification;
    if (v) {
      out.push(L.vRule(tag('non_prouve')), '');
      if (v.rule === 'add-verification') out.push(L.vAdd(pct(v.editTasks - v.verifiedTasks, v.editTasks), int(v.editTasks), tag('observe')));
      else if (v.rule === 'conditional-review') out.push(L.vCond(int(v.failedTasks), int(v.editTasks), amount(v.conditionalReviewCost), amount(v.alwaysReviewCost), tag('observe'), tag('estime')));
      else out.push(L.vFew);
      out.push('');
    }
    out.push(L.soSignals(int(so.toolErrors), int(so.sameFileCycles), tag('observe')));
    out.push(L.soMethod(String(so.margin ?? 1.5).replace('.', lang === 'fr' ? ',' : '.')));
    out.push(so.paramsSource === 'benchmark' ? L.soBench(so.paramsVersion) : L.soHyp(so.paramsVersion));
    out.push(L.soNever);
    if (so.recommended) out.push(L.soTry);
    if (so.alreadyUsing) out.push(L.soAlready);
    if (waitlist && so.recommended) out.push('', L.soWaitlist(waitlist));
    out.push('');
  }

  if (plans && plans.providers.length) {
    used.add('estime');
    out.push(L.plans, '');
    out.push(L.projection(Math.round(plans.projection.days), plans.projection.reliable), '');
    for (const p of plans.providers) {
      out.push(`**${L.provider[p.provider] || p.provider}**`, '');
      out.push(table(L.planCols, [
        [L.apiNow, `${usd(p.apiMonthly)} ${tag('estime')}`, L.apiNowWhy],
        [L.apiRouted, `${usd(p.apiMonthlyRouted)} ${tag('simule')}`, L.apiRoutedWhy],
        ...p.plans.map((pl) => [pl.label, L.planPrice(pl.usd, pl.verified), pl.usage]),
      ]));
      out.push('', `→ ${p.verdict}`, '');
    }
    out.push(L.planLimits(plans.checked), '');
  }

  if (comparison) {
    used.add('constate');
    const c = comparison;
    const r = L.baRows;
    out.push(L.beforeAfter(c.date), '');
    out.push(table(L.baCols, [
      [r[0], int(c.before.calls), int(c.after.calls)],
      [r[1], int(c.before.sessions), int(c.after.sessions)],
      [r[2], usd(c.before.perCall), usd(c.after.perCall)],
      [r[3], usd(c.before.perSession), usd(c.after.perSession)],
      [r[4], F.dec(c.before.loopsPerSession), F.dec(c.after.loopsPerSession)],
      [r[5], F.dec(c.before.errorsPerTask), F.dec(c.after.errorsPerTask)],
      [r[6], F.dec(c.before.sameFileCyclesPerTask), F.dec(c.after.sameFileCyclesPerTask)],
      [r[7], int(c.before.tasks), int(c.after.tasks)],
    ]));
    out.push('');
    if (c.perCallChange != null) out.push(L.baChange(signedPct(c.perCallChange), tag('constate')));
    if (!c.enoughData) out.push(L.baThin);
    out.push(L.baCause, '');
  }

  out.push(L.method, '');
  for (const n of used) out.push(`- **${N[n].label}**${sep}${N[n].meaning}`);
  out.push(L.prices(prices.checked || '?'));
  out.push(L.classify);
  out.push(L.simulation);
  if (res.unverifiedValue > 0) out.push(L.unverified(pct(res.unverifiedValue, res.total.value)));
  if (res.unknownModels.length) out.push(L.unknown(res.unknownModels.map((u) => L.unknownItem(u.model, u.calls)).join(', ')));
  for (const [src, u] of Object.entries(unusable || {})) if (u.files) out.push(L.unusable(src, u.files));
  out.push(L.privacy);
  return out.join('\n');
}

function renderFollowUp(f, L) {
  const lines = [L.followUp(day(f.at)), ''];
  lines.push(f.applied.length ? L.applied(f.applied.join(', ')) : L.notApplied);
  if (f.days < 7) lines.push(L.comeBack(f.days, day(new Date(Date.parse(f.at) + 7 * 86400e3).toISOString())));
  else lines.push(L.below);
  return lines;
}
