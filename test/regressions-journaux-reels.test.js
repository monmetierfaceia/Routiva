// Régressions constatées lors du premier test sur de vrais journaux Claude Code (03/12/2026).
// Données 100 % synthétiques qui reproduisent les structures observées.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as claude from '../src/adapters/claude-code.js';
import { loadPrices, findModel, costOf } from '../src/pricing.js';
import { analyze } from '../src/analyze.js';
import { diagnose } from '../src/diagnostics.js';
import { run } from '../src/cli.js';

const prices = loadPrices();
const sink = () => ({ text: '', write(x) { this.text += x; return true; } });
const asst = (id, usage, extra = {}) => ({ type: 'assistant', sessionId: 'sess', requestId: `req${id}`, timestamp: `2026-12-01T10:00:${String(id).padStart(2, '0')}Z`, message: { id: `msg${id}`, model: 'claude-opus-5-5', usage, content: [{ type: 'text', text: 'x' }] }, ...extra });

test('(1) écriture en cache 1 h facturée 2 × le prix d’entrée, 5 min 1,25 ×', async () => {
  const [c] = await claude.parseEntries([asst(1, { input_tokens: 0, output_tokens: 0, cache_creation_input_tokens: 1e6, cache_creation: { ephemeral_5m_input_tokens: 0, ephemeral_1h_input_tokens: 1e6 } })]);
  assert.equal(c.usage.cacheWrite, 1e6);
  assert.equal(c.usage.cacheWrite1h, 1e6);
  const opus = findModel(prices, 'claude-opus-5-5');
  assert.equal(costOf(opus, c.usage), 8); // 2 × 4 $
  assert.equal(costOf(opus, { cacheWrite: 1e6 }), 5); // 5 min : 1,25 × 4 $
  // Ventilation seule (sans total) : le total est reconstitué.
  const [d] = await claude.parseEntries([asst(2, { input_tokens: 0, output_tokens: 0, cache_creation: { ephemeral_5m_input_tokens: 1e6, ephemeral_1h_input_tokens: 1e6 } })]);
  assert.equal(costOf(opus, d.usage), 13);
});

test('(2) sous-agents : rattachés au dossier projet, fil de tâches distinct', async () => {
  assert.equal(claude.projectOf('/x/projects/-home-dev-app/abc.jsonl'), '-home-dev-app');
  assert.equal(claude.projectOf('/x/projects/-home-dev-app/abc/subagents/agent-1.jsonl'), '-home-dev-app');
  const dir = mkdtempSync(join(tmpdir(), 'rv-sub-'));
  const sub = join(dir, 'projects', '-home-dev-app', 'abc', 'subagents');
  mkdirSync(sub, { recursive: true });
  const f = join(sub, 'agent-1.jsonl');
  writeFileSync(f, JSON.stringify(asst(1, { input_tokens: 1, output_tokens: 1 }, { isSidechain: true })) + '\n');
  assert.deepEqual(claude.discover([dir]), [f]);
  const [c] = await claude.parseFile(f);
  assert.equal(c.project, '-home-dev-app');
  assert.equal(c.taskScope, 'agent:agent-1');
});

test('(3) une même réponse présente dans deux fichiers n’est comptée qu’une fois', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'rv-dup-'));
  const p = join(dir, 'projects', 'proj');
  mkdirSync(p, { recursive: true });
  const line = JSON.stringify(asst(1, { input_tokens: 10, output_tokens: 10 }));
  writeFileSync(join(p, 'a.jsonl'), line + '\n');
  writeFileSync(join(p, 'b.jsonl'), line + '\n' + JSON.stringify(asst(2, { input_tokens: 10, output_tokens: 10 })) + '\n');
  const out = sink();
  await run(['--claude-dir', dir, '--codex-dir', '/nexiste', '--since', 'all', '--json'], { stdout: out, stderr: sink(), env: {}, home: mkdtempSync(join(tmpdir(), 'rv-')) });
  assert.equal(JSON.parse(out.text).callCount, 2);
});

test('(4) résumés de compaction et sorties de commandes ne sont pas des demandes humaines', async () => {
  const user = (content, extra = {}) => ({ type: 'user', sessionId: 'sess', message: { role: 'user', content }, ...extra });
  const calls = await claude.parseEntries([
    user('Corrige le test'),
    asst(1, { input_tokens: 1, output_tokens: 1 }),
    user('This session is being continued from a previous conversation...', { isCompactSummary: true }),
    user('<command-name>/compact</command-name>'),
    user([{ type: 'text', text: '<local-command-stdout>ok</local-command-stdout>' }]),
    asst(2, { input_tokens: 1, output_tokens: 1 }),
    user('  <bash-input>ls</bash-input>'),
    asst(3, { input_tokens: 1, output_tokens: 1 }),
    user('Maintenant la doc'),
    asst(4, { input_tokens: 1, output_tokens: 1 }),
  ]);
  assert.deepEqual(calls.map((c) => c.turn), [1, 1, 1, 2]);
});

test('(5) mode rapide (2 × le tarif) et tokens de réflexion', async () => {
  const [c] = await claude.parseEntries([asst(1, { input_tokens: 1e6, output_tokens: 1000, speed: 'fast', output_tokens_details: { thinking_tokens: 400 } })]);
  assert.equal(c.speed, 'fast');
  assert.equal(c.usage.thinking, 400);
  const res = analyze([c, ...Array.from({ length: 5 }, () => ({ ...c }))], prices);
  // Opus 5.5 : (1 M × 4 $ + 1 000 × 20 $ / 1 M) × 2 = 8,04 $ par appel
  assert.ok(Math.abs(res.calls[0].value - 8.04) < 1e-9);
  assert.ok(Math.abs(res.calls[0].fastPremium - 4.02) < 1e-9);
  assert.ok(diagnose(res).some((d) => d.id === 'mode-rapide'));
  assert.equal(res.total.tokens.thinking, 2400);
});
