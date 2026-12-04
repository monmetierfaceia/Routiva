// Première exécution par un inconnu : chaque cas « rien à analyser » dit pourquoi et quoi faire.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, utimesSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { run } from '../src/cli.js';

const sink = () => {
  const s = { text: '', write: (x) => ((s.text += x), true) };
  return s;
};
const tmp = () => mkdtempSync(join(tmpdir(), 'rv-'));
const env = { LANG: 'en_US.UTF-8' };

test('aucun journal : où Routiva a cherché, et comment lui indiquer un dossier', async () => {
  const out = sink();
  const err = sink();
  assert.equal(await run(['--claude-dir', '/nexiste', '--codex-dir', '/nexiste'], { stdout: out, stderr: err, env, home: tmp() }), 0);
  assert.match(out.text, /No Claude Code or Codex logs found/);
  assert.match(out.text, /- Claude Code: \/nexiste/);
  assert.match(out.text, /--claude-dir <folder>/);
  assert.equal(err.text, '', 'pas d’invitation au signal anonyme sans rapport');
});

test('journaux trop anciens : propose --since all', async () => {
  const dir = tmp();
  mkdirSync(join(dir, 'projects', 'p'), { recursive: true });
  const f = join(dir, 'projects', 'p', 's.jsonl');
  writeFileSync(f, readFileSync(fileURLToPath(new URL('./fixtures/claude/projects/-home-dev-app/11111111-2222-3333-4444-555555555555.jsonl', import.meta.url))));
  utimesSync(f, new Date('2025-01-01'), new Date('2025-01-01'));
  const out = sink();
  await run(['--claude-dir', dir, '--codex-dir', '/nexiste', '--since', '7d'], { stdout: out, stderr: sink(), env, home: tmp() });
  assert.match(out.text, /none from the period analyzed \(--since 7d\)/);
  assert.match(out.text, /--since all/);
});

test('journaux illisibles : invite à signaler un changement de format', async () => {
  const dir = tmp();
  mkdirSync(join(dir, 'projects', 'p'), { recursive: true });
  writeFileSync(join(dir, 'projects', 'p', 's.jsonl'), '{"type":"inconnu"}\n');
  const out = sink();
  await run(['--claude-dir', dir, '--codex-dir', '/nexiste', '--since', 'all', '--lang', 'fr'], { stdout: out, stderr: sink(), env, home: tmp() });
  assert.match(out.text, /aucun appel de modèle reconnu/);
  assert.match(out.text, /github\.com\/monmetierfaceia\/Routiva\/issues/);
});

test('peu d’appels : le rapport prévient que les chiffres sont fragiles', async () => {
  const dir = tmp();
  mkdirSync(join(dir, 'projects', 'p'), { recursive: true });
  const src = readFileSync(fileURLToPath(new URL('./fixtures/claude/projects/-home-dev-app/11111111-2222-3333-4444-555555555555.jsonl', import.meta.url)), 'utf8');
  writeFileSync(join(dir, 'projects', 'p', 's.jsonl'), src.split('\n').slice(0, 8).join('\n') + '\n');
  const out = sink();
  await run(['--claude-dir', dir, '--codex-dir', '/nexiste', '--since', 'all'], { stdout: out, stderr: sink(), env, home: tmp() });
  assert.match(out.text, /Only \d+ calls analyzed: the figures below are fragile/);
});

test('invitation au signal anonyme : rien n’est envoyé automatiquement', async () => {
  const err = sink();
  const fx = (p) => fileURLToPath(new URL(`./fixtures/${p}`, import.meta.url));
  await run(['--claude-dir', fx('claude'), '--codex-dir', fx('codex'), '--since', 'all'], { stdout: sink(), stderr: err, env, home: tmp() });
  assert.match(err.text, /Nothing is sent automatically/);
});
