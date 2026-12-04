// Notation AUTOMATIQUE contre la vérité terrain. Aucun modèle ne note (pas d'auto-évaluation).
import { extractCode, extractFinal, normText, toNumber } from './answer.js';
import { runTests } from './sandbox.js';

export async function grade(task, text) {
  if (task.type === 'code') {
    const code = extractCode(text);
    if (!code) return { correct: false, detail: 'pas de code' };
    const tests = [...(task.visibleTests || []), ...task.hiddenTests];
    const r = await runTests(code, task.entry, tests);
    return { correct: r.passed === r.total, detail: `${r.passed}/${r.total}` };
  }
  const final = extractFinal(text);
  if (final == null) return { correct: false, detail: 'pas de RÉPONSE FINALE' };
  if (task.type === 'math' || task.type === 'data') {
    const got = toNumber(final);
    const exp = toNumber(task.answer);
    const ok = got != null && Math.abs(got - exp) <= 1e-9 * Math.max(1, Math.abs(exp));
    return { correct: ok, detail: final };
  }
  // fact : correspondance exacte après normalisation, sur la réponse ou un alias.
  const accepted = [task.answer, ...(task.aliases || [])].map(normText);
  const n = normText(final);
  const ok = accepted.includes(n) || accepted.some((a) => a.length >= 4 && n.includes(a) && n.length <= a.length + 25);
  return { correct: ok, detail: final };
}
