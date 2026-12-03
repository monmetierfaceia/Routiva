import { parseArgs } from 'node:util';
import { readFileSync, writeFileSync, rmSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { homedir } from 'node:os';
import { loadPrices } from './pricing.js';
import { ADAPTERS } from './adapters/index.js';
import { analyze, compareAt } from './analyze.js';
import { diagnose } from './diagnostics.js';
import { parseBilling } from './figures.js';
import { renderReport } from './report.js';
import { buildConfigs, writeConfigs } from './config-gen.js';
import { buildPayload, sendPayload } from './telemetry.js';
import { comparePlans } from './plans.js';
import { assessSecondOpinion, loadSecondOpinionParams, waitlistUrl, REVIEW_TOOL_PATTERN } from './second-opinion.js';
import { loadState, recordConfig, lastConfig, detectApplied, daysBetween } from './state.js';

export const VERSION = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;

const HELP = `routiva-audit v${VERSION}
Diagnostic 100 % local de vos sessions Claude Code et Codex : où part votre budget IA,
pourquoi, quoi changer, et l'effet réel du changement. Métadonnées seulement.

Usage : npx routiva-audit [options]

  --since <durée>          Période : 7d, 30d, 12w, all (défaut : 30d)
  --source <id>            claude-code, codex ou all (défaut : all)
  --billing <mode>         Comment vous payez : api, abonnement ou inconnu (défaut : inconnu)
                           Par outil : --billing claude-code=abonnement,codex=api
  --config <dossier>       Écrit la configuration de routage prête à coller
  --compare-at <date>      Mesure avant/après un changement fait à cette date (AAAA-MM-JJ)
  --out <fichier.md>       Écrit aussi le rapport dans un fichier
  --json                   Sortie JSON (chaque chiffre avec sa nature)
  --prices <fichier.json>  Remplace la grille tarifaire (format de src/prices.json)
  --second-opinion-params <fichier.json>  Paramètres mesurés de la seconde opinion (format de src/second-opinion-params.json)
  --claude-dir <dossier>   Dossier Claude Code (défaut : $CLAUDE_CONFIG_DIR, ~/.claude, ~/.config/claude)
  --codex-dir <dossier>    Dossier Codex (défaut : $CODEX_HOME ou ~/.codex)
  --share-anonymous-stats  Envoie un signal anonyme (tranches, aucune donnée de session)
  --show-anonymous-stats   Affiche ce signal sans l'envoyer
  --forget                 Supprime les données locales de Routiva (~/.routiva) et quitte
  -h, --help | -v, --version
`;

export function parseSince(value, now = Date.now()) {
  if (!value || value === 'all') return 0;
  const m = /^(\d+)([hdw])$/.exec(value);
  if (!m) throw new Error(`--since invalide : « ${value} » (exemples : 7d, 30d, 12w, all)`);
  return now - Number(m[1]) * { h: 3600e3, d: 86400e3, w: 7 * 86400e3 }[m[2]];
}

export async function collectCalls({ sources, dirsBySource, sinceMs }) {
  const calls = [];
  const seen = new Set();
  let files = 0;
  for (const a of ADAPTERS) {
    if (!sources.includes(a.id)) continue;
    for (const f of a.discover(dirsBySource[a.id], sinceMs)) {
      files += 1;
      for (const c of await a.parseFile(f)) {
        // Une même réponse peut apparaître dans plusieurs fichiers (session reprise, sous-agent) :
        // on ne la compte qu'une fois.
        if (c.dedupKey) {
          if (seen.has(c.dedupKey)) continue;
          seen.add(c.dedupKey);
        }
        calls.push(c);
      }
    }
  }
  // Un fichier récent peut contenir d'anciens appels : on filtre aussi appel par appel.
  const inRange = sinceMs ? calls.filter((c) => !c.timestamp || Date.parse(c.timestamp) >= sinceMs) : calls;
  return { calls: inRange, files };
}

export async function run(argv, { env = process.env, stdout = process.stdout, stderr = process.stderr, fetchImpl, home = homedir(), now = new Date().toISOString() } = {}) {
  const { values } = parseArgs({
    args: argv,
    options: {
      since: { type: 'string', default: '30d' },
      source: { type: 'string', default: 'all' },
      billing: { type: 'string' },
      config: { type: 'string' },
      'compare-at': { type: 'string' },
      out: { type: 'string' },
      json: { type: 'boolean', default: false },
      prices: { type: 'string' },
      'second-opinion-params': { type: 'string' },
      'claude-dir': { type: 'string' },
      'codex-dir': { type: 'string' },
      'share-anonymous-stats': { type: 'boolean', default: env.ROUTIVA_TELEMETRY === '1' },
      'show-anonymous-stats': { type: 'boolean', default: false },
      forget: { type: 'boolean', default: false },
      help: { type: 'boolean', short: 'h', default: false },
      version: { type: 'boolean', short: 'v', default: false },
    },
  });
  if (values.help) return stdout.write(HELP), 0;
  if (values.version) return stdout.write(VERSION + '\n'), 0;
  if (values.forget) {
    rmSync(join(home, '.routiva'), { recursive: true, force: true });
    stdout.write(`Données locales de Routiva supprimées (${join(home, '.routiva')}).\n`);
    return 0;
  }

  const ids = ADAPTERS.map((a) => a.id);
  const sources = values.source === 'all' ? ids : [values.source];
  if (!sources.every((s) => ids.includes(s))) throw new Error(`--source invalide : « ${values.source} » (${ids.join(', ')} ou all)`);
  const billing = parseBilling(values.billing, ids);
  const dirsBySource = Object.fromEntries(ADAPTERS.map((a) => [a.id, a.defaultDirs(env)]));
  if (values['claude-dir']) dirsBySource['claude-code'] = [values['claude-dir']];
  if (values['codex-dir']) dirsBySource.codex = [values['codex-dir']];

  const prices = loadPrices(values.prices);
  const sinceMs = values['compare-at'] && values.since === '30d' ? 0 : parseSince(values.since);
  const { calls, files } = await collectCalls({ sources, dirsBySource, sinceMs });
  const res = analyze(calls, prices);
  const diagnostics = diagnose(res);
  const plans = comparePlans(res, prices);
  const secondOpinion = assessSecondOpinion(res, loadSecondOpinionParams(values['second-opinion-params']));
  const waitlist = waitlistUrl(env);
  const configs = buildConfigs(res);

  // Suivi : si une configuration a été générée lors d'un audit précédent, on vérifie si elle
  // a été appliquée et on mesure l'avant/après automatiquement (à partir de J+7).
  const prev = lastConfig(loadState(home));
  let followUp = null;
  if (prev) {
    const applied = detectApplied(prev.recommendations, { home, claudeDirs: dirsBySource['claude-code'], codexDirs: dirsBySource.codex });
    // Seconde opinion adoptée : un outil de revue multi-modèles apparaît après la recommandation.
    if ((prev.recommendations || []).includes('second-opinion') && calls.some((c) => c.timestamp >= prev.at && c.tools.some((t) => REVIEW_TOOL_PATTERN.test(String(t))))) applied.push('second-opinion');
    followUp = { at: prev.at, days: daysBetween(prev.at, now), applied, recommendations: prev.recommendations };
  }
  const compareDate = values['compare-at'] || (followUp && followUp.days >= 7 ? followUp.at.slice(0, 10) : null);
  const comparison = compareDate ? compareAt(calls, prices, compareDate) : null;

  if (values.json) {
    const { calls: _omit, ...summary } = res;
    stdout.write(JSON.stringify({ version: VERSION, filesScanned: files, billing, pricesChecked: prices.checked, natures: { value: Object.fromEntries(Object.entries(billing).map(([k, v]) => [k, v === 'abonnement' ? 'abonnement' : 'estime'])), simulated: 'simule', comparison: 'constate', counts: 'observe', plansApiMonthly: 'estime' }, ...summary, diagnostics, plans, secondOpinion, followUp, comparison, configs }, null, 2) + '\n');
  } else {
    const report = renderReport(res, { version: VERSION, billing, diagnostics, comparison, plans, prices, followUp, secondOpinion, waitlist });
    stdout.write(report + '\n');
    if (values.out) {
      writeFileSync(resolve(values.out), report + '\n');
      stderr.write(`Rapport écrit dans ${resolve(values.out)}\n`);
    }
    if (files === 0) stderr.write(`Aucun journal trouvé. Dossiers cherchés : ${Object.values(dirsBySource).flat().join(', ')}\n`);
  }
  const configWritten = Boolean(values.config && configs.length);
  if (configWritten) {
    writeConfigs(resolve(values.config), configs);
    recordConfig(home, { at: now, recommendations: [...configs.map((c) => c.recommendation), ...(secondOpinion.recommended ? ['second-opinion'] : [])] });
    stderr.write(`Configuration de routage écrite dans ${resolve(values.config)} (lire LISEZMOI.md avant de l'appliquer).\nRelancez routiva-audit dans 7 jours : il mesurera l'effet réel du changement.\n`);
  }

  if (res.callCount > 0 && (values['share-anonymous-stats'] || values['show-anonymous-stats'])) {
    const payload = buildPayload(res, { version: VERSION, env, billing, diagnostics, configWritten, compared: Boolean(comparison), comparison, followUp, secondOpinion, waitlistShown: Boolean(waitlist && secondOpinion.recommended), home });
    if (values['show-anonymous-stats']) stderr.write(`Signal anonyme :\n${JSON.stringify(payload, null, 2)}\n`);
    if (values['share-anonymous-stats']) {
      const r = await sendPayload(payload, { env, fetchImpl });
      stderr.write(r.sent ? 'Merci : signal anonyme envoyé.\n' : `Signal anonyme non envoyé (${r.reason}).\n`);
    }
  } else if (res.callCount > 0 && !values.json) {
    stderr.write('\nUtile ? --share-anonymous-stats nous envoie un signal anonyme (aucune donnée de session). --show-anonymous-stats le montre d’abord.\n');
  }
  return 0;
}
