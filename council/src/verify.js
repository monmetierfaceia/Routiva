// Vérifications effectuées par le SYSTÈME (pas par un modèle) et transmises aux critiques et à l'arbitre.
// Elles n'utilisent jamais la vérité terrain ni les tests cachés.
import { extractCode, extractFinal, extractVerification, toNumber } from './answer.js';
import { runPython, runTests } from './sandbox.js';

export async function evidenceFor(task, text) {
  if (task.type === 'code') {
    const code = extractCode(text);
    if (!code) return 'aucun bloc de code trouvé.';
    if (!task.visibleTests?.length) return null;
    const r = await runTests(code, task.entry, task.visibleTests);
    const fails = r.failures
      .slice(0, 3)
      .map((f) => (f.call ? `${f.call} → ${f.error || f.got} (attendu ${JSON.stringify(f.expected)})` : f.error))
      .join(' ; ');
    return `tests d'exemple : ${r.passed}/${r.total} réussis${fails ? ` — échecs : ${fails}` : ''}`;
  }
  if (task.type === 'math' || task.type === 'data') {
    const script = extractVerification(text);
    if (!script) return 'aucun script de vérification fourni.';
    const r = await runPython(script, { timeoutMs: 5000 });
    if (!r.ok) return `script de vérification en échec (${r.timedOut ? 'délai dépassé' : r.stderr.trim().split('\n').pop()}).`;
    const out = r.stdout.trim().split('\n').pop() || '';
    const claimed = toNumber(extractFinal(text));
    const printed = toNumber(out);
    const agree = claimed != null && printed != null && Math.abs(claimed - printed) <= 1e-9 * Math.max(1, Math.abs(claimed));
    return `le script affiche « ${out.slice(0, 80)} » — ${agree ? 'cohérent avec' : 'DIFFÉRENT de'} la réponse annoncée.`;
  }
  return null; // Questions factuelles : pas de source consultée en v0 (limite assumée).
}
