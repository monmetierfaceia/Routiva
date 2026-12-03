// Statistiques pour comparaisons appariées (mêmes tâches, mêmes réponses initiales).
import { rng } from './modes.js';

export function wilson(k, n, z = 1.96) {
  if (!n) return [0, 0];
  const p = k / n;
  const d = 1 + (z * z) / n;
  const c = p + (z * z) / (2 * n);
  const m = z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n));
  return [(c - m) / d, (c + m) / d];
}

function logBinom(n, k) {
  let s = 0;
  for (let i = 1; i <= k; i++) s += Math.log(n - k + i) - Math.log(i);
  return s;
}

// McNemar exact bilatéral : b = A juste/B faux, c = A faux/B juste.
export function mcnemar(b, c) {
  const n = b + c;
  if (!n) return 1;
  const k = Math.min(b, c);
  let p = 0;
  for (let i = 0; i <= k; i++) p += Math.exp(logBinom(n, i) - n * Math.LN2);
  return Math.min(1, 2 * p);
}

// IC 95 % de la différence de précision B − A par bootstrap groupé PAR TÂCHE
// (les répétitions d'une même tâche ne sont pas indépendantes).
// a, b : Map(taskId → tableau de 0/1, une valeur par répétition).
export function bootstrapDiff(a, b, { iters = 5000, seed = 1 } = {}) {
  const ids = [...a.keys()].filter((id) => b.has(id));
  const mean = (xs) => xs.reduce((s, x) => s + x, 0) / xs.length;
  const per = ids.map((id) => mean(b.get(id)) - mean(a.get(id)));
  const point = mean(per);
  const rand = rng(seed);
  const diffs = [];
  for (let i = 0; i < iters; i++) {
    let s = 0;
    for (let j = 0; j < per.length; j++) s += per[Math.floor(rand() * per.length)];
    diffs.push(s / per.length);
  }
  diffs.sort((x, y) => x - y);
  return { diff: point, lo: diffs[Math.floor(0.025 * iters)], hi: diffs[Math.floor(0.975 * iters)], nTasks: ids.length };
}
