import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadPrices } from '../src/pricing.js';
import { analyze } from '../src/analyze.js';
import { findFixLoops, assessSecondOpinion, waitlistUrl } from '../src/second-opinion.js';
import { renderReport } from '../src/report.js';

const prices = loadPrices();
let t = 0;
const call = (sessionId, turn, tools, o = {}) => ({
  source: 'claude-code', sessionId, project: 'p', turn, model: 'claude-opus-5-5',
  timestamp: new Date(Date.UTC(2026, 10, 10, 9, 0, t++)).toISOString(),
  usage: { input: 50, output: 800, cacheWrite: 2000, cacheRead: 60000 }, tools, promptChars: 200, outputChars: 0, ...o,
});
// Une demande avec n cycles modifier → exécuter → re-modifier.
const fixLoop = (sessionId, turn, cycles) => {
  const out = [call(sessionId, turn, ['Read']), call(sessionId, turn, ['Edit'])];
  for (let i = 0; i < cycles; i++) out.push(call(sessionId, turn, ['Bash']), call(sessionId, turn, ['Edit']));
  out.push(call(sessionId, turn, ['Bash']));
  return out;
};

test('boucles : compte les cycles modifier → exécuter → modifier par demande', () => {
  const res = analyze([...fixLoop('a', 1, 4), ...fixLoop('a', 2, 1), call('b', 1, ['Edit']), call('b', 1, ['Edit'])], prices);
  const loops = findFixLoops(res.calls);
  assert.equal(loops.length, 1);
  assert.equal(loops[0].cycles, 4);
  assert.ok(loops[0].reworkValue > loops[0].reviewCost);
});

test('seconde opinion recommandée quand les reprises sont fréquentes et coûteuses', () => {
  const calls = [];
  for (let s = 0; s < 4; s++) calls.push(...fixLoop(`s${s}`, 1, 5));
  const so = assessSecondOpinion(analyze(calls, prices));
  assert.equal(so.recommended, true);
  assert.equal(so.loops, 4);
  assert.ok(so.reworkShare > 0.5);
});

test('seconde opinion déconseillée sans boucles (exploration, échanges courts)', () => {
  const calls = [];
  for (let i = 0; i < 30; i++) calls.push(call('x', i, i % 2 ? ['Read', 'Grep'] : [], { usage: { input: 50, output: 100, cacheWrite: 0, cacheRead: 20000 } }));
  const so = assessSecondOpinion(analyze(calls, prices));
  assert.equal(so.recommended, false);
  assert.match(so.reason, /trop peu de boucles/);
  assert.ok(so.notWorthShare > 0.5);
});

test('rapport : étiquette « hypothèse non prouvée », lien Council absent par défaut', () => {
  const calls = [];
  for (let s = 0; s < 4; s++) calls.push(...fixLoop(`s${s}`, 1, 5));
  const res = analyze(calls, prices);
  const so = assessSecondOpinion(res);
  const off = renderReport(res, { secondOpinion: so, waitlist: waitlistUrl({}) });
  assert.match(off, /\[hypothèse non prouvée\]/);
  assert.match(off, /Ce n'est pas prouvé/);
  assert.doesNotMatch(off, /Être prévenu/);
  const on = renderReport(res, { secondOpinion: so, waitlist: waitlistUrl({ ROUTIVA_COUNCIL_WAITLIST_URL: 'https://exemple.invalid/council' }) });
  assert.match(on, /Être prévenu .*https:\/\/exemple\.invalid\/council/);
});

test('lien Council : seulement une URL https configurée', () => {
  assert.equal(waitlistUrl({}), null);
  assert.equal(waitlistUrl({ ROUTIVA_COUNCIL_WAITLIST_URL: 'http://non-securise' }), null);
  assert.equal(waitlistUrl({ ROUTIVA_COUNCIL_WAITLIST_URL: ' https://ok.invalid/x ' }), 'https://ok.invalid/x');
});

test('adoption détectée : outil de revue multi-modèles vu après la recommandation', async () => {
  const { run } = await import('../src/cli.js');
  const { writeFileSync, mkdirSync } = await import('node:fs');
  const home = mkdtempSync(join(tmpdir(), 'rv-'));
  const logs = mkdtempSync(join(tmpdir(), 'rv-logs-'));
  mkdirSync(join(logs, 'projects', 'p'), { recursive: true });
  const lines = [];
  const push = (ts, tools) => lines.push({ type: 'assistant', sessionId: 's', requestId: `r${lines.length}`, timestamp: ts, message: { id: `m${lines.length}`, model: 'claude-opus-5-5', usage: { input_tokens: 10, output_tokens: 100, cache_read_input_tokens: 1000 }, content: tools.map((name) => ({ type: 'tool_use', name })) } });
  for (let i = 0; i < 25; i++) push(`2026-11-0${1 + (i % 5)}T10:00:00Z`, ['Edit']);
  for (let i = 0; i < 25; i++) push(`2026-11-2${i % 5}T10:00:00Z`, i === 0 ? ['mcp__pal__codereview'] : ['Edit']);
  writeFileSync(join(logs, 'projects', 'p', 's.jsonl'), lines.map((l) => JSON.stringify(l)).join('\n'));
  mkdirSync(join(home, '.routiva'));
  writeFileSync(join(home, '.routiva/state.json'), JSON.stringify({ configs: [{ at: '2026-11-10T00:00:00Z', recommendations: ['second-opinion'] }] }));
  const out = { text: '', write(x) { this.text += x; return true; } };
  const err = { text: '', write(x) { this.text += x; return true; } };
  await run(['--claude-dir', logs, '--codex-dir', '/nexiste', '--since', 'all', '--show-anonymous-stats'], { stdout: out, stderr: err, env: {}, home, now: '2026-12-01T00:00:00Z' });
  assert.match(out.text, /Recommandations appliquées détectées : second-opinion/);
  assert.match(out.text, /Boucles de correction par session/);
  assert.match(err.text, /"reco_applied": true/);
  assert.match(err.text, /"council_waitlist_shown": false/);
});
