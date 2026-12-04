// Formats de journaux Codex relevés dans le code public d'openai/codex (branche main, 04/12/2026) :
// enveloppe { timestamp, ordinal, type, payload } (RolloutItemWire, codex-rs/history/src/rollout_payload.rs),
// token_usage_record = TokenUsageRecord { response_id, model, usage, turn_token_usage, thread_token_usage },
// exec_command_end = ExecCommandEndEvent { call_id, exit_code, ... }. Valeurs synthétiques.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as codex from '../src/adapters/codex.js';
import { run } from '../src/cli.js';

const fx = (p) => fileURLToPath(new URL(`./fixtures/codex-formats/${p}`, import.meta.url));
const sink = () => {
  const s = { text: '', write: (x) => ((s.text += x), true) };
  return s;
};
const tmp = () => mkdtempSync(join(tmpdir(), 'rv-'));

test('format récent : une ligne token_usage_record par réponse, token_count ignorés en doublon', async () => {
  const [file] = codex.discover([fx('recent')]);
  const calls = await codex.parseFile(file);
  assert.equal(calls.length, 4, 'quatre réponses, pas huit');
  assert.equal(calls.format.usageSource, 'token_usage_record');
  assert.equal(calls.format.unknown, 1, 'type futur compté comme inconnu, sans erreur');
  assert.deepEqual(calls.map((c) => c.dedupKey), ['codex:resp:resp_001', 'codex:resp:resp_002', 'codex:resp:resp_003', 'codex:resp:resp_004']);
  assert.equal(calls[0].model, 'gpt-6.2-sol');
  assert.deepEqual(calls[0].usage, { input: 3000, output: 400, cacheWrite: 0, cacheRead: 9000, thinking: 250 });
  assert.deepEqual(calls[0].tools, ['shell']);
  assert.deepEqual(calls[1].tools, ['apply_patch']);
});

test('format récent : contexte injecté non compté comme demande, échec de commande compté une fois', async () => {
  const [file] = codex.discover([fx('recent')]);
  const calls = await codex.parseFile(file);
  assert.ok(calls.every((c) => c.turn === 1), 'une seule demande humaine');
  assert.equal(calls[0].toolErrors, 1, 'exec_command_end et function_call_output : une seule erreur');
  assert.equal(calls.reduce((n, c) => n + c.toolErrors, 0), 1);
  assert.ok(!JSON.stringify(calls).includes('privé'));
});

test('format récent : rapport complet via le CLI', async () => {
  const out = sink();
  await run(['--codex-dir', fx('recent'), '--claude-dir', '/nexiste', '--since', 'all', '--json'], { stdout: out, stderr: sink(), env: {}, home: tmp() });
  const j = JSON.parse(out.text);
  assert.equal(j.callCount, 4);
  assert.deepEqual(j.filesWithoutUsage, {});
  assert.ok(j.total.value > 0, 'tarif connu pour gpt-6.2-sol');
});

test('ancien format sans compteurs : message clair, pas de rapport vide', async () => {
  const [file] = codex.discover([fx('legacy')]);
  const calls = await codex.parseFile(file);
  assert.equal(calls.length, 0);
  assert.equal(calls.format.legacy, true);
  const out = sink();
  await run(['--codex-dir', fx('legacy'), '--claude-dir', '/nexiste', '--since', 'all'], { stdout: out, stderr: sink(), env: { LANG: 'en_US.UTF-8' }, home: tmp() });
  assert.match(out.text, /older format that does not record token usage/);
  assert.match(out.text, /@openai\/codex@latest/);
});

test('ancien et récent mélangés : rapport chiffré, fichiers sans compteurs signalés', async () => {
  const out = sink();
  const dir = fx('');
  // Les deux dossiers à la fois : le rapport porte sur le récent et signale l'ancien.
  const { collectCalls } = await import('../src/cli.js');
  const r = await collectCalls({ sources: ['codex'], dirsBySource: { codex: [join(dir, 'recent'), join(dir, 'legacy')] }, sinceMs: 0 });
  assert.equal(r.calls.length, 4);
  assert.deepEqual(r.unusable, { codex: { files: 1, legacy: 1 } });
  const { renderReport } = await import('../src/report.js');
  const { analyze } = await import('../src/analyze.js');
  const { loadPrices } = await import('../src/pricing.js');
  out.write(renderReport(analyze(r.calls, loadPrices()), { unusable: r.unusable }));
  assert.match(out.text, /codex: 1 file\(s\) without token counts/);
});
