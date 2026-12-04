// Validation de l'adaptateur Codex sur la structure publique du format de session
// (codex-rs/protocol/src/protocol.rs du dépôt public openai/codex, branche main lue le 03/12/2026) :
// TokenCountEvent { info: Option<TokenUsageInfo>, rate_limits }, TokenUsageInfo { total_token_usage,
// last_token_usage, last_usage_includes_reasoning, model_context_window }, TokenUsage { input_tokens,
// cached_input_tokens, cache_write_input_tokens, output_tokens, reasoning_output_tokens, total_tokens }.
// Les valeurs sont synthétiques ; seuls les noms et l'imbrication des champs viennent de la source.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as codex from '../src/adapters/codex.js';
import { run } from '../src/cli.js';

const usage = (input, cached, output, reasoning, total) => ({ input_tokens: input, cached_input_tokens: cached, cache_write_input_tokens: 0, output_tokens: output, reasoning_output_tokens: reasoning, total_tokens: total });
const tokenCount = (ts, last, total) => ({ timestamp: ts, type: 'event_msg', payload: { type: 'token_count', info: { total_token_usage: total, last_token_usage: last, last_usage_includes_reasoning: false, model_context_window: 272000 }, rate_limits: { limit_id: null, limit_name: null } } });
const lines = (sessionId, forkedFrom) => [
  { timestamp: '2026-11-20T09:00:00.000Z', type: 'session_meta', payload: { id: sessionId, session_id: sessionId, forked_from_id: forkedFrom, timestamp: '2026-11-20T09:00:00.000Z', cwd: '/home/dev/api', cli_version: '0.200.0' } },
  { timestamp: '2026-11-20T09:00:01.000Z', type: 'turn_context', payload: { cwd: '/home/dev/api', model: 'gpt-5.1-codex', effort: 'medium' } },
  { timestamp: '2026-11-20T09:00:02.000Z', type: 'response_item', payload: { type: 'message', role: 'user', content: [{ type: 'input_text', text: 'Fais passer les tests' }] } },
  { timestamp: '2026-11-20T09:00:03.000Z', type: 'response_item', payload: { type: 'function_call', name: 'shell', arguments: '{"command":["npm","test"]}', call_id: 'c1' } },
  tokenCount('2026-11-20T09:00:04.000Z', usage(10000, 8000, 300, 120, 10300), usage(10000, 8000, 300, 120, 10300)),
  { timestamp: '2026-11-20T09:00:05.000Z', type: 'response_item', payload: { type: 'function_call_output', call_id: 'c1', output: 'Exit code: 1\nWall time: 2.1 seconds\nOutput:\nFAIL contenu privé' } },
  { timestamp: '2026-11-20T09:00:06.000Z', type: 'response_item', payload: { type: 'custom_tool_call', name: 'apply_patch', input: '*** Begin Patch', call_id: 'c2' } },
  tokenCount('2026-11-20T09:00:07.000Z', usage(11000, 10000, 500, 200, 11500), usage(21000, 18000, 800, 320, 21800)),
];

test('format public : tokens, raisonnement inclus dans la sortie, code de sortie texte', async () => {
  const calls = await codex.parseEntries(lines('t1', null));
  assert.equal(calls.length, 2);
  assert.equal(calls[0].model, 'gpt-5.1-codex');
  assert.deepEqual(calls[0].usage, { input: 2000, output: 300, cacheWrite: 0, cacheRead: 8000, thinking: 120 });
  assert.equal(calls[0].toolErrors, 1);
  assert.deepEqual(calls[1].tools, ['apply_patch']);
  assert.ok(!JSON.stringify(calls).includes('privé'), 'la sortie de commande n’est pas conservée');
});

test('session dupliquée (fork) : l’historique recopié n’est compté qu’une fois', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'rv-codex-'));
  const day = join(dir, 'sessions', '2026', '11', '20');
  mkdirSync(day, { recursive: true });
  const write = (name, ls) => writeFileSync(join(day, name), ls.map((l) => JSON.stringify(l)).join('\n') + '\n');
  write('rollout-a.jsonl', lines('t1', null));
  // Le fork recopie l'historique de t1 puis ajoute un appel qui lui est propre.
  write('rollout-b.jsonl', [...lines('t2', 't1'), tokenCount('2026-11-20T10:00:00.000Z', usage(12000, 11000, 100, 0, 12100), usage(33000, 29000, 900, 320, 33900))]);
  const out = { text: '', write(x) { this.text += x; return true; } };
  await run(['--codex-dir', dir, '--claude-dir', '/nexiste', '--since', 'all', '--json'], { stdout: out, stderr: { write: () => true }, env: {}, home: mkdtempSync(join(tmpdir(), 'rv-')) });
  assert.equal(JSON.parse(out.text).callCount, 3);
});
