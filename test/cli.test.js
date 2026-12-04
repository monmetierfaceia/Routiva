import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, existsSync, cpSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { run, parseSince } from '../src/cli.js';
import { buildPayload, sendPayload, rangeBucket, isInternal } from '../src/telemetry.js';
import { analyze } from '../src/analyze.js';
import { loadPrices } from '../src/pricing.js';

const fx = (p) => fileURLToPath(new URL(`./fixtures/${p}`, import.meta.url));
const sink = () => {
  const s = { text: '', write: (x) => ((s.text += x), true) };
  return s;
};
const base = ['--claude-dir', fx('claude'), '--codex-dir', fx('codex'), '--since', 'all', '--lang', 'fr'];

test('rapport complet : chaque montant est étiqueté', async () => {
  const out = sink();
  const err = sink();
  const home = mkdtempSync(join(tmpdir(), 'rv-'));
  assert.equal(await run([...base, '--billing', 'claude-code=abonnement'], { stdout: out, stderr: err, env: {}, home }), 0);
  assert.match(out.text, /\[couvert par abonnement\]/);
  assert.match(out.text, /\[simulé\]/);
  assert.match(out.text, /## Les causes principales et quoi changer/);
  assert.match(out.text, /## Forfait ou API \?/);
  assert.match(out.text, /## Méthode et hypothèses/);
  // Chaque ligne contenant un montant total porte une étiquette entre crochets.
  for (const line of out.text.split('\n').filter((l) => l.startsWith('- ') && l.includes('$'))) {
    assert.match(line, /\[(estimé|couvert par abonnement|simulé|constaté|exact)\]|tarifs non vérifiés/, line);
  }
  assert.ok(!existsSync(join(home, '.routiva')), 'sans opt-in, rien n’est écrit dans ~/.routiva');
});

test('JSON + configuration générée', async () => {
  const out = sink();
  const dir = mkdtempSync(join(tmpdir(), 'rv-cfg-'));
  const home = mkdtempSync(join(tmpdir(), 'rv-'));
  await run([...base, '--json', '--config', dir], { stdout: out, stderr: sink(), env: {}, home });
  const data = JSON.parse(out.text);
  assert.equal(data.callCount, 28);
  assert.equal(data.calls, undefined, 'le détail des appels ne sort pas en JSON');
  assert.equal(data.natures.simulated, 'simule');
  assert.ok(JSON.parse(readFileSync(join(dir, 'claude-code/settings.json'), 'utf8')).model);
  assert.match(readFileSync(join(dir, 'claude-code/agents/explorateur.md'), 'utf8'), /model: haiku/);
  assert.ok(existsSync(join(dir, 'codex/config.toml')));
  assert.ok(data.diagnostics.length <= 3, 'au plus 3 causes');
  assert.ok(data.plans.providers.length >= 1);
  const state = JSON.parse(readFileSync(join(home, '.routiva/state.json'), 'utf8'));
  assert.deepEqual(state.configs[0].recommendations.sort(), ['claude-model-sonnet', 'claude-subagent-explorateur', 'codex-profiles']);
});

test('suivi : reco appliquée détectée, avant/après automatique à J+7, signal anonyme', async () => {
  const home = mkdtempSync(join(tmpdir(), 'rv-'));
  const claudeHome = mkdtempSync(join(tmpdir(), 'rv-claude-'));
  // Copie des journaux synthétiques + configuration « appliquée » par l'utilisateur.
  cpSync(fx('claude'), claudeHome, { recursive: true });
  mkdirSync(join(claudeHome, 'agents'));
  writeFileSync(join(claudeHome, 'agents/explorateur.md'), '---\nmodel: haiku\n---\n');
  mkdirSync(join(home, '.routiva'));
  writeFileSync(join(home, '.routiva/state.json'), JSON.stringify({ configs: [{ at: '2026-11-29T00:00:00Z', recommendations: ['claude-subagent-explorateur', 'claude-model-opusplan'] }] }));
  const out = sink();
  const err = sink();
  await run(['--claude-dir', claudeHome, '--codex-dir', fx('codex'), '--since', 'all', '--lang', 'fr', '--show-anonymous-stats'], { stdout: out, stderr: err, env: {}, home, now: '2026-12-08T10:00:00Z' });
  assert.match(out.text, /Recommandations appliquées détectées : claude-subagent-explorateur\./);
  assert.match(out.text, /Avant \/ après le 2026-11-29/);
  assert.match(err.text, /"reco_applied": true/);
  assert.match(err.text, /"compare_run": true/);
});

test('abonnement : aucun montant en dollars sur la simulation', async () => {
  const out = sink();
  await run([...base, '--billing', 'abonnement'], { stdout: out, stderr: sink(), env: {}, home: mkdtempSync(join(tmpdir(), 'rv-')) });
  const section = out.text.split('## Forfait ou API')[0];
  for (const line of section.split('\n').filter((l) => l.includes('[simulé]'))) assert.doesNotMatch(line, /\$/, line);
  assert.match(out.text, /quota préservé/);
});

test('avant/après dans le rapport', async () => {
  const out = sink();
  await run([...base, '--compare-at', '2026-11-30'], { stdout: out, stderr: sink(), env: {}, home: mkdtempSync(join(tmpdir(), 'rv-')) });
  assert.match(out.text, /Avant \/ après le 2026-11-30/);
  assert.match(out.text, /n'est pas significative/);
});

test('aucun journal : message clair, pas de plantage', async () => {
  const out = sink();
  const err = sink();
  await run(['--claude-dir', '/nexiste', '--codex-dir', '/nexiste', '--lang', 'fr'], { stdout: out, stderr: err, env: {}, home: mkdtempSync(join(tmpdir(), 'rv-')) });
  assert.match(out.text, /Aucun journal Claude Code ou Codex trouvé/);
  assert.match(out.text, /--claude-dir <dossier>/);
});

test('--since', () => {
  assert.equal(parseSince('all'), 0);
  assert.equal(parseSince('7d', 10 * 86400e3), 3 * 86400e3);
  assert.throws(() => parseSince('hier'));
});

test('télémétrie : opt-in, tranches uniquement, interne détecté, rien envoyé sans URL', async () => {
  const res = analyze([], loadPrices());
  const p = buildPayload(res, { version: '0.1.0', env: { CI: 'true' }, id: '00000000-0000-4000-8000-000000000000' });
  assert.equal(p.internal, true);
  assert.equal(p.calls_bucket, '<20');
  assert.deepEqual(Object.keys(p).filter((k) => /project|path|cwd|model|prompt/.test(k)), [], 'aucun champ identifiant');
  assert.ok(!Object.values(p).some((v) => typeof v === 'string' && v.includes('/')), 'aucun chemin');
  assert.deepEqual(await sendPayload(p, { env: {} }), { sent: false, reason: 'aucun point de collecte configuré (ROUTIVA_TELEMETRY_URL)' });
  let body = null;
  const r = await sendPayload(p, { env: { ROUTIVA_TELEMETRY_URL: 'https://exemple.invalid/x' }, fetchImpl: async (u, o) => ((body = JSON.parse(o.body)), { ok: true, status: 201 }) });
  assert.equal(r.sent, true);
  assert.equal(body.install_id, p.install_id);
  assert.equal(rangeBucket(150, [20, 100, 500]), '100-500');
  assert.equal(isInternal({ ROUTIVA_INTERNAL: '1' }), true);
  assert.equal(isInternal({}), false);
});

test('--forget supprime ~/.routiva', async () => {
  const home = mkdtempSync(join(tmpdir(), 'rv-'));
  await run([...base, '--show-anonymous-stats'], { stdout: sink(), stderr: sink(), env: {}, home });
  assert.ok(existsSync(join(home, '.routiva/install-id')));
  await run(['--forget'], { stdout: sink(), stderr: sink(), env: {}, home });
  assert.ok(!existsSync(join(home, '.routiva')));
});
