// Règle issue du benchmark : « une IA + une vérification exécutée ; une seconde IA seulement si la
// vérification échoue ». Étiquetée hypothèse non prouvée.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadPrices } from '../src/pricing.js';
import { analyze } from '../src/analyze.js';
import { assessSecondOpinion, buildTasks, assessVerification } from '../src/second-opinion.js';
import { renderReport } from '../src/report.js';
import { buildPayload } from '../src/telemetry.js';

const prices = loadPrices();
let t = 0;
const call = (sessionId, turn, tools, o = {}) => ({
  source: 'claude-code', sessionId, project: 'p', turn, model: 'claude-opus-5-5',
  timestamp: new Date(Date.UTC(2026, 10, 10, 9, 0, t++)).toISOString(),
  usage: { input: 50, output: 800, cacheWrite: 2000, cacheRead: 60000 }, tools, promptChars: 200, outputChars: 0, toolErrors: 0, ...o,
});
// Tâche de modification : sans vérification, vérification réussie, ou vérification qui échoue.
const unchecked = (s) => [call(s, 1, ['Read']), call(s, 1, ['Edit'])];
const passed = (s) => [call(s, 1, ['Edit']), call(s, 1, ['Bash'])];
const failedThenFixed = (s) => [call(s, 1, ['Edit']), call(s, 1, ['Bash'], { toolErrors: 1 }), call(s, 1, ['Edit']), call(s, 1, ['Bash'])];

const assess = (calls) => assessSecondOpinion(analyze(calls, prices)).verification;

test('peu de vérifications exécutées : ajouter des tests avant toute seconde IA', () => {
  const v = assess([...unchecked('a'), ...unchecked('b'), ...unchecked('c'), ...passed('d')]);
  assert.equal(v.rule, 'add-verification');
  assert.equal(v.editTasks, 4);
  assert.equal(v.verifiedTasks, 1);
});

test('vérifications présentes : revue réservée aux tâches dont la vérification échoue', () => {
  const v = assess([...passed('a'), ...passed('b'), ...passed('c'), ...failedThenFixed('d')]);
  assert.equal(v.rule, 'conditional-review');
  assert.equal(v.failedTasks, 1);
  assert.ok(v.conditionalReviewCost > 0 && v.conditionalReviewCost < v.alwaysReviewCost / 2, 'revue conditionnelle bien moins chère');
});

test('trop peu de tâches de modification : pas de conclusion', () => {
  assert.equal(assess([...passed('a'), call('r', 1, ['Read'])]).rule, 'too-few');
});

test('rapport : règle étiquetée hypothèse, conseil concret, dans les deux langues', () => {
  const calls = [...unchecked('a'), ...unchecked('b'), ...unchecked('c'), ...passed('d')];
  const res = analyze(calls, prices);
  const en = renderReport(res, { secondOpinion: assessSecondOpinion(res), lang: 'en' });
  assert.match(en, /\*\*Rule: one AI \+ an executed check .*\*\* \[unproven hypothesis\]/);
  assert.match(en, /75% of your 4 edit tasks end without any executed check \[observed\]/);
  const calls2 = [...passed('a'), ...passed('b'), ...passed('c'), ...failedThenFixed('d')];
  const res2 = analyze(calls2, prices);
  const fr = renderReport(res2, { secondOpinion: assessSecondOpinion(res2, undefined, { lang: 'fr' }), lang: 'fr' });
  assert.match(fr, /\*\*Règle : une IA \+ une vérification exécutée .*\*\* \[hypothèse non prouvée\]/);
  assert.match(fr, /La vérification a échoué dans 1 de vos 4 tâches de modification \[observé\]\. Réserver la revue à ces tâches coûterait .* \[estimé\]\./);
});

test('signal anonyme : seulement le code du conseil', () => {
  const res = analyze([...passed('a'), ...passed('b'), ...passed('c')], prices);
  const p = buildPayload(res, { version: 't', env: {}, id: 'x', secondOpinion: assessSecondOpinion(res) });
  assert.equal(p.verification_rule, 'conditional-review');
});

test('Codex : l’échec avant la modification est un diagnostic, la relance après est la vérification', async () => {
  const codex = await import('../src/adapters/codex.js');
  const { fileURLToPath } = await import('node:url');
  const [file] = codex.discover([fileURLToPath(new URL('./fixtures/codex-formats/recent', import.meta.url))]);
  const calls = await codex.parseFile(file);
  const tasks = buildTasks(analyze(calls, prices).calls);
  assert.equal(tasks.length, 1);
  // Le journal : npm test échoue (avant toute modification), apply_patch, puis npm test réussit.
  assert.equal(tasks[0].checks, 1);
  assert.equal(tasks[0].failedChecks, 0);
  const v = assessVerification(tasks, { profiles: {}, detection: {} });
  assert.equal(v.verifiedTasks, 1);
  assert.equal(v.failedTasks, 0);
});
