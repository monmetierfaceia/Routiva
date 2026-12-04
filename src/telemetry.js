// Télémétrie anonyme, désactivée par défaut (opt-in explicite).
// Envoie UNIQUEMENT des valeurs agrégées en tranches : jamais de nom de projet,
// de chemin, de contenu de prompt, ni de montant exact.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { homedir, platform } from 'node:os';
import { randomUUID } from 'node:crypto';

export function rangeBucket(n, edges) {
  for (let i = 0; i < edges.length; i++) if (n < edges[i]) return i === 0 ? `<${edges[0]}` : `${edges[i - 1]}-${edges[i]}`;
  return `${edges[edges.length - 1]}+`;
}

// Baisse, stable (±10 %) ou hausse.
export function trend(before, after) {
  if (!before && !after) return 'stable';
  if (!before) return 'hausse';
  const r = (after - before) / before;
  return r < -0.1 ? 'baisse' : r > 0.1 ? 'hausse' : 'stable';
}

export function installId(dir = join(homedir(), '.routiva')) {
  const file = join(dir, 'install-id');
  try {
    return readFileSync(file, 'utf8').trim();
  } catch {
    const id = randomUUID();
    try {
      mkdirSync(dir, { recursive: true });
      writeFileSync(file, id + '\n');
    } catch {
      // pas d'écriture possible : identifiant éphémère
    }
    return id;
  }
}

// Usage interne : jamais compté comme utilisation qualifiée.
export function isInternal(env = process.env) {
  return env.ROUTIVA_INTERNAL === '1' || Boolean(env.CI) || Boolean(env.GITHUB_ACTIONS);
}

export function buildPayload(res, { version, env = process.env, id, home, billing = {}, diagnostics = [], configWritten = false, compared = false, comparison = null, followUp = null, secondOpinion = null, waitlistShown = false } = {}) {
  const savingPct = res.total.value > 0 ? Math.round((res.total.saving / res.total.value) * 100) : 0;
  return {
    schema: 1,
    event: 'audit_completed',
    install_id: id || installId(home ? join(home, '.routiva') : undefined),
    version,
    os: platform(),
    sources: res.bySource.map((s) => s.key),
    billing_modes: [...new Set(res.bySource.map((s) => billing[s.key] || 'inconnu'))],
    calls_bucket: rangeBucket(res.callCount, [20, 100, 500, 2000, 10000]),
    sessions_bucket: rangeBucket(res.sessionCount, [5, 20, 100, 500]),
    api_value_bucket_usd: rangeBucket(res.total.value, [1, 10, 50, 200, 1000]),
    saving_pct_bucket: rangeBucket(savingPct, [10, 25, 50, 75]),
    diagnostics: diagnostics.map((d) => d.id),
    config_written: configWritten,
    compare_run: compared,
    // Critère d'arrêt : part des utilisateurs qui appliquent une recommandation (détectée dans
    // leurs fichiers de configuration) et délai depuis la configuration générée.
    reco_applied: Boolean(followUp && followUp.applied.length),
    days_since_config_bucket: followUp ? rangeBucket(followUp.days, [1, 7, 14, 30]) : null,
    second_opinion_recommended: Boolean(secondOpinion && secondOpinion.recommended),
    second_opinion_profiles: secondOpinion ? secondOpinion.worthProfiles : [],
    second_opinion_params_source: secondOpinion ? secondOpinion.paramsSource : null,
    // Validation de l'angle « seconde opinion » sur des sessions réelles : sens de la variation
    // des signaux de résultat avant/après (jamais les valeurs), et si la revue a été adoptée.
    so_applied: Boolean(followUp && followUp.applied.includes('second-opinion')),
    loops_trend: comparison && comparison.enoughData ? trend(comparison.before.loopsPerSession, comparison.after.loopsPerSession) : null,
    errors_trend: comparison && comparison.enoughData ? trend(comparison.before.errorsPerTask, comparison.after.errorsPerTask) : null,
    // Règle « une IA + vérification » : quel conseil a été donné (jamais les valeurs).
    verification_rule: secondOpinion && secondOpinion.verification ? secondOpinion.verification.rule : null,
    review_tool_detected: Boolean(secondOpinion && secondOpinion.alreadyUsing),
    council_waitlist_shown: waitlistShown,
    report_delivered: true,
    meets_min_calls: res.meetsMinCalls,
    internal: isInternal(env),
  };
}

export async function sendPayload(payload, { env = process.env, fetchImpl = globalThis.fetch } = {}) {
  const url = env.ROUTIVA_TELEMETRY_URL;
  if (!url) return { sent: false, reason: "aucun point de collecte configuré (ROUTIVA_TELEMETRY_URL)" };
  const headers = { 'content-type': 'application/json', prefer: 'return=minimal' };
  // Clé publique (« publishable ») du point de collecte, fournie par variable d'environnement.
  if (env.ROUTIVA_TELEMETRY_KEY) {
    headers.apikey = env.ROUTIVA_TELEMETRY_KEY;
    headers.authorization = `Bearer ${env.ROUTIVA_TELEMETRY_KEY}`;
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 4000);
  try {
    const r = await fetchImpl(url, { method: 'POST', headers, body: JSON.stringify(payload), signal: ctrl.signal });
    return { sent: r.ok, reason: r.ok ? 'ok' : `HTTP ${r.status}` };
  } catch (err) {
    return { sent: false, reason: err.name === 'AbortError' ? 'délai dépassé' : err.message };
  } finally {
    clearTimeout(timer);
  }
}

// Sans point de collecte configuré : le signal peut être partagé à la main, via un ticket GitHub
// pré-rempli que l'utilisateur relit puis envoie lui-même. Gratuit, sans serveur, sans clé.
// Le ticket est public et lié au compte GitHub de son auteur : le CLI le dit avant le lien.
// Pas de paramètre template : GitHub pourrait ignorer le corps pré-rempli. Le comptage repère le
// marqueur ; l'étiquette n'est posée que si l'auteur en a le droit.
export const SIGNAL_REPO = 'monmetierfaceia/Routiva';
export const SIGNAL_LABEL = 'usage-signal';
export const SIGNAL_MARKER = '<!-- routiva-usage-signal -->';

export function issueUrl(payload, { repo = SIGNAL_REPO } = {}) {
  const body = [
    SIGNAL_MARKER,
    'Anonymous Routiva Audit signal (ranges and booleans only, no session data). / Signal anonyme Routiva Audit (tranches et booléens seulement, aucune donnée de session).',
    '',
    '```json',
    JSON.stringify(payload, null, 2),
    '```',
  ].join('\n');
  const q = new URLSearchParams({ title: `Usage signal v${payload.version || '?'}`, labels: SIGNAL_LABEL, body });
  return `https://github.com/${repo}/issues/new?${q.toString()}`;
}

// Relit un signal dans le corps d'un ticket. Ne garde que les champs connus, avec leur type :
// un ticket modifié à la main ne peut pas injecter d'autre donnée dans le comptage.
const BOOL_FIELDS = ['config_written', 'compare_run', 'reco_applied', 'second_opinion_recommended', 'so_applied', 'review_tool_detected', 'council_waitlist_shown', 'report_delivered', 'meets_min_calls', 'internal'];
const STR_FIELDS = ['install_id', 'version', 'os', 'calls_bucket', 'sessions_bucket', 'api_value_bucket_usd', 'saving_pct_bucket', 'days_since_config_bucket', 'second_opinion_params_source', 'loops_trend', 'errors_trend', 'verification_rule'];
export function parseSignal(text) {
  if (!text || !text.includes(SIGNAL_MARKER)) return null;
  const m = /```json\s*([\s\S]*?)```/.exec(text);
  if (!m) return null;
  let o;
  try {
    o = JSON.parse(m[1]);
  } catch {
    return null;
  }
  if (!o || o.schema !== 1 || o.event !== 'audit_completed' || typeof o.install_id !== 'string' || !/^[0-9a-f-]{8,64}$/i.test(o.install_id)) return null;
  const out = { schema: 1, event: 'audit_completed' };
  for (const k of BOOL_FIELDS) out[k] = o[k] === true;
  for (const k of STR_FIELDS) out[k] = typeof o[k] === 'string' ? o[k].slice(0, 64) : null;
  out.diagnostics = Array.isArray(o.diagnostics) ? o.diagnostics.filter((x) => typeof x === 'string').slice(0, 10) : [];
  return out;
}
