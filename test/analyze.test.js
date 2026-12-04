import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadPrices, findModel, costOf } from '../src/pricing.js';
import { analyze, recommendModel, compareAt } from '../src/analyze.js';
import { classifyTurn } from '../src/classify.js';
import { diagnose } from '../src/diagnostics.js';
import { parseBilling, costNature } from '../src/figures.js';

const prices = loadPrices();
const call = (o = {}) => ({
  source: 'claude-code', sessionId: 's1', project: 'p', timestamp: '2026-11-01T10:00:00Z', model: 'claude-opus-4-5-20251101',
  usage: { input: 1000, output: 500, cacheWrite: 0, cacheRead: 0 }, tools: [], promptChars: 100, outputChars: 0, ...o,
});

test('tarifs : reconnaissance des identifiants réels, du plus précis au plus général', () => {
  assert.equal(findModel(prices, 'claude-opus-4-5-20251101').id, 'claude-opus-4-5+');
  assert.equal(findModel(prices, 'claude-opus-4-1-20250805').id, 'claude-opus-4');
  assert.equal(findModel(prices, 'claude-opus-5-5').id, 'claude-opus-5-5');
  assert.equal(findModel(prices, 'claude-sonnet-4-5-20250929').id, 'claude-sonnet-4');
  assert.equal(findModel(prices, 'gpt-5-codex').id, 'gpt-5');
  assert.equal(findModel(prices, 'gpt-5.1-codex-mini').id, 'gpt-5-mini');
  assert.equal(findModel(prices, 'modele-inconnu'), null);
});

test('coût : 1 M tokens Opus 4.5 en entrée = 5 $, palier long contexte Haiku 5.5', () => {
  assert.equal(costOf(findModel(prices, 'claude-opus-4-5'), { input: 1e6 }), 5);
  const haiku = findModel(prices, 'claude-haiku-5-5');
  assert.equal(costOf(haiku, { input: 1e5 }), 0.01);
  assert.equal(costOf(haiku, { input: 2e5 }), 0.1); // > 100 k : tarif 0,50 $/M
});

test('classification', () => {
  assert.equal(classifyTurn(call({ tools: ['Read', 'Grep'] })), 'exploration');
  assert.equal(classifyTurn(call({ tools: ['Read', 'Edit'] })), 'edition');
  assert.equal(classifyTurn(call({ tools: [], usage: { output: 50 } })), 'simple');
  assert.equal(classifyTurn(call({ tools: [], usage: { output: 4000 } })), 'raisonnement');
  assert.equal(classifyTurn(call({ tools: ['mcp__x__y'] })), 'edition');
});

test('recommandation : jamais de montée en gamme, raisonnement conservé', () => {
  const haiku = findModel(prices, 'claude-haiku-5-5');
  assert.equal(recommendModel(prices, haiku, 'raisonnement').id, 'claude-haiku-5-5');
  const opus = findModel(prices, 'claude-opus-5-5');
  assert.equal(recommendModel(prices, opus, 'raisonnement').id, 'claude-opus-5-5');
  assert.equal(recommendModel(prices, opus, 'exploration').id, 'claude-haiku-5-5');
  assert.equal(recommendModel(prices, opus, 'edition').id, 'claude-sonnet-5-5');
});

test('analyse : la valeur simulée ne dépasse jamais la valeur relevée', () => {
  const calls = [call({ tools: ['Read'] }), call({ tools: ['Edit'] }), call({ tools: [], usage: { input: 10, output: 5000, cacheWrite: 0, cacheRead: 0 } }), call({ model: 'inconnu-x' })];
  const res = analyze(calls, prices);
  assert.equal(res.callCount, 4);
  assert.ok(res.total.simulated <= res.total.value);
  assert.ok(res.calls.every((c) => c.simulated <= c.value));
  assert.equal(res.unknownModels[0].model, 'inconnu-x');
});

test('diagnostic : détecte le gros modèle sur la lecture et le contexte gonflé', () => {
  const calls = [];
  for (let i = 0; i < 20; i++) calls.push(call({ tools: ['Read'], timestamp: `2026-11-01T10:00:${String(i).padStart(2, '0')}Z` }));
  for (let i = 0; i < 10; i++) calls.push(call({ tools: ['Edit'], usage: { input: 10, output: 100, cacheWrite: 0, cacheRead: 200000 } }));
  const ids = diagnose(analyze(calls, prices)).map((d) => d.id);
  assert.ok(ids.includes('gros-modele-taches-simples'));
  assert.ok(ids.includes('contexte-gonfle'));
  assert.ok(ids.includes('exploration-en-boucle'));
});

test('avant/après : variation constatée par appel', () => {
  const before = Array.from({ length: 25 }, (_, i) => call({ timestamp: `2026-11-0${1 + (i % 5)}T10:00:00Z` }));
  const after = Array.from({ length: 25 }, (_, i) => call({ model: 'claude-sonnet-5-5', timestamp: `2026-11-2${i % 5}T10:00:00Z` }));
  const c = compareAt([...before, ...after], prices, '2026-11-15');
  assert.equal(c.before.calls, 25);
  assert.equal(c.after.calls, 25);
  assert.ok(c.perCallChange < 0);
  assert.ok(c.enoughData);
});

test('facturation : modes par outil et nature du chiffre', () => {
  assert.deepEqual(parseBilling('claude-code=abonnement,codex=api', ['claude-code', 'codex']), { 'claude-code': 'abonnement', codex: 'api' });
  assert.deepEqual(parseBilling(undefined, ['codex']), { codex: 'inconnu' });
  assert.throws(() => parseBilling('gratuit', ['codex']));
  assert.equal(costNature('abonnement'), 'abonnement');
  assert.equal(costNature('inconnu'), 'estime');
});
