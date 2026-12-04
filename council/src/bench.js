// Exécution du benchmark. Plan apparié : pour chaque tâche et chaque répétition, les MÊMES réponses
// indépendantes alimentent « modèle seul », « vote » et « council ». La différence mesurée entre
// vote et council isole donc l'apport de la critique + de l'arbitrage.
import { appendFileSync, readFileSync } from 'node:fs';
import { grade } from './grade.js';
import { council, crossReview, evidenceFails, selfCheck, solve, unanimous, vote } from './modes.js';
import { parseModelRef } from './providers.js';

export function loadTasks(paths) {
  return paths.flatMap((p) =>
    readFileSync(p, 'utf8')
      .split('\n')
      .filter((l) => l.trim())
      .map((l) => JSON.parse(l)),
  );
}

// latencyMs = somme des durées d'appel ; wallMs = durée réelle si les appels d'une même étape
// (ex. les 3 réponses indépendantes, les 3 critiques) partent en parallèle : somme des maxima par étape.
function usageOf(log, from, to) {
  const calls = log.slice(from, to);
  const sum = (k) => calls.reduce((s, c) => s + (c.usage?.[k] || 0), 0);
  const steps = new Map();
  for (const c of calls) steps.set(c.step, Math.max(steps.get(c.step) || 0, c.latencyMs || 0));
  const wallMs = [...steps.values()].reduce((s, x) => s + x, 0);
  return { calls: calls.length, input: sum('input'), output: sum('output'), latencyMs: calls.reduce((s, c) => s + (c.latencyMs || 0), 0), wallMs };
}
const ZERO = { calls: 0, input: 0, output: 0, latencyMs: 0, wallMs: 0 };
const add = (...us) => us.reduce((t, u) => ({ calls: t.calls + u.calls, input: t.input + u.input, output: t.output + u.output, latencyMs: t.latencyMs + u.latencyMs, wallMs: t.wallMs + u.wallMs }), ZERO);
// Étapes parallèles : mêmes compteurs, mais durée réelle = la plus longue.
const par = (...us) => ({ ...add(...us), wallMs: Math.max(0, ...us.map((u) => u.wallMs)) });

// Une tâche × une répétition → une ligne par bras (arm).
export async function runOne(reg, task, rep, cfg) {
  const P = cfg.participants.map(parseModelRef);
  const arbiter = parseModelRef(cfg.arbiter);
  const key = `rep${rep}`;
  const rows = [];
  const log = reg.log;

  // 1. Travail indépendant
  const indep = [];
  const indepUse = [];
  for (const m of P) {
    const s = log.length;
    indep.push(await solve(reg, task, m, { cacheKey: key }));
    indepUse.push(usageOf(log, s, log.length));
  }
  const allIndep = par(...indepUse);
  for (let i = 0; i < P.length; i++) rows.push({ arm: `seul:${P[i].id}`, text: indep[i].text, use: indepUse[i] });

  // 2. Vote majoritaire sur les mêmes réponses (référence « ensembling »)
  rows.push({ arm: 'vote-modeles', text: vote(task, indep, `${task.id}:${rep}`).text, use: allIndep });

  // 2 bis. Une seule IA + vérification système : si ses propres tests d'exemple ou son script de calcul
  // échouent, le MÊME modèle reçoit le résultat et corrige une fois. Aucune deuxième IA.
  if (cfg.singleWithCheck !== false) {
    const s = log.length;
    const fixed = await selfCheck(reg, task, P[0], indep[0], { cacheKey: key });
    rows.push({ arm: `seul+verif:${P[0].id}`, text: fixed.text, use: add(indepUse[0], usageOf(log, s, log.length)), retried: fixed.retried });
  }

  // 3. Auto-cohérence : n tirages du modèle de référence (le 1er tirage est réutilisé)
  if (cfg.selfConsistency) {
    const sc = parseModelRef(cfg.selfConsistency.model);
    const idx = P.findIndex((m) => m.id === sc.id);
    const samples = idx >= 0 ? [indep[idx]] : [];
    const uses = idx >= 0 ? [indepUse[idx]] : [];
    while (samples.length < cfg.selfConsistency.n) {
      const s = log.length;
      samples.push(await solve(reg, task, sc, { cacheKey: `${key}:sc${samples.length}` }));
      uses.push(usageOf(log, s, log.length));
    }
    const use = par(...uses);
    rows.push({ arm: `auto-coherence${cfg.selfConsistency.n}:${sc.id}`, text: vote(task, samples, `sc:${task.id}:${rep}`).text, use });
  }

  // 4. Cross review : auteur = participant n°1, relecteur = n°2, arbitre = arbitre désigné
  if (cfg.crossReview !== false) {
    const s = log.length;
    const cr = await crossReview(reg, task, { first: indep[0], reviewer: P[1], arbiter, cacheKey: key });
    const crExtra = usageOf(log, s, log.length);
    rows.push({ arm: 'cross-review', text: cr.text, use: add(indepUse[0], crExtra) });

    // 4 bis. Escalade (pré-enregistrée, amendement 6) : une IA ; si la vérification système de SA réponse
    // échoue, on passe à la relecture croisée ; sinon on garde la réponse de l'IA seule.
    const fails = evidenceFails(task, indep[0]);
    rows.push({ arm: 'escalade', text: fails ? cr.text : indep[0].text, use: fails ? add(indepUse[0], crExtra) : indepUse[0], escalated: fails });
  }

  // 5. Council (1 tour) et sa variante adaptative (débat seulement en cas de désaccord)
  const s = log.length;
  const co = await council(reg, task, { participants: P, arbiter, independents: indep, rounds: 1, seed: rep, cacheKey: key });
  const coUse = add(allIndep, usageOf(log, s, log.length));
  rows.push({ arm: 'council', text: co.text, use: coUse });
  const agree = unanimous(task, indep);
  rows.push({ arm: 'council-adaptatif', text: agree ? indep[0].text : co.text, use: agree ? allIndep : coUse, unanimous: agree });

  // 5 bis. Ablation : même council SANS les vérifications exécutées par le système
  // (sépare l'apport du débat de celui de l'outil de vérification).
  if (cfg.ablationNoEvidence) {
    const s3 = log.length;
    const nv = await council(reg, task, { participants: P, arbiter, independents: indep, rounds: 1, seed: rep, cacheKey: `${key}:nv`, useEvidence: false });
    rows.push({ arm: 'council-sans-verif', text: nv.text, use: add(allIndep, usageOf(log, s3, log.length)) });
  }

  // 6. Deep debate (optionnel, coûteux) : plusieurs tours avec arrêt anticipé sur convergence
  if (cfg.deepDebateRounds > 1) {
    const s2 = log.length;
    const dd = await council(reg, task, { participants: P, arbiter, independents: indep, rounds: cfg.deepDebateRounds, seed: rep, cacheKey: `${key}:dd` });
    rows.push({ arm: `deep-debate${cfg.deepDebateRounds}`, text: dd.text, use: add(allIndep, usageOf(log, s2, log.length)) });
  }

  // Notation automatique (vérité terrain + tests cachés), jamais par un modèle.
  const out = [];
  for (const r of rows) {
    const g = await grade(task, r.text);
    out.push({ task: task.id, type: task.type, rep, arm: r.arm, correct: g.correct, detail: g.detail, ...r.use, ...(r.unanimous != null ? { unanimous: r.unanimous } : {}), ...(r.retried != null ? { retried: r.retried } : {}), ...(r.escalated != null ? { escalated: r.escalated } : {}) });
  }
  return out;
}

export async function runBench(reg, tasks, cfg, { outPath, onProgress = () => {} } = {}) {
  const all = [];
  for (let rep = 0; rep < cfg.reps; rep++) {
    for (const task of tasks) {
      try {
        const rows = await runOne(reg, task, rep, cfg);
        for (const r of rows) {
          all.push(r);
          if (outPath) appendFileSync(outPath, JSON.stringify(r) + '\n');
        }
        onProgress({ task: task.id, rep, ok: true });
      } catch (e) {
        const err = { task: task.id, rep, error: String(e.message || e).slice(0, 300) };
        if (outPath) appendFileSync(outPath, JSON.stringify(err) + '\n');
        onProgress({ ...err, ok: false });
        if (cfg.stopOnError || e.quotaExhausted) throw e;
      }
    }
  }
  return all;
}
