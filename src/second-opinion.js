// « Seconde opinion » : à partir des seules métadonnées des sessions passées, repérer les tâches
// où faire intervenir une seconde IA aurait PROBABLEMENT valu son coût, et celles où ce serait du
// gaspillage. « Ne pas le faire » est une réponse normale, souvent la bonne.
//
// Méthode (détail dans docs/cahier-des-charges-mvp.md, section 4.5) :
// 1. Chaque demande humaine = une tâche. On la classe dans un profil à partir des outils appelés,
//    de leur ordre et des compteurs de tokens (aucun texte n'est lu).
// 2. Pour chaque tâche, on observe la valeur « évitable » (les reprises qui ont suivi) et on estime
//    le coût d'une revue (≈ un appel médian de la tâche, même contexte).
// 3. Gain espéré = probabilité qu'une revue évite la reprise × valeur évitable. La probabilité
//    vient de src/second-opinion-params.json : hypothèse par défaut, remplacée par les mesures
//    du benchmark quand elles existent (--second-opinion-params).
// 4. Une revue est jugée rentable pour un profil si gain espéré ≥ marge × coût, sur assez de tâches.
import { readFileSync } from 'node:fs';
import { profileText, secondOpinionReason } from './i18n.js';

export const DEFAULT_PARAMS = JSON.parse(readFileSync(new URL('./second-opinion-params.json', import.meta.url), 'utf8'));

export function loadSecondOpinionParams(path) {
  if (!path) return DEFAULT_PARAMS;
  const o = JSON.parse(readFileSync(path, 'utf8'));
  const profiles = { ...DEFAULT_PARAMS.profiles };
  for (const [k, v] of Object.entries(o.profiles || {})) profiles[k] = { ...profiles[k], ...v };
  return { ...DEFAULT_PARAMS, ...o, detection: { ...DEFAULT_PARAMS.detection, ...(o.detection || {}) }, verification: { ...DEFAULT_PARAMS.verification, ...(o.verification || {}) }, profiles };
}

const EXEC = new Set(['bash', 'shell', 'exec_command', 'local_shell_call', 'write_stdin']);
const WRITE = new Set(['edit', 'multiedit', 'write', 'notebookedit', 'apply_patch']);
const lower = (tools) => tools.map((t) => String(t).toLowerCase());
const isExec = (c) => lower(c.tools).some((t) => EXEC.has(t));
const isWrite = (c) => lower(c.tools).some((t) => WRITE.has(t));

// Outils de seconde opinion connus (serveurs MCP) : sert à détecter l'adoption.
export const REVIEW_TOOL_PATTERN = /^mcp__(pal|zen|ensemble|second[-_]?opinion|council)/i;

const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? s[Math.floor(s.length / 2)] : 0;
};

// Regroupe les appels en tâches (une tâche = une demande humaine dans une session), dans l'ordre.
export function buildTasks(calls) {
  const sessions = new Map();
  for (const c of calls) {
    const sk = `${c.source}:${c.sessionId}:${c.taskScope || ''}`;
    if (!sessions.has(sk)) sessions.set(sk, new Map());
    const tasks = sessions.get(sk);
    const tk = c.turn ?? 0;
    if (!tasks.has(tk)) tasks.set(tk, []);
    tasks.get(tk).push(c);
  }
  const out = [];
  for (const tasks of sessions.values()) {
    const ordered = [...tasks.entries()].sort((a, b) => a[0] - b[0]).map(([, list]) => list.sort((a, b) => String(a.timestamp).localeCompare(String(b.timestamp))));
    ordered.forEach((list, i) => out.push(describeTask(list, ordered[i + 1] || null)));
  }
  return out;
}

function describeTask(list, next) {
  let cycles = 0;
  let started = false;
  let execSinceWrite = false;
  let firstRework = -1;
  let firstWrite = -1;
  let planOutput = 0;
  let sameFileCycles = 0; // re-modification d'un fichier déjà modifié, après une exécution
  let checks = 0; // exécutions (tests, build...) après la première modification
  let failedChecks = 0; // ... dont le résultat est un échec (code de sortie ou erreur d'outil)
  const edited = new Set();
  list.forEach((c, i) => {
    if (isWrite(c)) {
      if (started && execSinceWrite) {
        cycles += 1;
        if (firstRework < 0) firstRework = i;
        if ((c.files || []).some((f) => edited.has(f))) sameFileCycles += 1;
      }
      for (const f of c.files || []) edited.add(f);
      if (firstWrite < 0) firstWrite = i;
      started = true;
      execSinceWrite = false;
    } else if (!started && c.tools.length === 0) {
      planOutput = Math.max(planOutput, c.usage.output || 0);
    }
    if (isExec(c) && started) {
      execSinceWrite = true;
      checks += 1;
      if ((c.toolErrors || 0) > 0) failedChecks += 1;
    }
  });
  const sum = (xs) => xs.reduce((n, c) => n + c.value, 0);
  return {
    source: list[0].source,
    sessionId: list[0].sessionId,
    calls: list.length,
    value: sum(list),
    writes: list.filter(isWrite).length,
    execs: list.filter(isExec).length,
    cycles,
    sameFileCycles,
    toolErrors: list.reduce((n, c) => n + (c.toolErrors || 0), 0),
    checks,
    failedChecks,
    reworkValue: firstRework >= 0 ? sum(list.slice(firstRework)) : 0,
    planOutput,
    implementationValue: firstWrite >= 0 ? sum(list.slice(firstWrite)) : 0,
    medianCall: median(list.map((c) => c.value)),
    next: next ? { promptChars: next[0].promptChars || 0, writes: next.filter(isWrite).length, value: sum(next) } : null,
  };
}

// Profil d'une tâche, du plus prometteur au moins prometteur pour une revue.
export function profileOf(task, d = DEFAULT_PARAMS.detection) {
  if (task.writes === 0) return 'lecture';
  // Boucle : 3 cycles ou plus, ou 2 corrections ratées sur les mêmes fichiers (règle du pôle Stratégie).
  if (task.cycles >= d.minCycles || task.sameFileCycles >= (d.minSameFileCycles ?? 2)) return 'boucle-correction';
  if (task.planOutput >= d.planMinOutputTokens && task.writes >= d.planMinWrites) return 'plan-couteux';
  if (task.writes > 0 && task.next && task.next.promptChars > 0 && task.next.promptChars <= d.relaunchMaxPromptChars && task.next.writes > 0) return 'relance-humaine';
  return 'passe-unique';
}

// Valeur qu'une revue aurait pu éviter, observée dans les journaux.
function avoidable(task, profile) {
  if (profile === 'boucle-correction') return task.reworkValue;
  if (profile === 'plan-couteux') return task.implementationValue;
  if (profile === 'relance-humaine') return task.next.value;
  return 0;
}

export function assessSecondOpinion(res, params = DEFAULT_PARAMS, { lang = 'en' } = {}) {
  const tasks = buildTasks(res.calls);
  const total = res.total.value || 0;
  const byProfile = new Map();
  for (const t of tasks) {
    const p = profileOf(t, params.detection);
    const conf = params.profiles[p];
    const agg = byProfile.get(p) || { profile: p, tasks: 0, value: 0, avoidable: 0, reviewCost: 0, expectedGain: 0, toolErrors: 0, sameFileCycles: 0 };
    agg.tasks += 1;
    agg.toolErrors += t.toolErrors;
    agg.sameFileCycles += t.sameFileCycles;
    agg.value += t.value;
    const av = avoidable(t, p);
    agg.avoidable += av;
    agg.reviewCost += (conf.reviewCalls || 1) * t.medianCall;
    agg.expectedGain += (conf.pAvoid || 0) * av;
    byProfile.set(p, agg);
  }
  const profiles = [...byProfile.values()].map((a) => {
    const conf = params.profiles[a.profile];
    const worth = Boolean(conf.review) && a.tasks >= params.minTasks && total > 0 && a.avoidable / total >= params.minShare && a.expectedGain >= params.margin * a.reviewCost;
    const txt = profileText(lang, a.profile, conf);
    let reasonCode;
    if (!conf.review) reasonCode = 'not-reviewable';
    else if (a.tasks < params.minTasks) reasonCode = 'few-tasks';
    else if (a.avoidable / total < params.minShare) reasonCode = 'low-share';
    else if (!worth) reasonCode = 'not-worth';
    else reasonCode = 'worth';
    const reason = reasonCode === 'not-reviewable' || reasonCode === 'worth' ? txt.why : secondOpinionReason(lang, reasonCode, a);
    return { ...a, label: txt.label, review: txt.review, pAvoid: conf.pAvoid, worth, reasonCode, reason, share: total ? a.value / total : 0 };
  }).sort((a, b) => Number(b.worth) - Number(a.worth) || b.value - a.value);

  const worthProfiles = profiles.filter((p) => p.worth);
  const verification = assessVerification(tasks, params);
  const wasteShare = profiles.filter((p) => !p.review).reduce((n, p) => n + p.share, 0);
  const loops = byProfile.get('boucle-correction');
  return {
    recommended: worthProfiles.length > 0,
    worthProfiles: worthProfiles.map((p) => p.profile),
    reason: secondOpinionReason(lang, worthProfiles.length ? 'some-worth' : 'none-worth'),
    profiles,
    tasks: tasks.length,
    toolErrors: tasks.reduce((n, t) => n + t.toolErrors, 0),
    sameFileCycles: tasks.reduce((n, t) => n + t.sameFileCycles, 0),
    wasteShare,
    margin: params.margin,
    paramsSource: params.source,
    paramsVersion: params.version,
    verification,
    alreadyUsing: res.calls.some((c) => c.tools.some((t) => REVIEW_TOOL_PATTERN.test(String(t)))),
    // Indicateur suivi dans le temps (constaté avant/après) : boucles de correction par session.
    loopsPerSession: res.sessionCount ? (loops ? loops.tasks : 0) / res.sessionCount : 0,
  };
}

// Règle issue du benchmark (hypothèse non prouvée sur vos sessions) : « une IA + une vérification
// exécutée (tests, build) ; une seconde IA seulement quand cette vérification échoue ».
// À partir des seules métadonnées : part des tâches de modification qui se terminent sans aucune
// vérification exécutée, et coût d'une revue réservée aux tâches dont la vérification a échoué,
// comparé à une revue systématique.
export function assessVerification(tasks, params = DEFAULT_PARAMS) {
  const v = { minEditTasks: 3, maxUnverifiedShare: 0.5, ...(params.verification || {}) };
  const edit = tasks.filter((t) => t.writes > 0);
  const verified = edit.filter((t) => t.checks > 0);
  const failed = edit.filter((t) => t.failedChecks > 0);
  const reviewCalls = (t) => (params.profiles[profileOf(t, params.detection)] || {}).reviewCalls || 1;
  const alwaysCost = edit.reduce((n, t) => n + reviewCalls(t) * t.medianCall, 0);
  const conditionalCost = failed.reduce((n, t) => n + reviewCalls(t) * t.medianCall, 0);
  const unverifiedShare = edit.length ? 1 - verified.length / edit.length : 0;
  let rule;
  if (edit.length < v.minEditTasks) rule = 'too-few';
  else if (unverifiedShare >= v.maxUnverifiedShare) rule = 'add-verification';
  else rule = 'conditional-review';
  return {
    rule,
    editTasks: edit.length,
    verifiedTasks: verified.length,
    failedTasks: failed.length,
    unverifiedShare,
    alwaysReviewCost: alwaysCost,
    conditionalReviewCost: conditionalCost,
    source: v.source || params.source,
  };
}

// Compatibilité : boucles de correction seules.
export function findFixLoops(calls, d = DEFAULT_PARAMS.detection) {
  return buildTasks(calls).filter((t) => profileOf(t, d) === 'boucle-correction');
}

// Lien de liste d'attente « Council » : désactivé tant que ROUTIVA_COUNCIL_WAITLIST_URL (https)
// n'est pas défini. Affiché seulement si une seconde opinion est jugée utile pour cet utilisateur.
export function waitlistUrl(env = process.env) {
  const url = (env.ROUTIVA_COUNCIL_WAITLIST_URL || '').trim();
  return /^https:\/\//.test(url) ? url : null;
}
