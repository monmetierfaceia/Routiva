import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadPrices } from '../src/pricing.js';
import { analyze } from '../src/analyze.js';
import { buildTasks, profileOf, assessSecondOpinion, waitlistUrl, DEFAULT_PARAMS, loadSecondOpinionParams } from '../src/second-opinion.js';
import { renderReport } from '../src/report.js';

const FR = { lang: 'fr' };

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

const profiles = (calls) => {
  const res = analyze(calls, prices);
  return buildTasks(res.calls).map((t) => profileOf(t));
};

test('profils de tâche : boucle, passe unique, lecture, plan coûteux, relance humaine', () => {
  assert.deepEqual(profiles(fixLoop('a', 1, 4)), ['boucle-correction']);
  assert.deepEqual(profiles(fixLoop('a', 1, 1)), ['passe-unique']);
  assert.deepEqual(profiles([call('a', 1, ['Read']), call('a', 1, ['Bash']), call('a', 1, [])]), ['lecture']);
  const plan = [call('p', 1, [], { usage: { input: 50, output: 5000, cacheWrite: 0, cacheRead: 30000 } }), ...Array.from({ length: 6 }, () => call('p', 1, ['Edit']))];
  assert.deepEqual(profiles(plan), ['plan-couteux']);
  const relance = [call('r', 1, ['Edit']), call('r', 1, ['Bash']), call('r', 2, ['Edit'], { promptChars: 40 }), call('r', 2, ['Bash'], { promptChars: 40 })];
  assert.deepEqual(profiles(relance), ['relance-humaine', 'passe-unique']);
});

test('recommandée seulement pour les boucles de correction fréquentes et coûteuses', () => {
  const calls = [];
  for (let s = 0; s < 4; s++) calls.push(...fixLoop(`s${s}`, 1, 5));
  for (let s = 0; s < 4; s++) calls.push(...fixLoop(`u${s}`, 1, 1));
  const so = assessSecondOpinion(analyze(calls, prices));
  assert.equal(so.recommended, true);
  assert.deepEqual(so.worthProfiles, ['boucle-correction']);
  const single = so.profiles.find((p) => p.profile === 'passe-unique');
  assert.equal(single.worth, false);
  assert.equal(so.paramsSource, 'hypothese');
});

test('« ne pas le faire » : sans boucles, ou si le benchmark mesure un gain nul', () => {
  const quiet = [];
  for (let i = 0; i < 30; i++) quiet.push(call('x', i, i % 2 ? ['Read', 'Grep'] : [], { usage: { input: 50, output: 100, cacheWrite: 0, cacheRead: 20000 } }));
  const so1 = assessSecondOpinion(analyze(quiet, prices));
  assert.equal(so1.recommended, false);
  assert.ok(so1.wasteShare > 0.9);
  const loops = [];
  for (let s = 0; s < 4; s++) loops.push(...fixLoop(`s${s}`, 1, 5));
  const bench = { ...DEFAULT_PARAMS, source: 'benchmark', version: 'test', profiles: { ...DEFAULT_PARAMS.profiles, 'boucle-correction': { ...DEFAULT_PARAMS.profiles['boucle-correction'], pAvoid: 0.02 } } };
  const so2 = assessSecondOpinion(analyze(loops, prices), bench, FR);
  assert.equal(so2.recommended, false);
  assert.match(so2.profiles[0].reason, /coûterait plus/);
  const res = analyze(loops, prices);
  assert.match(renderReport(res, { secondOpinion: so2, lang: 'fr' }), /Probabilités issues du benchmark/);
});

test('rapport : verdict explicite, étiquettes, lien Council absent par défaut', () => {
  const calls = [];
  for (let s = 0; s < 4; s++) calls.push(...fixLoop(`s${s}`, 1, 5));
  const res = analyze(calls, prices);
  const so = assessSecondOpinion(res, undefined, FR);
  const off = renderReport(res, { secondOpinion: so, waitlist: waitlistUrl({}), lang: 'fr' });
  assert.match(off, /Oui, probablement, mais seulement pour : boucle de correction/);
  assert.match(off, /\[hypothèse non prouvée\]/);
  assert.match(off, /sont des \*\*hypothèses\*\*/);
  assert.match(off, /ne recommande jamais : un débat/);
  assert.doesNotMatch(off, /Être prévenu/);
  const on = renderReport(res, { secondOpinion: so, waitlist: waitlistUrl({ ROUTIVA_COUNCIL_WAITLIST_URL: 'https://exemple.invalid/council' }), lang: 'fr' });
  assert.match(on, /Être prévenu .*https:\/\/exemple\.invalid\/council/);
  const none = renderReport(analyze([call('q', 1, ['Read'])], prices), { secondOpinion: assessSecondOpinion(analyze([call('q', 1, ['Read'])], prices), undefined, FR), lang: 'fr' });
  assert.match(none, /Non : n'ajoutez pas de seconde IA/);
});

test('paramètres du benchmark chargés depuis un fichier', async () => {
  const { writeFileSync } = await import('node:fs');
  const f = join(mkdtempSync(join(tmpdir(), 'rv-')), 'p.json');
  writeFileSync(f, JSON.stringify({ source: 'benchmark', version: '2027-01-15', profiles: { 'boucle-correction': { pAvoid: 0.5 } } }));
  const p = loadSecondOpinionParams(f);
  assert.equal(p.source, 'benchmark');
  assert.equal(p.profiles['boucle-correction'].pAvoid, 0.5);
  assert.equal(p.profiles['boucle-correction'].reviewCalls, 1, 'les champs non fournis gardent leur valeur par défaut');
  assert.equal(p.detection.minCycles, 3);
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
  await run(['--claude-dir', logs, '--codex-dir', '/nexiste', '--since', 'all', '--lang', 'fr', '--show-anonymous-stats'], { stdout: out, stderr: err, env: {}, home, now: '2026-12-01T00:00:00Z' });
  assert.match(out.text, /Recommandations appliquées détectées : second-opinion/);
  assert.match(out.text, /Boucles de correction par session/);
  assert.match(err.text, /"reco_applied": true/);
  assert.match(err.text, /"council_waitlist_shown": false/);
  assert.match(err.text, /"so_applied": true/);
  assert.match(err.text, /"loops_trend": "stable"/);
  assert.match(out.text, /Erreurs d’outils par tâche/);
});

test('signaux de résultat : erreurs d’outils et fichiers hachés (Claude Code), code de sortie (Codex)', async () => {
  const claude = await import('../src/adapters/claude-code.js');
  const codex = await import('../src/adapters/codex.js');
  const usage = { input_tokens: 5, output_tokens: 50, cache_read_input_tokens: 100 };
  const asst = (id, blocks) => ({ type: 'assistant', sessionId: 's', requestId: id, timestamp: `2026-11-01T10:00:0${id}Z`, message: { id: `m${id}`, model: 'claude-sonnet-5-5', usage, content: blocks } });
  const result = (toolId, isError) => ({ type: 'user', sessionId: 's', message: { content: [{ type: 'tool_result', tool_use_id: toolId, is_error: isError, content: 'sortie secrète' }] } });
  const entries = [
    { type: 'user', sessionId: 's', message: { content: 'corrige le bug' } },
    asst(1, [{ type: 'tool_use', id: 't1', name: 'Edit', input: { file_path: '/home/moi/secret/app.ts' } }]), result('t1', false),
    asst(2, [{ type: 'tool_use', id: 't2', name: 'Bash', input: { command: 'npm test' } }]), result('t2', true),
    asst(3, [{ type: 'tool_use', id: 't3', name: 'Edit', input: { file_path: '/home/moi/secret/app.ts' } }]), result('t3', false),
    asst(4, [{ type: 'tool_use', id: 't4', name: 'Bash', input: { command: 'npm test' } }]), result('t4', true),
    asst(5, [{ type: 'tool_use', id: 't5', name: 'Edit', input: { file_path: '/home/moi/secret/app.ts' } }]), result('t5', false),
  ];
  const calls = await claude.parseEntries(entries);
  assert.equal(calls.reduce((n, c) => n + c.toolErrors, 0), 2);
  assert.equal(calls[0].files[0], calls[2].files[0]);
  const json = JSON.stringify(calls);
  assert.ok(!json.includes('secret') && !json.includes('npm test'), 'ni chemin, ni commande, ni sortie conservés');
  // 2 corrections ratées sur le même fichier suffisent à classer la tâche en boucle de correction.
  const res = analyze(calls, prices);
  const [task] = buildTasks(res.calls);
  assert.equal(task.cycles, 2);
  assert.equal(task.sameFileCycles, 2);
  assert.equal(task.toolErrors, 2);
  assert.equal(profileOf(task), 'boucle-correction');

  const cx = await codex.parseEntries([
    { type: 'turn_context', payload: { model: 'gpt-5-codex' } },
    { type: 'response_item', payload: { type: 'function_call', name: 'shell' } },
    { type: 'event_msg', payload: { type: 'token_count', info: { total_token_usage: { total_tokens: 10 }, last_token_usage: { input_tokens: 5, output_tokens: 5 } } } },
    { type: 'response_item', payload: { type: 'function_call_output', output: JSON.stringify({ output: 'FAIL secret', metadata: { exit_code: 1 } }) } },
  ]);
  assert.equal(cx[0].toolErrors, 1);
  assert.ok(!JSON.stringify(cx).includes('secret'));
});
