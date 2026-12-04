// Les modes de collaboration. Chaque fonction renvoie { text, trace } ; `text` est la réponse finale
// (notée ensuite automatiquement), `trace` le déroulé consultable par l'utilisateur.
import { answerKey, extractFinal } from './answer.js';
import { arbiterMessages, critiqueMessages, retryMessages, reviewMessages, solveMessages } from './prompts.js';
import { evidenceFor } from './verify.js';

// Générateur pseudo-aléatoire reproductible (mulberry32) pour l'anonymisation et les égalités.
export function rng(seed) {
  let a = typeof seed === 'number' ? seed : [...String(seed)].reduce((h, c) => (Math.imul(h ^ c.charCodeAt(0), 2654435761) >>> 0), 7);
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function shuffle(arr, rand) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
const LABELS = 'ABCDEFGH';

// Étape « travail indépendant » : une réponse par modèle, sans voir les autres.
export async function solve(reg, task, model, { cacheKey = '', role = null, temperature = 0.7 } = {}) {
  const r = await reg.call(model, solveMessages(task, role), { cacheKey, temperature, step: 'solve' });
  return { model: model.id, text: r.text, evidence: await evidenceFor(task, r.text) };
}

// Nombre de tests d'exemple réussis, lu dans la vérification système (code seulement).
function visiblePassed(c) {
  const m = c.evidence && c.evidence.match(/(\d+)\/(\d+) réussis/);
  return m ? Number(m[1]) : -1;
}

// Référence « vote » : majorité simple sur la réponse finale (math, fact) ;
// pour le code, sélection du candidat qui réussit le plus de tests d'exemple (référence non-LLM forte).
export function vote(task, cands, seed = 0) {
  const rand = rng(`vote:${seed}`);
  if (task.type === 'code') {
    const best = Math.max(...cands.map(visiblePassed));
    const top = cands.filter((c) => visiblePassed(c) === best);
    return { text: top[Math.floor(rand() * top.length)].text, trace: { rule: 'max-tests-exemple', best } };
  }
  const groups = new Map();
  for (const c of cands) {
    const k = answerKey(task, extractFinal(c.text));
    if (k == null) continue;
    groups.set(k, [...(groups.get(k) || []), c]);
  }
  if (!groups.size) return { text: cands[0].text, trace: { rule: 'aucune-réponse-lisible' } };
  const max = Math.max(...[...groups.values()].map((g) => g.length));
  const tied = [...groups.values()].filter((g) => g.length === max);
  const g = tied[Math.floor(rand() * tied.length)];
  return { text: g[0].text, trace: { rule: 'majorité', counts: [...groups].map(([k, v]) => [k, v.length]), tie: tied.length > 1 } };
}

export function unanimous(task, cands) {
  if (task.type === 'code') return cands.every((c) => /tests d'exemple : (\d+)\/\1 réussis/.test(c.evidence || ''));
  const keys = cands.map((c) => answerKey(task, extractFinal(c.text)));
  return keys[0] != null && keys.every((k) => k === keys[0]);
}

// La vérification système signale-t-elle un problème ? (tests d'exemple échoués, script incohérent ou absent)
export function evidenceFails(task, c) {
  if (!c.evidence) return false;
  if (task.type === 'code') return !/tests d'exemple : (\d+)\/\1 réussis/.test(c.evidence);
  if (task.type === 'math' || task.type === 'data') return !/cohérent avec/.test(c.evidence);
  return false;
}

// MODE 1 bis — UNE IA + VÉRIFICATION : une seule correction par le même modèle si la vérification échoue.
export async function selfCheck(reg, task, model, first, { cacheKey = '' } = {}) {
  if (!evidenceFails(task, first)) return { text: first.text, retried: false };
  const r = await reg.call(model, retryMessages(task, first), { cacheKey, step: 'retry' });
  return { text: r.text, retried: true };
}

// MODE 2 — CROSS REVIEW : A produit, B relit, C (arbitre) consolide.
export async function crossReview(reg, task, { first, reviewer, arbiter, cacheKey = '' }) {
  const cand = { label: 'A', text: first.text, evidence: first.evidence };
  const rev = await reg.call(reviewer, reviewMessages(task, cand), { cacheKey, step: 'review' });
  const revCand = { text: rev.text, evidence: await evidenceFor(task, rev.text) };
  const positions = [
    { label: 'A', text: first.text, evidence: first.evidence, count: 1 },
    { label: 'B', text: revCand.text, evidence: revCand.evidence, count: 1 },
  ];
  const arb = await reg.call(arbiter, arbiterMessages(task, positions, []), { cacheKey, step: 'arbiter', temperature: 0.2 });
  return { text: arb.text, trace: { first, review: revCand, arbiter: arb.text } };
}

// Regroupe les candidats identiques (même réponse finale) : l'arbitre voit des positions, pas des voix.
function toPositions(task, cands, rand) {
  const order = shuffle(cands, rand);
  if (task.type === 'code') return order.map((c, i) => ({ label: LABELS[i], text: c.text, evidence: c.evidence, count: 1 }));
  const groups = new Map();
  for (const c of order) {
    const k = answerKey(task, extractFinal(c.text)) ?? `illisible:${groups.size}`;
    if (!groups.has(k)) groups.set(k, { text: c.text, evidence: c.evidence, count: 0 });
    groups.get(k).count += 1;
  }
  return [...groups.values()].map((p, i) => ({ ...p, label: LABELS[i] }));
}

// MODE 3 — AI COUNCIL (rounds = 1) et MODE 4 — DEEP DEBATE (rounds > 1, rôles distincts).
// Arrêt anticipé dès que les réponses révisées convergent (critère vérifiable) ou rounds épuisés.
export async function council(reg, task, { participants, arbiter, independents, rounds = 1, showCounts = false, seed = 0, cacheKey = '', useEvidence = true }) {
  if (!useEvidence) independents = independents.map((c) => ({ ...c, evidence: null }));
  const rand = rng(`council:${task.id}:${seed}`);
  let current = independents;
  const history = [];
  for (let r = 0; r < rounds; r++) {
    const next = [];
    for (let i = 0; i < participants.length; i++) {
      const others = shuffle(
        current.filter((_, j) => j !== i),
        rand,
      ).map((c, k) => ({ label: LABELS[k], text: c.text, evidence: c.evidence }));
      const res = await reg.call(participants[i], critiqueMessages(task, current[i], others), {
        cacheKey: `${cacheKey}:r${r}`,
        step: `critique-r${r + 1}`,
      });
      next.push({ model: participants[i].id, text: res.text, evidence: useEvidence ? await evidenceFor(task, res.text) : null });
    }
    history.push({ round: r + 1, revised: next });
    current = next;
    if (unanimous(task, current)) break;
  }
  // L'arbitre voit les positions initiales ET révisées (une erreur peut être introduite pendant le débat).
  const positions = toPositions(task, [...independents, ...current], rand);
  // Les critiques sont incluses dans le texte des positions révisées (pas de doublon envoyé à l'arbitre).
  const arb = await reg.call(arbiter, arbiterMessages(task, positions, [], { showCounts }), {
    cacheKey,
    step: 'arbiter',
    temperature: 0.2,
  });
  return { text: arb.text, trace: { independents, rounds: history, positions: positions.map((p) => p.label), arbiter: arb.text } };
}
