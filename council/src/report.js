// Agrégation des résultats et rapport Markdown. Les comparaisons principales sont pré-enregistrées
// dans docs/council/protocole-benchmark.md ; les autres sont présentées comme exploratoires.
import { bootstrapDiff, mcnemar, wilson } from './stats.js';

const pct = (x) => `${(100 * x).toFixed(1)} %`;
const pp = (x) => `${x >= 0 ? '+' : ''}${(100 * x).toFixed(1)} pts`;

export function byArm(rows) {
  const arms = new Map();
  for (const r of rows.filter((r) => !r.error)) {
    if (!arms.has(r.arm)) arms.set(r.arm, []);
    arms.get(r.arm).push(r);
  }
  return arms;
}

function perTask(rows) {
  const m = new Map();
  for (const r of rows) {
    if (!m.has(r.task)) m.set(r.task, []);
    m.get(r.task).push(r.correct ? 1 : 0);
  }
  return m;
}

export function compare(rows, armA, armB) {
  const arms = byArm(rows);
  const A = arms.get(armA);
  const B = arms.get(armB);
  if (!A || !B) return null;
  const key = (r) => `${r.task}#${r.rep}`;
  const mapA = new Map(A.map((r) => [key(r), r.correct]));
  let b = 0; // A juste, B faux (B « casse » une bonne réponse)
  let c = 0; // A faux, B juste (B « sauve »)
  for (const r of B) {
    if (!mapA.has(key(r))) continue;
    if (mapA.get(key(r)) && !r.correct) b++;
    if (!mapA.get(key(r)) && r.correct) c++;
  }
  return { armA, armB, ...bootstrapDiff(perTask(A), perTask(B)), aRightBWrong: b, aWrongBRight: c, mcnemarP: mcnemar(b, c) };
}

export function summary(rows) {
  const arms = byArm(rows);
  return [...arms].map(([arm, rs]) => {
    const k = rs.filter((r) => r.correct).length;
    const [lo, hi] = wilson(k, rs.length);
    const mean = (f) => rs.reduce((s, r) => s + (r[f] || 0), 0) / rs.length;
    return { arm, n: rs.length, acc: k / rs.length, lo, hi, calls: mean('calls'), input: mean('input'), output: mean('output'), latencyMs: mean('latencyMs'), wallMs: mean('wallMs') };
  });
}

export function renderReport(rows, cfg, { simulated = false } = {}) {
  const title = simulated ? 'Benchmark Routiva Council — SIMULÉ (ne mesure aucun vrai modèle)' : 'Benchmark Routiva Council';
  const ok = rows.filter((r) => !r.error);
  const errors = rows.filter((r) => r.error);
  const tasks = new Set(ok.map((r) => r.task));
  const types = [...new Set(ok.map((r) => r.type))];
  const ref = `seul:${cfg.participants[0]}`;
  const L = [];
  L.push(`# ${title}`, '');
  L.push(`Données : **${simulated ? 'simulées (modèles factices, test de la chaîne uniquement)' : 'constatées (appels réels)'}**. ${tasks.size} tâches, ${cfg.reps} répétition(s), ${errors.length} exécution(s) en erreur exclue(s).`);
  L.push(`Participants : ${cfg.participants.join(', ')} — arbitre : ${cfg.arbiter} — modèle de référence pré-déclaré : ${cfg.participants[0]}.`, '');
  const section = (label, subset) => {
    L.push(`## ${label}`, '', '| Mode | n | Précision | IC 95 % | Appels/requête | Tokens entrée | Tokens sortie | Durée réelle (s) |', '|---|---|---|---|---|---|---|---|');
    for (const s of summary(subset).sort((a, b) => b.acc - a.acc)) {
      L.push(`| ${s.arm} | ${s.n} | ${pct(s.acc)} | ${pct(s.lo)} – ${pct(s.hi)} | ${s.calls.toFixed(1)} | ${Math.round(s.input)} | ${Math.round(s.output)} | ${(s.wallMs / 1000).toFixed(1)} |`);
    }
    L.push('');
  };
  section('Tous types de tâches', ok);
  for (const t of types) section(`Type : ${t}`, ok.filter((r) => r.type === t));

  L.push('## Comparaisons pré-enregistrées (différence B − A, appariée, IC bootstrap groupé par tâche)', '');
  L.push('| Hypothèse | A | B | Écart | IC 95 % | A juste→B faux | A faux→B juste | McNemar p |', '|---|---|---|---|---|---|---|---|');
  const hyps = [
    ['H1 council > modèle de référence', ref, 'council'],
    ['H2 council > vote des mêmes réponses', 'vote-modeles', 'council'],
    ['H3 cross-review > auteur seul', ref, 'cross-review'],
    ['H4 adaptatif ≥ vote (coût moindre que council)', 'vote-modeles', 'council-adaptatif'],
    ['H5 IA seule + vérification > IA seule', ref, `seul+verif:${cfg.participants[0]}`],
    ['H6 council > IA seule + vérification', `seul+verif:${cfg.participants[0]}`, 'council'],
    ['H7 escalade > IA seule', ref, 'escalade'],
    ['H8 escalade non inférieure à la relecture systématique (marge −5 pts)', 'cross-review', 'escalade'],
  ];
  const sc = [...byArm(ok).keys()].find((a) => a.startsWith('auto-coherence'));
  if (sc) hyps.push(['E1 council > auto-cohérence (calcul comparable)', sc, 'council']);
  for (const [h, a, b] of hyps) {
    const c = compare(ok, a, b);
    if (!c) continue;
    L.push(`| ${h} | ${a} | ${b} | ${pp(c.diff)} | ${pp(c.lo)} ; ${pp(c.hi)} | ${c.aRightBWrong} | ${c.aWrongBRight} | ${c.mcnemarP.toFixed(3)} |`);
  }
  L.push('');
  const ad = ok.filter((r) => r.arm === 'council-adaptatif');
  const esc = ok.filter((r) => r.arm === 'escalade');
  const crs = ok.filter((r) => r.arm === 'cross-review');
  if (esc.length && crs.length) {
    const tok = (rs) => rs.reduce((t, r) => t + r.input + r.output, 0) / rs.length;
    L.push(`Escalade : 2e IA appelée dans ${pct(esc.filter((r) => r.escalated).length / esc.length)} des cas ; coût en tokens = ${pct(tok(esc) / tok(crs))} de la relecture systématique (H8 exige aussi < 50 %).`, '');
  }
  if (ad.length) L.push(`Unanimité des réponses indépendantes (débat évité en mode adaptatif) : ${pct(ad.filter((r) => r.unanimous).length / ad.length)}.`, '');
  L.push(...renderSignals(ok, cfg.participants[0]), '');
  L.push('Lecture : une hypothèse n\'est confirmée que si l\'IC 95 % de l\'écart est entièrement au-dessus de 0. Avec moins de ~100 tâches, le test est exploratoire (puissance insuffisante pour un écart < 10 pts).');
  if (errors.length) {
    L.push('', '## Erreurs d\'exécution', '');
    for (const e of errors.slice(0, 20)) L.push(`- ${e.task} (rép. ${e.rep}) : ${e.error}`);
  }
  return L.join('\n');
}

// Les signaux observables AVANT de payer une 2e IA prédisent-ils les cas où elle aide ?
// Signaux : désaccord entre réponses indépendantes ; échec de la vérification système de l'IA seule.
// « Utile » = l'IA seule se trompe et la stratégie a raison ; « nuisible » = l'inverse.
export function signalAnalysis(rows, ref, arms = ['seul+verif:' + ref, 'cross-review', 'council', 'vote-modeles']) {
  const key = (r) => `${r.task}#${r.rep}`;
  const byKey = new Map();
  for (const r of rows) {
    if (!byKey.has(key(r))) byKey.set(key(r), {});
    byKey.get(key(r))[r.arm] = r;
  }
  const signals = {
    'désaccord entre IA': (g) => g['council-adaptatif'] && !g['council-adaptatif'].unanimous,
    'vérification échouée': (g) => g['seul+verif:' + ref] && g['seul+verif:' + ref].retried,
  };
  const res = [];
  for (const [name, f] of Object.entries(signals)) {
    for (const arm of arms) {
      let on = 0, onUseful = 0, off = 0, offUseful = 0, useful = 0, harmOff = 0;
      for (const g of byKey.values()) {
        const base = g['seul:' + ref];
        const a = g[arm];
        if (!base || !a || f(g) == null) continue;
        const u = !base.correct && a.correct;
        const h = base.correct && !a.correct;
        if (u) useful++;
        if (f(g)) { on++; if (u) onUseful++; } else { off++; if (u) offUseful++; if (h) harmOff++; }
      }
      if (on + off) res.push({ signal: name, arm, on, off, pUsefulOn: on ? onUseful / on : null, pUsefulOff: off ? offUseful / off : null, recall: useful ? onUseful / useful : null, harmAvoided: harmOff });
    }
  }
  return res;
}

function renderSignals(rows, ref) {
  const f = (x) => (x == null ? '—' : `${(100 * x).toFixed(0)} %`);
  const L = ['## Signaux prédictifs : quand une stratégie plus chère aide-t-elle ?', '', '| Signal | Stratégie | Cas avec signal | P(utile ∣ signal) | P(utile ∣ pas de signal) | Part des cas utiles détectés | Dégâts évités sans signal |', '|---|---|---|---|---|---|---|'];
  for (const s of signalAnalysis(rows, ref)) L.push(`| ${s.signal} | ${s.arm} | ${s.on}/${s.on + s.off} | ${f(s.pUsefulOn)} | ${f(s.pUsefulOff)} | ${f(s.recall)} | ${s.harmAvoided} |`);
  L.push('', 'Un bon signal a P(utile ∣ signal) élevé, P(utile ∣ pas de signal) proche de 0, et détecte la plupart des cas utiles. C\'est l\'analogue, sur tâches à vérité terrain, de l\'hypothèse « les signaux de session prédisent où une 2e IA aide ».');
  return L;
}
