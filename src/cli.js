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
import { buildPayload, sendPayload, issueUrl } from './telemetry.js';
import { comparePlans } from './plans.js';
import { assessSecondOpinion, loadSecondOpinionParams, waitlistUrl, REVIEW_TOOL_PATTERN } from './second-opinion.js';
import { detectLang } from './i18n.js';
import { loadState, recordConfig, lastConfig, detectApplied, daysBetween } from './state.js';

export const VERSION = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;

const HELP = {
  en: `routiva-audit v${VERSION}
100% local diagnosis of your Claude Code and Codex sessions: where your AI budget goes,
why, what to change, and the real effect of the change. Metadata only.

Usage: npx github:monmetierfaceia/Routiva [options]

  --since <duration>       Period: 7d, 30d, 12w, all (default: 30d)
  --source <id>            claude-code, codex or all (default: all)
  --billing <mode>         How you pay: api, subscription or unknown (default: unknown)
                           Per tool: --billing claude-code=subscription,codex=api
  --config <folder>        Writes ready-to-paste routing configuration
  --compare-at <date>      Before/after measurement around a change made on that date (YYYY-MM-DD)
  --out <file.md>          Also writes the report to a file
  --json                   JSON output (every figure with its nature)
  --lang <en|fr>           Report language (default: detected from your system, otherwise English)
  --prices <file.json>     Replaces the price list (format of src/prices.json)
  --second-opinion-params <file.json>  Measured second-opinion parameters (format of src/second-opinion-params.json)
  --claude-dir <folder>    Claude Code folder (default: $CLAUDE_CONFIG_DIR, ~/.claude, ~/.config/claude)
  --codex-dir <folder>     Codex folder (default: $CODEX_HOME or ~/.codex)
  --share-anonymous-stats  Sends an anonymous signal (ranges only, no session data)
  --show-anonymous-stats   Shows that signal without sending it
  --forget                 Deletes Routiva's local data (~/.routiva) and exits
  -h, --help | -v, --version
`,
  fr: `routiva-audit v${VERSION}
Diagnostic 100 % local de vos sessions Claude Code et Codex : où part votre budget IA,
pourquoi, quoi changer, et l'effet réel du changement. Métadonnées seulement.

Usage : npx github:monmetierfaceia/Routiva [options]

  --since <durée>          Période : 7d, 30d, 12w, all (défaut : 30d)
  --source <id>            claude-code, codex ou all (défaut : all)
  --billing <mode>         Comment vous payez : api, abonnement ou inconnu (défaut : inconnu)
                           Par outil : --billing claude-code=abonnement,codex=api
  --config <dossier>       Écrit la configuration de routage prête à coller
  --compare-at <date>      Mesure avant/après un changement fait à cette date (AAAA-MM-JJ)
  --out <fichier.md>       Écrit aussi le rapport dans un fichier
  --json                   Sortie JSON (chaque chiffre avec sa nature)
  --lang <en|fr>           Langue du rapport (défaut : celle du système, sinon anglais)
  --prices <fichier.json>  Remplace la grille tarifaire (format de src/prices.json)
  --second-opinion-params <fichier.json>  Paramètres mesurés de la seconde opinion (format de src/second-opinion-params.json)
  --claude-dir <dossier>   Dossier Claude Code (défaut : $CLAUDE_CONFIG_DIR, ~/.claude, ~/.config/claude)
  --codex-dir <dossier>    Dossier Codex (défaut : $CODEX_HOME ou ~/.codex)
  --share-anonymous-stats  Envoie un signal anonyme (tranches, aucune donnée de session)
  --show-anonymous-stats   Affiche ce signal sans l'envoyer
  --forget                 Supprime les données locales de Routiva (~/.routiva) et quitte
  -h, --help | -v, --version
`,
};

const MSG = {
  en: {
    forgot: (d) => `Routiva local data deleted (${d}).\n`,
    badSource: (v, ids) => `invalid --source: "${v}" (${ids} or all)`,
    written: (f) => `Report written to ${f}\n`,
    noLogsAtAll: (where) => `No Claude Code or Codex logs found on this computer.\n\nRoutiva reads the logs these tools already write on your machine. It looked in:\n${where}\n\n- You use them under another account, in WSL, a container or a custom folder? Point to it: --claude-dir <folder> or --codex-dir <folder>.\n- Not used them yet? Do a few sessions with Claude Code or Codex, then run this command again.\n`,
    codexLegacy: (n) => `Found ${n} Codex log file(s) in an older format that does not record token usage, so there is nothing to measure in them.\nUpdate Codex CLI (npm i -g @openai/codex@latest), then run this command again after a few sessions.\n`,
    nothingInPeriod: (n, since) => `Found ${n} log file(s), but none from the period analyzed (--since ${since}).\nTry: --since all\n`,
    noCallsInFiles: (n) => `Read ${n} log file(s) but recognized no model call in them.\nThe log format may have changed. Please tell us at https://github.com/monmetierfaceia/Routiva/issues (no need to attach your logs: say which tool and version you use).\n`,
    config: (d, readme) => `Routing configuration written to ${d} (read ${readme} before applying it).\nRun routiva-audit again in 7 days: it will measure the real effect of the change.\n`,
    signal: 'Anonymous signal:',
    sent: 'Thanks: anonymous signal sent.\n',
    notSent: (r) => `Anonymous signal not sent (${r}).\n`,
    viaGithub: (u) => `Nothing was sent automatically. To share this signal, open the link below: it prepares a GitHub issue that you review and submit yourself.\nThe issue is public and linked to your GitHub account; its content is only the signal above.\n${u}\n`,
    hint: '\nFound this useful? Help us count real uses with --share-anonymous-stats: it shows a small anonymous signal (ranges only) and a link you can choose to submit. Nothing is sent automatically.\n',
  },
  fr: {
    forgot: (d) => `Données locales de Routiva supprimées (${d}).\n`,
    badSource: (v, ids) => `--source invalide : « ${v} » (${ids} ou all)`,
    written: (f) => `Rapport écrit dans ${f}\n`,
    noLogsAtAll: (where) => `Aucun journal Claude Code ou Codex trouvé sur cet ordinateur.\n\nRoutiva lit les journaux que ces outils écrivent déjà sur votre machine. Dossiers cherchés :\n${where}\n\n- Vous les utilisez sous un autre compte, dans WSL, un conteneur ou un dossier personnalisé ? Indiquez-le : --claude-dir <dossier> ou --codex-dir <dossier>.\n- Pas encore utilisés ? Faites quelques sessions avec Claude Code ou Codex, puis relancez cette commande.\n`,
    codexLegacy: (n) => `${n} journal(aux) Codex trouvé(s), dans un ancien format qui n'enregistre pas la consommation de tokens : il n'y a rien à mesurer.\nMettez Codex CLI à jour (npm i -g @openai/codex@latest), puis relancez cette commande après quelques sessions.\n`,
    nothingInPeriod: (n, since) => `${n} fichier(s) de journal trouvé(s), mais aucun sur la période analysée (--since ${since}).\nEssayez : --since all\n`,
    noCallsInFiles: (n) => `${n} fichier(s) de journal lu(s), sans aucun appel de modèle reconnu.\nLe format des journaux a peut-être changé. Signalez-le sur https://github.com/monmetierfaceia/Routiva/issues (inutile de joindre vos journaux : indiquez l'outil et sa version).\n`,
    config: (d, readme) => `Configuration de routage écrite dans ${d} (lire ${readme} avant de l'appliquer).\nRelancez routiva-audit dans 7 jours : il mesurera l'effet réel du changement.\n`,
    signal: 'Signal anonyme :',
    sent: 'Merci : signal anonyme envoyé.\n',
    notSent: (r) => `Signal anonyme non envoyé (${r}).\n`,
    viaGithub: (u) => `Rien n'a été envoyé automatiquement. Pour partager ce signal, ouvrez le lien ci-dessous : il prépare un ticket GitHub que vous relisez et envoyez vous-même.\nLe ticket est public et lié à votre compte GitHub ; il ne contient que le signal ci-dessus.\n${u}\n`,
    hint: '\nUtile ? Aidez-nous à compter les vraies utilisations avec --share-anonymous-stats : il affiche un petit signal anonyme (des tranches seulement) et un lien que vous choisissez d’envoyer ou non. Rien n’est envoyé automatiquement.\n',
  },
};

export function parseSince(value, now = Date.now()) {
  if (!value || value === 'all') return 0;
  const m = /^(\d+)([hdw])$/.exec(value);
  if (!m) throw new Error(`invalid --since: "${value}" (examples: 7d, 30d, 12w, all)`);
  return now - Number(m[1]) * { h: 3600e3, d: 86400e3, w: 7 * 86400e3 }[m[2]];
}

export async function collectCalls({ sources, dirsBySource, sinceMs }) {
  const calls = [];
  const seen = new Set();
  let files = 0;
  // Fichiers lus sans aucun compteur de tokens (format trop ancien ou inconnu), par outil.
  const unusable = {};
  for (const a of ADAPTERS) {
    if (!sources.includes(a.id)) continue;
    for (const f of a.discover(dirsBySource[a.id], sinceMs)) {
      files += 1;
      const parsed = await a.parseFile(f);
      if (parsed.format && !parsed.format.usageSource && parsed.format.lines > 0) {
        const u = (unusable[a.id] ||= { files: 0, legacy: 0 });
        u.files += 1;
        if (parsed.format.legacy) u.legacy += 1;
      }
      for (const c of parsed) {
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
  return { calls: inRange, files, unusable };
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
      lang: { type: 'string' },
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
  const lang = detectLang(env, values.lang);
  const M = MSG[lang];
  if (values.help) return stdout.write(HELP[lang]), 0;
  if (values.version) return stdout.write(VERSION + '\n'), 0;
  if (values.forget) {
    rmSync(join(home, '.routiva'), { recursive: true, force: true });
    stdout.write(M.forgot(join(home, '.routiva')));
    return 0;
  }

  const ids = ADAPTERS.map((a) => a.id);
  const sources = values.source === 'all' ? ids : [values.source];
  if (!sources.every((s) => ids.includes(s))) throw new Error(M.badSource(values.source, ids.join(', ')));
  const billing = parseBilling(values.billing, ids);
  const dirsBySource = Object.fromEntries(ADAPTERS.map((a) => [a.id, a.defaultDirs(env)]));
  if (values['claude-dir']) dirsBySource['claude-code'] = [values['claude-dir']];
  if (values['codex-dir']) dirsBySource.codex = [values['codex-dir']];

  const prices = loadPrices(values.prices);
  const sinceMs = values['compare-at'] && values.since === '30d' ? 0 : parseSince(values.since);
  const { calls, files, unusable } = await collectCalls({ sources, dirsBySource, sinceMs });
  const res = analyze(calls, prices);
  const diagnostics = diagnose(res, { lang });
  const plans = comparePlans(res, prices, { lang });
  const secondOpinion = assessSecondOpinion(res, loadSecondOpinionParams(values['second-opinion-params']), { lang });
  const waitlist = waitlistUrl(env);
  const configs = buildConfigs(res, { lang });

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
    stdout.write(JSON.stringify({ version: VERSION, lang, filesScanned: files, filesWithoutUsage: unusable, billing, pricesChecked: prices.checked, natures: { value: Object.fromEntries(Object.entries(billing).map(([k, v]) => [k, v === 'abonnement' ? 'abonnement' : 'estime'])), simulated: 'simule', comparison: 'constate', counts: 'observe', plansApiMonthly: 'estime' }, ...summary, diagnostics, plans, secondOpinion, followUp, comparison, configs }, null, 2) + '\n');
  } else if (res.callCount === 0) {
    // Rien à analyser : expliquer pourquoi, et quoi faire, au lieu d'un rapport vide.
    const everFiles = files || ADAPTERS.filter((a) => sources.includes(a.id)).reduce((n, a) => n + a.discover(dirsBySource[a.id], 0).length, 0);
    const where = ADAPTERS.filter((a) => sources.includes(a.id)).map((a) => `- ${a.label}: ${dirsBySource[a.id].join(', ')}`).join('\n');
    const legacy = unusable.codex && unusable.codex.legacy;
    const msg = legacy ? M.codexLegacy(legacy) : files > 0 ? M.noCallsInFiles(files) : everFiles > 0 ? M.nothingInPeriod(everFiles, values.since) : M.noLogsAtAll(where);
    stdout.write(`# Routiva Audit v${VERSION}\n\n${msg}`);
    return 0;
  } else {
    const report = renderReport(res, { version: VERSION, billing, diagnostics, comparison, plans, prices, followUp, secondOpinion, waitlist, lang, unusable });
    stdout.write(report + '\n');
    if (values.out) {
      writeFileSync(resolve(values.out), report + '\n');
      stderr.write(M.written(resolve(values.out)));
    }
  }
  const configWritten = Boolean(values.config && configs.length);
  if (configWritten) {
    writeConfigs(resolve(values.config), configs, { lang });
    recordConfig(home, { at: now, recommendations: [...configs.map((c) => c.recommendation), ...(secondOpinion.recommended ? ['second-opinion'] : [])] });
    stderr.write(M.config(resolve(values.config), lang === 'fr' ? 'LISEZMOI.md' : 'README.md'));
  }

  if (res.callCount > 0 && (values['share-anonymous-stats'] || values['show-anonymous-stats'])) {
    const payload = buildPayload(res, { version: VERSION, env, billing, diagnostics, configWritten, compared: Boolean(comparison), comparison, followUp, secondOpinion, waitlistShown: Boolean(waitlist && secondOpinion.recommended), home });
    if (values['show-anonymous-stats']) stderr.write(`${M.signal}\n${JSON.stringify(payload, null, 2)}\n`);
    if (values['share-anonymous-stats']) {
      const r = await sendPayload(payload, { env, fetchImpl });
      if (r.sent) stderr.write(M.sent);
      else if (!env.ROUTIVA_TELEMETRY_URL) {
        if (!values['show-anonymous-stats']) stderr.write(`${M.signal}\n${JSON.stringify(payload, null, 2)}\n`);
        stderr.write(M.viaGithub(issueUrl(payload)));
      }
      else stderr.write(M.notSent(r.reason));
    }
  } else if (res.callCount > 0 && !values.json) {
    stderr.write(M.hint);
  }
  return 0;
}
