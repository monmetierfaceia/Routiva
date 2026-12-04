import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { run } from '../src/cli.js';
import { issueUrl, parseSignal, SIGNAL_MARKER } from '../src/telemetry.js';
import { computeKpis } from '../src/metrics.js';
import { fetchSignals } from '../scripts/count-usages.js';

const fx = (p) => fileURLToPath(new URL(`./fixtures/${p}`, import.meta.url));
const sink = () => {
  const s = { text: '', write: (x) => ((s.text += x), true) };
  return s;
};
const ID = '0f8e7d6c-1111-4222-8333-944455556666';
const sig = (o = {}) => ({ schema: 1, event: 'audit_completed', install_id: ID, version: '0.1.0', report_delivered: true, meets_min_calls: true, internal: false, ...o });

test('sans point de collecte : rien n’est envoyé, lien de ticket GitHub pré-rempli et relisible', async () => {
  const err = sink();
  let called = false;
  await run(['--claude-dir', fx('claude'), '--codex-dir', fx('codex'), '--since', 'all', '--share-anonymous-stats'], { stdout: sink(), stderr: err, env: { LANG: 'en_US.UTF-8' }, home: mkdtempSync(join(tmpdir(), 'rv-')), fetchImpl: () => { called = true; } });
  assert.equal(called, false, 'aucune requête réseau');
  assert.match(err.text, /public and linked to your GitHub account/);
  const url = /https:\/\/github\.com\/monmetierfaceia\/Routiva\/issues\/new\?\S+/.exec(err.text)[0];
  const body = new URL(url).searchParams.get('body');
  const back = parseSignal(body);
  assert.ok(back && back.report_delivered === true);
  assert.ok(!body.includes('/home') && !body.includes('fixtures'), 'aucun chemin dans le ticket');
});

test('ticket : seuls les champs connus sont relus, le reste est ignoré', () => {
  const body = `${SIGNAL_MARKER}\n\`\`\`json\n${JSON.stringify(sig({ project: 'secret', internal: 'non' }))}\n\`\`\``;
  const s = parseSignal(body);
  assert.equal(s.project, undefined);
  assert.equal(s.internal, false);
  assert.equal(parseSignal('texte libre'), null);
  assert.equal(parseSignal(`${SIGNAL_MARKER}\n\`\`\`json\n{"schema":1}\n\`\`\``), null);
  assert.ok(issueUrl(sig()).length < 8000, 'URL acceptée par GitHub');
});

test('indicateurs : mêmes règles que les vues SQL (interne exclu, 1 par jour, retour J+7, reco appliquée)', () => {
  const k = computeKpis([
    { ...sig(), received_at: '2026-12-05T09:00:00Z' },
    { ...sig(), received_at: '2026-12-05T18:00:00Z' }, // même jour : une seule utilisation
    { ...sig({ reco_applied: true }), received_at: '2026-12-12T10:00:00Z' }, // J+7
    { ...sig({ install_id: 'aaaaaaaa-0000', internal: true }), received_at: '2026-12-05T09:00:00Z' },
    { ...sig({ install_id: 'bbbbbbbb-0000', meets_min_calls: false }), received_at: '2026-12-05T09:00:00Z' },
    { ...sig({ install_id: 'cccccccc-0000' }), received_at: '2026-12-06T09:00:00Z' },
  ]);
  assert.equal(k.qualifiedUsages, 3);
  assert.equal(k.qualifiedInstalls, 2);
  assert.equal(k.returningInstalls, 1);
  assert.equal(k.internalExcluded, 1);
  assert.equal(k.stopCriterion.pctApplied, 50);
  assert.equal(k.stopCriterion.pctBackDay7, 50);
  assert.equal(k.stopCriterion.met, false, 'il faut au moins 100 installations');
});

test('comptage GitHub : tickets de l’équipe et invalides exclus', async () => {
  const body = (o) => `${SIGNAL_MARKER}\n\`\`\`json\n${JSON.stringify(sig(o))}\n\`\`\``;
  const issues = [
    { body: body(), created_at: '2026-12-05T09:00:00Z', author_association: 'NONE', labels: [] },
    { body: body({ install_id: 'dddddddd-0000' }), created_at: '2026-12-05T09:00:00Z', author_association: 'OWNER', labels: [] },
    { body: body({ install_id: 'eeeeeeee-0000' }), created_at: '2026-12-05T09:00:00Z', author_association: 'NONE', labels: [{ name: 'invalid' }] },
    { body: `${SIGNAL_MARKER}\n\`\`\`json\n{}\n\`\`\``, created_at: '2026-12-05T09:00:00Z', author_association: 'NONE', labels: [] },
    { body: 'ticket ordinaire', created_at: '2026-12-05T09:00:00Z', author_association: 'NONE', labels: [] },
  ];
  const { events, skipped } = await fetchSignals({ token: '', fetchImpl: async () => ({ ok: true, json: async () => issues }) });
  assert.equal(events.length, 1);
  assert.deepEqual(skipped, { team: 1, invalid: 1, unreadable: 1 });
});
