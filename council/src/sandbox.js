// Exécution isolée de code Python produit par les modèles (tests de code, scripts de vérification).
// Garde-fous : dossier temporaire jetable, environnement vidé, limites CPU/mémoire, délai maximal,
// et coupure réseau via `unshare -rn` quand le système le permet.
// Ce n'est PAS un bac à sable de sécurité complet : lancer le benchmark dans un conteneur jetable.
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

let netIsolation = null;
export function hasNetIsolation() {
  if (netIsolation === null) {
    const r = spawnSync('unshare', ['-rn', 'true'], { stdio: 'ignore' });
    netIsolation = r.status === 0;
  }
  return netIsolation;
}

const PRELUDE = `
import resource, sys
resource.setrlimit(resource.RLIMIT_CPU, (CPU_S, CPU_S))
resource.setrlimit(resource.RLIMIT_AS, (512*1024*1024, 512*1024*1024))
sys.setrecursionlimit(10000)
`;

// Retourne { ok, code, stdout, stderr, timedOut }
export function runPython(source, { timeoutMs = 10000, stdin = '' } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'council-sbx-'));
  const file = join(dir, 'main.py');
  const cpu = Math.max(1, Math.ceil(timeoutMs / 1000));
  writeFileSync(file, PRELUDE.replace(/CPU_S/g, String(cpu)) + '\n' + source);
  const cmd = hasNetIsolation() ? 'unshare' : 'python3';
  const args = hasNetIsolation() ? ['-rn', 'python3', '-I', file] : ['-I', file];
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { cwd: dir, env: { PATH: process.env.PATH, LANG: 'C.UTF-8' } });
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill('SIGKILL');
    }, timeoutMs);
    child.stdout.on('data', (d) => (stdout = (stdout + d).slice(-20000)));
    child.stderr.on('data', (d) => (stderr = (stderr + d).slice(-20000)));
    child.on('close', (code) => {
      clearTimeout(timer);
      rmSync(dir, { recursive: true, force: true });
      resolve({ ok: code === 0 && !timedOut, code, stdout, stderr, timedOut });
    });
    child.stdin.end(stdin);
  });
}

// Lance une fonction candidate contre une liste de tests [{ call: 'f(1,2)', expected: 3 }].
// Retourne { passed, total, failures: [{ call, expected, got|error }] }
export async function runTests(code, entry, tests, opts = {}) {
  const harness = `
import json
${code}

__tests = json.loads(${JSON.stringify(JSON.stringify(tests))})
__res = []
for t in __tests:
    try:
        got = eval(t["call"])
        exp = t["expected"]
        if isinstance(got, tuple): got = list(got)
        ok = (abs(got - exp) < 1e-9) if isinstance(exp, float) and isinstance(got, (int, float)) else got == exp
        __res.append({"ok": bool(ok), "got": repr(got)[:200]})
    except Exception as e:
        __res.append({"ok": False, "error": type(e).__name__ + ": " + str(e)[:200]})
print("__RESULTS__" + json.dumps(__res))
`;
  const r = await runPython(harness, opts);
  const line = r.stdout.split('\n').find((l) => l.startsWith('__RESULTS__'));
  if (!line) {
    return {
      passed: 0,
      total: tests.length,
      failures: [{ error: r.timedOut ? 'Délai dépassé' : (r.stderr || 'Aucune sortie').slice(-400) }],
    };
  }
  const res = JSON.parse(line.slice('__RESULTS__'.length));
  const failures = [];
  res.forEach((x, i) => {
    if (!x.ok) failures.push({ call: tests[i].call, expected: tests[i].expected, ...(x.error ? { error: x.error } : { got: x.got }) });
  });
  return { passed: res.filter((x) => x.ok).length, total: tests.length, failures };
}
