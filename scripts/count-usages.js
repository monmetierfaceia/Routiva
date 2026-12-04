#!/usr/bin/env node
// Compte les utilisations qualifiées à partir des signaux partagés en tickets GitHub
// (repérés par leur marqueur, avec ou sans l'étiquette usage-signal : un visiteur ne peut pas
// poser d'étiquette lui-même tant que le modèle de ticket n'est pas sur main). Lecture seule, API publique de GitHub ; GITHUB_TOKEN facultatif
// (limite de 60 requêtes/heure sans jeton).
// Exclus : signaux internes, tickets de l'équipe (propriétaire, membres, collaborateurs),
// tickets étiquetés « invalid » (doublons, spam).
// Usage : node scripts/count-usages.js [--json] [--repo owner/name] [--from-file tickets.json]
// --from-file : liste de tickets déjà téléchargée, par exemple avec
//   gh api "repos/monmetierfaceia/Routiva/issues?state=all&per_page=100" > tickets.json
import { readFileSync } from 'node:fs';
import { parseSignal, SIGNAL_REPO, SIGNAL_MARKER } from '../src/telemetry.js';
import { computeKpis } from '../src/metrics.js';

const TEAM = new Set(['OWNER', 'MEMBER', 'COLLABORATOR']);

export async function fetchSignals({ repo = SIGNAL_REPO, token = process.env.GITHUB_TOKEN, fetchImpl = globalThis.fetch } = {}) {
  const headers = { accept: 'application/vnd.github+json', 'user-agent': 'routiva-usage-counter' };
  if (token) headers.authorization = `Bearer ${token}`;
  const events = [];
  let skipped = { team: 0, invalid: 0, unreadable: 0 };
  for (let page = 1; page < 100; page++) {
    const r = await fetchImpl(`https://api.github.com/repos/${repo}/issues?state=all&per_page=100&page=${page}`, { headers });
    if (!r.ok) throw new Error(`GitHub HTTP ${r.status}`);
    const list = await r.json();
    for (const it of list) {
      if (it.pull_request || !(it.body || '').includes(SIGNAL_MARKER)) continue;
      if ((it.labels || []).some((l) => (l.name || l) === 'invalid')) { skipped.invalid += 1; continue; }
      if (TEAM.has(it.author_association)) { skipped.team += 1; continue; }
      const s = parseSignal(it.body);
      if (!s) { skipped.unreadable += 1; continue; }
      events.push({ ...s, received_at: it.created_at });
    }
    if (list.length < 100) break;
  }
  return { events, skipped };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2);
  const repo = args.includes('--repo') ? args[args.indexOf('--repo') + 1] : SIGNAL_REPO;
  const file = args.includes('--from-file') ? args[args.indexOf('--from-file') + 1] : null;
  const fetchImpl = file ? async () => ({ ok: true, json: async () => JSON.parse(readFileSync(file, 'utf8')) }) : undefined;
  const { events, skipped } = await fetchSignals({ repo, fetchImpl });
  const k = computeKpis(events);
  if (args.includes('--json')) console.log(JSON.stringify({ repo, signals: events.length, skipped, ...k }, null, 2));
  else {
    console.log(`Signaux lus : ${events.length} (exclus : équipe ${skipped.team}, invalides ${skipped.invalid}, illisibles ${skipped.unreadable}, internes ${k.internalExcluded})`);
    console.log(`Utilisations qualifiées : ${k.qualifiedUsages} (objectif 1 000), installations qualifiées : ${k.qualifiedInstalls}, revenues : ${k.returningInstalls}`);
    const c = k.stopCriterion;
    console.log(`Critère d'arrêt (100 premières installations) : ${c.installsFollowed} suivies, ${c.pctApplied ?? '—'} % appliquent une reco (≥ 20 %), ${c.pctBackDay7 ?? '—'} % reviennent à J+7 (≥ 25 %) → ${c.met ? 'atteint' : 'pas encore atteint'}`);
  }
}
