import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { run } from '../src/cli.js';
import { detectLang } from '../src/i18n.js';

const fx = (p) => fileURLToPath(new URL(`./fixtures/${p}`, import.meta.url));
const sink = () => {
  const s = { text: '', write: (x) => ((s.text += x), true) };
  return s;
};
const base = ['--claude-dir', fx('claude'), '--codex-dir', fx('codex'), '--since', 'all'];
const tmp = () => mkdtempSync(join(tmpdir(), 'rv-'));

test('langue : anglais par défaut, français détecté, --lang prioritaire', () => {
  assert.equal(detectLang({ LANG: 'en_US.UTF-8' }), 'en');
  assert.equal(detectLang({ LANG: 'C.UTF-8' }), 'en');
  assert.equal(detectLang({ LANG: 'fr_FR.UTF-8' }), 'fr');
  assert.equal(detectLang({ LC_ALL: 'fr_CA.UTF-8', LANG: 'en_US.UTF-8' }), 'fr');
  assert.equal(detectLang({ ROUTIVA_LANG: 'en', LANG: 'fr_FR.UTF-8' }), 'en');
  assert.equal(detectLang({ LANG: 'fr_FR.UTF-8' }, 'en'), 'en');
  assert.equal(detectLang({ LANG: 'en_US.UTF-8' }, 'FR'), 'fr');
  assert.throws(() => detectLang({}, 'de'), /--lang/);
});

test('rapport en anglais : titres, étiquettes, aucun reste de français', async () => {
  const out = sink();
  const err = sink();
  assert.equal(await run([...base, '--billing', 'claude-code=subscription'], { stdout: out, stderr: err, env: { LANG: 'en_US.UTF-8' }, home: tmp() }), 0);
  const t = out.text;
  for (const h of ['## Where your budget goes', '## Main causes and what to change', '## Would a second AI be worth its cost?', '## Subscription or API?', '## Method and assumptions']) assert.ok(t.includes(h), h);
  assert.match(t, /\[covered by subscription\]/);
  assert.match(t, /\[simulated\]/);
  assert.match(t, /\[unproven hypothesis\]/);
  // Chaque montant porte une étiquette anglaise.
  for (const line of t.split('\n').filter((l) => l.startsWith('- ') && l.includes('$'))) {
    assert.match(line, /\[(estimated|covered by subscription|simulated|measured|exact)\]|unverified prices/, line);
  }
  // Pas de phrase française oubliée (mots fréquents du rapport français).
  for (const fr of [' de la ', 'Constat', 'À faire', 'Fiabilité', 'appels de', ' sur ', 'observé', 'estimé', 'Pour le reste']) assert.ok(!t.includes(fr), `reste de français : « ${fr} »`);
  assert.match(err.text, /Help us count real uses with --share-anonymous-stats/);
});

test('configuration en anglais : explorer.md et README.md ; détection de la reco appliquée', async () => {
  const dir = join(tmp(), 'cfg');
  const err = sink();
  await run([...base, '--config', dir], { stdout: sink(), stderr: err, env: { LANG: 'en_US.UTF-8' }, home: tmp() });
  assert.match(readFileSync(join(dir, 'claude-code/agents/explorer.md'), 'utf8'), /name: explorer\n[\s\S]*model: haiku/);
  assert.ok(existsSync(join(dir, 'README.md')));
  assert.ok(!existsSync(join(dir, 'LISEZMOI.md')));
  assert.match(readFileSync(join(dir, 'codex/config.toml'), 'utf8'), /\[profiles\.deep\]/);
  assert.match(err.text, /read README\.md before applying it/);
});

test('système en français : rapport français sans option', async () => {
  const out = sink();
  await run(base, { stdout: out, stderr: sink(), env: { LANG: 'fr_FR.UTF-8' }, home: tmp() });
  assert.match(out.text, /## Où part votre budget/);
});

test('aide en anglais par défaut', async () => {
  const out = sink();
  await run(['--help'], { stdout: out, stderr: sink(), env: { LANG: 'en_US.UTF-8' } });
  assert.match(out.text, /--lang <en\|fr>/);
  assert.match(out.text, /How you pay/);
});
