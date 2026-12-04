import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extractFinal, extractCode, toNumber, answerKey } from '../src/answer.js';
import { grade } from '../src/grade.js';
import { loadTasks, runOne } from '../src/bench.js';
import { council, vote, unanimous, solve } from '../src/modes.js';
import { MockClient, Registry, parseModelRef } from '../src/providers.js';
import { mcnemar, wilson, bootstrapDiff } from '../src/stats.js';
import { estimate } from '../src/cost.js';
import { runPython } from '../src/sandbox.js';

const tasks = loadTasks(['bench/tasks/math.jsonl', 'bench/tasks/data.jsonl', 'bench/tasks/code.jsonl', 'bench/tasks/facts.jsonl']);
const math = tasks.find((t) => t.type === 'math');
const fact = tasks.find((t) => t.type === 'fact');

test('extraction et normalisation des réponses', () => {
  assert.equal(extractFinal('bla\nRÉPONSE FINALE : **1 234**\nRéponse finale: 7'), '7');
  assert.equal(toNumber('1 234,5'), 1234.5);
  assert.equal(toNumber('1,234'), 1234);
  assert.equal(toNumber('3/4'), 0.75);
  assert.equal(toNumber('42 €'), 42);
  assert.equal(extractCode('```python\nx=1\n```\ntexte\n```python\ny=2\n```'), 'y=2');
  assert.equal(answerKey(math, '6/8'), answerKey(math, '0,75'));
});

test('jeu de tâches : 39 calculs, 15 données, 30 code, 30 faits, identifiants uniques', () => {
  const n = (ty) => tasks.filter((t) => t.type === ty).length;
  assert.deepEqual([n('math'), n('data'), n('code'), n('fact')], [39, 15, 30, 30]);
  assert.equal(new Set(tasks.map((t) => t.id)).size, tasks.length);
});

test('chaque solution de référence réussit tous ses tests (visibles + cachés)', async () => {
  for (const t of tasks.filter((x) => x.type === 'code')) {
    const g = await grade(t, '```python\n' + t.solution + '\n```');
    assert.ok(g.correct, `${t.id} : ${g.detail}`);
  }
});

test('notation : une solution vide ou fausse échoue', async () => {
  const t = tasks.find((x) => x.type === 'code');
  assert.equal((await grade(t, '```python\ndef ' + t.entry + '(*a): return None\n```')).correct, false);
  assert.equal((await grade(math, `RÉPONSE FINALE : ${math.answer}`)).correct, true);
  assert.equal((await grade(math, `RÉPONSE FINALE : ${Number(math.answer) + 1}`)).correct, false);
  assert.equal((await grade(fact, `RÉPONSE FINALE : ${fact.answer}`)).correct, true);
});

test('bac à sable : délai et absence de réseau', async () => {
  const r = await runPython('while True: pass', { timeoutMs: 1500 });
  assert.equal(r.ok, false);
  const net = await runPython('import socket\ns=socket.create_connection(("1.1.1.1", 80), timeout=2)\nprint("connecté")', { timeoutMs: 5000 });
  assert.ok(!net.stdout.includes('connecté'), 'le code exécuté ne doit pas accéder au réseau');
});

test('vote : majorité, et égalité départagée de façon reproductible', () => {
  const c = (a) => ({ text: `RÉPONSE FINALE : ${a}` });
  assert.equal(extractFinal(vote(math, [c(1), c(2), c(2)]).text), '2');
  const v1 = vote(math, [c(1), c(2), c(3)], 'x').text;
  assert.equal(vote(math, [c(1), c(2), c(3)], 'x').text, v1);
  assert.equal(unanimous(math, [c('5'), c('5,0'), c('5')]), true);
});

test('council : 3 + 3 + 1 appels, arbitre sans nom de modèle ni nombre de voix', async () => {
  const seen = [];
  const client = new MockClient((messages, model) => {
    seen.push({ model, messages });
    return `RÉPONSE FINALE : ${model === 'c' ? 1 : 2}`;
  });
  const reg = new Registry({ mock: client });
  const P = ['mock:a', 'mock:b', 'mock:c'].map(parseModelRef);
  const indep = [];
  for (const m of P) indep.push(await solve(reg, math, m));
  await council(reg, math, { participants: P, arbiter: parseModelRef('mock:z'), independents: indep });
  assert.equal(client.calls.length, 7);
  const arb = seen[seen.length - 1].messages.map((m) => m.content).join('\n');
  assert.ok(!/mock:|soutenue par/.test(arb), 'anonymisation et absence de comptage');
  assert.match(arb, /Position A/);
  assert.match(arb, /Position B/);
  assert.doesNotMatch(arb, /Position C/, 'réponses identiques fusionnées en une position');
});

test('runOne produit tous les bras attendus, notés automatiquement', async () => {
  const client = new MockClient(() => `RÉPONSE FINALE : ${math.answer}`);
  const reg = new Registry({ mock: client });
  const cfg = { participants: ['mock:a', 'mock:b', 'mock:c'], arbiter: 'mock:z', selfConsistency: { model: 'mock:a', n: 3 }, ablationNoEvidence: true };
  const rows = await runOne(reg, math, 0, cfg);
  const arms = rows.map((r) => r.arm);
  for (const a of ['seul:mock:a', 'seul+verif:mock:a', 'escalade', 'vote-modeles', 'auto-coherence3:mock:a', 'cross-review', 'council', 'council-adaptatif', 'council-sans-verif']) assert.ok(arms.includes(a), a);
  assert.ok(rows.every((r) => r.correct));
  const adapt = rows.find((r) => r.arm === 'council-adaptatif');
  assert.equal(adapt.calls, 3, 'unanimité → pas de débat, coût = 3 appels');
});

test('statistiques', () => {
  assert.equal(mcnemar(0, 0), 1);
  assert.ok(Math.abs(mcnemar(0, 6) - 0.03125) < 1e-9);
  const [lo, hi] = wilson(5, 10);
  assert.ok(lo < 0.5 && hi > 0.5);
  const a = new Map([['t1', [0]], ['t2', [1]], ['t3', [0]]]);
  const b = new Map([['t1', [1]], ['t2', [1]], ['t3', [1]]]);
  assert.ok(Math.abs(bootstrapDiff(a, b).diff - 2 / 3) < 1e-9);
});

test('coût : le council à 3 modèles coûte bien plus que 3 réponses', () => {
  const p = { pIn: 1, pOut: 5 };
  const quick = estimate('quick', p).usd;
  const co = estimate('council', p);
  assert.equal(co.calls, 7);
  assert.ok(co.usd > 3 * quick);
  assert.ok(estimate('council', { ...p, unanimityRate: 0.7 }).usd < co.usd);
});

test('client HTTP : reprise après 429, cache disque, clé jamais écrite', async () => {
  const { OpenAICompatClient } = await import('../src/providers.js');
  const { mkdtempSync, readdirSync, readFileSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const dir = mkdtempSync(join(tmpdir(), 'cache-'));
  let n = 0;
  const fetchImpl = async () => {
    n++;
    if (n === 1) return { ok: false, status: 429, headers: new Map([['retry-after', '0.01']]), text: async () => 'quota' };
    return { ok: true, json: async () => ({ choices: [{ message: { content: 'RÉPONSE FINALE : 3' } }], usage: { prompt_tokens: 10, completion_tokens: 5 } }) };
  };
  const c = new OpenAICompatClient({ provider: 'groq', cacheDir: dir, fetchImpl, env: { GROQ_API_KEY: 'sk-secret-test' }, rpm: 6000 });
  const msg = [{ role: 'user', content: 'q' }];
  const r1 = await c.chat({ model: 'm', messages: msg });
  assert.equal(r1.text, 'RÉPONSE FINALE : 3');
  assert.equal(n, 2);
  const r2 = await c.chat({ model: 'm', messages: msg });
  assert.equal(r2.cached, true);
  assert.equal(n, 2);
  const files = readdirSync(dir);
  assert.equal(files.length, 1);
  assert.ok(!readFileSync(join(dir, files[0]), 'utf8').includes('sk-secret'));
});

test('réponses de maths recoupées par un calcul Python indépendant', async () => {
  const { spawnSync } = await import('node:child_process');
  const r = spawnSync('python3', ['-I', 'bench/check-math.py'], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stdout + r.stderr);
});

test('règle de décision : une IA seule par défaut, escalade seulement sur gain constaté et dans le budget', async () => {
  const { decisionRule } = await import('../src/recommend.js');
  const rows = [];
  for (let i = 0; i < 40; i++) {
    const task = `t${i}`;
    const row = (arm, correct, tokens) => ({ task, type: 'code', rep: 0, arm, correct, input: tokens, output: 0, wallMs: 1000 });
    rows.push(row('seul:R', i % 2 === 0, 100));
    rows.push(row('vote-modeles', i % 2 === 0, 300)); // même qualité, plus cher
    rows.push(row('council', i % 10 !== 0, 1000)); // nettement meilleur, ×10
  }
  const r = decisionRule(rows, 'R').code;
  assert.equal(r.recommandation, 'council');
  assert.equal(r.parBudget['≤×4'], 'seul:R', 'hors budget → une IA seule');
  assert.equal(r.parBudget['≤×12'], 'council');
  const flat = rows.filter((x) => x.arm !== 'council');
  assert.equal(decisionRule(flat, 'R').code.recommandation, 'seul:R');
  assert.match(decisionRule(flat, 'R').code.statut, /une seule IA suffit/);
});

test('IA seule + vérification : relance uniquement si la vérification système échoue', async () => {
  const { selfCheck } = await import('../src/modes.js');
  const client = new MockClient(() => `RÉPONSE FINALE : ${math.answer}`);
  const reg = new Registry({ mock: client });
  const m = parseModelRef('mock:a');
  const ok = await selfCheck(reg, math, m, { text: 'x', evidence: 'le script affiche « 3 » — cohérent avec la réponse annoncée.' });
  assert.equal(ok.retried, false);
  assert.equal(client.calls.length, 0);
  const ko = await selfCheck(reg, math, m, { text: 'x', evidence: 'le script affiche « 3 » — DIFFÉRENT de la réponse annoncée.' });
  assert.equal(ko.retried, true);
  assert.equal(client.calls.length, 1);
});

test('script de vérification reconnu malgré la mise en forme Markdown (bug constaté au pilote)', async () => {
  const { extractVerification } = await import('../src/answer.js');
  const t = 'RÉPONSE FINALE : 3\n\n**VÉRIFICATION :**  \n```python\nprint(3)\n```';
  assert.equal(extractVerification(t), 'print(3)');
  assert.equal(extractVerification('VÉRIFICATION :\n```python\nprint(1)\n```'), 'print(1)');
  assert.equal(extractVerification('### Vérification\n\n```py\nprint(2)\n```'), 'print(2)');
});

test('normalisation : tirets Unicode (bug de notation constaté au pilote)', async () => {
  const { normText } = await import('../src/answer.js');
  assert.equal(normText('Nour‑Sultan.'), normText('Nour-Sultan'));
  assert.equal(normText('Oulan–Bator'), normText('Oulan-Bator'));
});

test('réponses des tâches de données recoupées par un calcul Python indépendant', async () => {
  const { spawnSync } = await import('node:child_process');
  const r = spawnSync('python3', ['-I', 'bench/check-data.py'], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stdout + r.stderr);
});

test('escalade : 2e IA seulement si la vérification de la 1re échoue', async () => {
  const good = `RÉPONSE FINALE : ${math.answer}\nVÉRIFICATION :\n\`\`\`python\nprint(${math.answer})\n\`\`\``;
  const client = new MockClient(() => good);
  const reg = new Registry({ mock: client });
  const cfg = { participants: ['mock:a', 'mock:b', 'mock:c'], arbiter: 'mock:z' };
  const rows = await runOne(reg, math, 0, cfg);
  const esc = rows.find((r) => r.arm === 'escalade');
  assert.equal(esc.escalated, false);
  assert.equal(esc.calls, 1);
  const client2 = new MockClient(() => `RÉPONSE FINALE : ${math.answer}`); // pas de script → vérification échouée
  const rows2 = await runOne(new Registry({ mock: client2 }), math, 0, cfg);
  const esc2 = rows2.find((r) => r.arm === 'escalade');
  assert.equal(esc2.escalated, true);
  assert.equal(esc2.calls, 3);
});
