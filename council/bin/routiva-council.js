#!/usr/bin/env node
// Routiva Council — prototype expérimental (non publié).
//   routiva-council check                         clés présentes, accès réseau aux fournisseurs
//   routiva-council models <fournisseur>          modèles proposés par un fournisseur (via sa clé)
//   routiva-council ask "question" [--mode quick|cross|council|debate] [--trace]
//   routiva-council bench --config bench/config.json [--limit N] [--types math,data,code,fact] [--dry-run]
//   routiva-council report <résultats.jsonl> --config bench/config.json
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadTasks, runBench } from '../src/bench.js';
import { council, crossReview, solve } from '../src/modes.js';
import { MockClient, OpenAICompatClient, PROVIDERS, Registry, parseModelRef } from '../src/providers.js';
import { renderReport } from '../src/report.js';
import { decisionRule, renderDecision } from '../src/recommend.js';
import { makeSimulator } from '../src/simulate.js';
import { hasNetIsolation } from '../src/sandbox.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const cmd = argv[0];
const opt = (name, def) => {
  const i = argv.indexOf(`--${name}`);
  return i < 0 ? def : argv[i + 1];
};
const flag = (name) => argv.includes(`--${name}`);

function liveRegistry(cfg = {}) {
  const cacheDir = join(ROOT, 'results', 'cache');
  const clients = {};
  for (const p of Object.keys(PROVIDERS)) clients[p] = new OpenAICompatClient({ provider: p, cacheDir });
  return new Registry(clients, cfg.modelParams || {});
}

async function main() {
  if (cmd === 'check') {
    console.log(`Isolation réseau du code exécuté : ${hasNetIsolation() ? 'oui (unshare)' : 'NON — lancer dans un conteneur jetable'}`);
    for (const [p, c] of Object.entries(PROVIDERS)) {
      const has = Boolean(process.env[c.keyEnv]);
      let net = '?';
      try {
        const r = await fetch(`${c.baseUrl}/models`, { headers: has ? { authorization: `Bearer ${process.env[c.keyEnv]}` } : {} });
        net = `HTTP ${r.status}`;
      } catch (e) {
        net = `injoignable (${e.cause?.code || e.message})`;
      }
      console.log(`${p.padEnd(11)} clé ${c.keyEnv} : ${has ? 'présente' : 'absente'} — réseau : ${net}`);
    }
    return;
  }
  if (cmd === 'models') {
    const p = argv[1];
    const c = PROVIDERS[p];
    if (!c) throw new Error(`Fournisseur inconnu. Choix : ${Object.keys(PROVIDERS).join(', ')}`);
    const r = await fetch(`${c.baseUrl}/models`, { headers: { authorization: `Bearer ${process.env[c.keyEnv]}` } });
    const data = await r.json();
    for (const m of data.data || []) console.log(`${p}:${m.id}`);
    return;
  }
  if (cmd === 'ask') {
    const question = argv[1];
    const cfg = JSON.parse(readFileSync(opt('config', join(ROOT, 'bench', 'config.json')), 'utf8'));
    const reg = liveRegistry(cfg);
    const task = { id: 'ask', type: 'fact', prompt: question };
    const P = cfg.participants.map(parseModelRef);
    const arbiter = parseModelRef(cfg.arbiter);
    const mode = opt('mode', 'council');
    let out;
    if (mode === 'quick') out = { text: (await solve(reg, task, P[0])).text };
    else {
      const indep = mode === 'cross' ? [await solve(reg, task, P[0])] : await Promise.all(P.map((m) => solve(reg, task, m)));
      out =
        mode === 'cross'
          ? await crossReview(reg, task, { first: indep[0], reviewer: P[1], arbiter })
          : await council(reg, task, { participants: P, arbiter, independents: indep, rounds: mode === 'debate' ? 3 : 1 });
    }
    console.log(out.text);
    if (flag('trace')) console.log('\n--- Déroulé ---\n' + JSON.stringify(out.trace, null, 2));
    const tok = reg.log.reduce((s, c) => s + (c.usage?.input || 0) + (c.usage?.output || 0), 0);
    console.log(`\n[${reg.log.length} appels, ${tok} tokens — constaté]`);
    return;
  }
  if (cmd === 'bench') {
    const cfgPath = opt('config', join(ROOT, 'bench', 'config.json'));
    const cfg = JSON.parse(readFileSync(cfgPath, 'utf8'));
    const types = opt('types', 'math,data,code,fact').split(',');
    let tasks = loadTasks(cfg.tasks.map((t) => join(ROOT, t))).filter((t) => types.includes(t.type));
    const limit = Number(opt('limit', 0));
    if (limit) {
      // échantillon équilibré par type, ordre fixe
      const byType = types.map((ty) => tasks.filter((t) => t.type === ty).slice(0, limit));
      tasks = byType.flat();
    }
    if (opt('reps')) cfg.reps = Number(opt('reps'));
    const dry = flag('dry-run');
    let reg;
    if (dry) {
      const participants = cfg.participants.map((_, i) => `mock:m${i}`);
      const skills = Object.fromEntries(participants.map((id, i) => [id, [0.65, 0.55, 0.45][i] ?? 0.5]));
      const mockCfg = { participants, arbiter: 'mock:arb', selfConsistency: cfg.selfConsistency && { ...cfg.selfConsistency, model: 'mock:m0' } };
      const sim = makeSimulator(tasks, skills);
      reg = new Registry({ mock: new MockClient(sim) });
      Object.assign(cfg, mockCfg);
    } else {
      reg = liveRegistry(cfg);
      const missing = [...new Set([...cfg.participants, cfg.arbiter].map((id) => parseModelRef(id).provider))].filter((p) => !reg.clients[p].available);
      if (missing.length) throw new Error(`Clés manquantes pour : ${missing.join(', ')} (voir README, « Clés API »)`);
    }
    mkdirSync(join(ROOT, 'results'), { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const outPath = join(ROOT, 'results', `${dry ? 'SIMULE-' : ''}run-${stamp}.jsonl`);
    console.error(`${tasks.length} tâches × ${cfg.reps} rép. → ${outPath}`);
    let rows;
    try {
      rows = await runBench(reg, tasks, cfg, {
        outPath,
        onProgress: (p) => console.error(`${p.ok ? '✓' : '✗'} ${p.task} rép.${p.rep}${p.error ? ' : ' + p.error.slice(0, 160) : ''}`),
      });
    } catch (e) {
      if (!e.quotaExhausted) throw e;
      console.error(`Arrêt : ${e.message}. Relancer la même commande plus tard reprend là où le lot s'est arrêté (cache).`);
      rows = readFileSync(outPath, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
    }
    const rule = decisionRule(rows, cfg.participants[0]);
    const md = renderReport(rows, cfg, { simulated: dry }) + '\n\n' + renderDecision(rule);
    writeFileSync(outPath.replace(/\.jsonl$/, '.md'), md);
    writeFileSync(outPath.replace(/\.jsonl$/, '-regle.json'), JSON.stringify({ simule: dry, reference: cfg.participants[0], date: new Date().toISOString(), regle: rule }, null, 2));
    console.log(md);
    return;
  }
  if (cmd === 'report') {
    const rows = readFileSync(argv[1], 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
    const cfg = JSON.parse(readFileSync(opt('config', join(ROOT, 'bench', 'config.json')), 'utf8'));
    console.log(renderReport(rows, cfg) + '\n\n' + renderDecision(decisionRule(rows, cfg.participants[0])));
    return;
  }
  console.log(readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(1, 8).map((l) => l.replace(/^\/\/ ?/, '')).join('\n'));
}

main().catch((e) => {
  console.error(`Erreur : ${e.message}`);
  process.exit(1);
});
