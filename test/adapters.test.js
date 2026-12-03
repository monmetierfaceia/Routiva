import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import * as claude from '../src/adapters/claude-code.js';
import * as codex from '../src/adapters/codex.js';

const fx = (p) => fileURLToPath(new URL(`./fixtures/${p}`, import.meta.url));

test('Claude Code : fusionne les lignes d’une même réponse et ignore synthétique/corrompu', async () => {
  const files = claude.discover([fx('claude')]);
  assert.equal(files.length, 1);
  const calls = await claude.parseFile(files[0]);
  assert.equal(calls.length, 23); // 9 + 8 + 1 + 1 opus, 1 haiku, 3 sonnet
  assert.ok(calls.every((c) => c.model !== '<synthetic>'));
  const first = calls[0];
  assert.deepEqual(first.tools, ['Read']);
  assert.equal(first.usage.cacheRead, 30000);
  assert.equal(first.project, '-home-dev-app');
});

test('Claude Code : ne conserve aucun texte, seulement des longueurs', async () => {
  const calls = await claude.parseFile(claude.discover([fx('claude')])[0]);
  const json = JSON.stringify(calls);
  assert.ok(!json.includes('paiement'), 'le texte du prompt ne doit pas apparaître');
  assert.ok(!json.includes('Architecture...'), 'le texte de la réponse ne doit pas apparaître');
  assert.ok(calls.some((c) => c.promptChars > 0));
});

test('Claude Code : déduplique par message.id + requestId', async () => {
  const usage = { input_tokens: 5, output_tokens: 7, cache_creation_input_tokens: 0, cache_read_input_tokens: 100 };
  const line = (block) => ({ type: 'assistant', requestId: 'r1', message: { id: 'm1', model: 'claude-sonnet-5-5', usage, content: [block] } });
  const calls = await claude.parseEntries([line({ type: 'text', text: 'a' }), line({ type: 'tool_use', name: 'Edit' })]);
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].tools, ['Edit']);
  assert.equal(calls[0].usage.output, 7);
});

test('Codex : un appel par token_count, doublons et info nulle ignorés, cache séparé', async () => {
  const files = codex.discover([fx('codex')]);
  assert.equal(files.length, 1);
  const calls = await codex.parseFile(files[0]);
  assert.equal(calls.length, 5);
  assert.equal(calls[0].model, 'gpt-5-codex');
  assert.equal(calls[0].sessionId, 'codex-sess-1');
  assert.deepEqual(calls[0].usage, { input: 2000, output: 200, cacheWrite: 0, cacheRead: 10000, thinking: 0 });
  assert.deepEqual(calls[4].tools, ['apply_patch']);
});

test('Dossier absent : aucune erreur, aucun fichier', () => {
  assert.deepEqual(claude.discover(['/nexiste/pas']), []);
  assert.deepEqual(codex.discover(['/nexiste/pas']), []);
});
