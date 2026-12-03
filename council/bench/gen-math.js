// Génère bench/tasks/math.jsonl : problèmes à paramètres tirés au hasard (graine fixe), donc absents
// des données d'entraînement, avec réponse exacte calculée par force brute.
// Usage : node bench/gen-math.js [graine] [nombre_par_gabarit]
import { writeFileSync } from 'node:fs';
import { rng } from '../src/modes.js';

const seed = Number(process.argv[2] || 20261203);
const perTemplate = Number(process.argv[3] || 5);
const R = rng(seed);
const int = (a, b) => a + Math.floor(R() * (b - a + 1));
const gcd = (a, b) => (b ? gcd(b, a % b) : a);

const T = [
  // 1. Inclusion-exclusion avec exclusion
  () => {
    const N = int(5000, 50000), a = int(3, 13), b = int(14, 29), c = int(30, 60);
    let k = 0;
    for (let x = 1; x <= N; x++) if ((x % a === 0 || x % b === 0) && x % c !== 0) k++;
    return { prompt: `Combien d'entiers entre 1 et ${N} (inclus) sont divisibles par ${a} ou par ${b}, mais pas par ${c} ?`, answer: k };
  },
  // 2. Somme des chiffres d'une grande puissance
  () => {
    const a = int(3, 19), e = int(40, 90);
    const s = [...(BigInt(a) ** BigInt(e)).toString()].reduce((t, d) => t + Number(d), 0);
    return { prompt: `Quelle est la somme des chiffres (en base 10) de ${a}^${e} ?`, answer: s };
  },
  // 3. Trois derniers chiffres d'une puissance
  () => {
    const a = int(7, 99), e = int(1000, 99999);
    let r = 1n, base = BigInt(a), ex = BigInt(e);
    while (ex > 0n) { if (ex & 1n) r = (r * base) % 1000n; base = (base * base) % 1000n; ex >>= 1n; }
    return { prompt: `Quel est le reste de la division de ${a}^${e} par 1000 ?`, answer: Number(r) };
  },
  // 4. Rendu de monnaie (programmation dynamique)
  () => {
    const coins = [1, int(2, 4), int(5, 9), int(10, 25)].filter((v, i, s) => s.indexOf(v) === i);
    const N = int(60, 200);
    const w = Array(N + 1).fill(0); w[0] = 1;
    for (const c of coins) for (let x = c; x <= N; x++) w[x] += w[x - c];
    return { prompt: `De combien de façons peut-on former exactement ${N} centimes avec des pièces de ${coins.join(', ')} centimes (en quantité illimitée, l'ordre ne compte pas) ?`, answer: w[N] };
  },
  // 5. Vendredis 13
  () => {
    const y1 = int(2027, 2060), y2 = y1 + int(5, 25);
    let k = 0;
    for (let y = y1; y <= y2; y++) for (let m = 0; m < 12; m++) if (new Date(Date.UTC(y, m, 13)).getUTCDay() === 5) k++;
    return { prompt: `Combien y a-t-il de vendredis 13 entre le 1er janvier ${y1} et le 31 décembre ${y2} inclus (calendrier grégorien) ?`, answer: k };
  },
  // 6. Probabilité avec dés (fraction irréductible)
  () => {
    const n = int(3, 4), faces = 6, t = int(n * 2 + 2, n * 5);
    let fav = 0, tot = 0;
    const rec = (i, s) => { if (i === n) { tot++; if (s >= t) fav++; return; } for (let f = 1; f <= faces; f++) rec(i + 1, s + f); };
    rec(0, 0);
    const g = gcd(fav, tot);
    return { prompt: `On lance ${n} dés équilibrés à 6 faces. Quelle est la probabilité que la somme soit supérieure ou égale à ${t} ? Donne une fraction irréductible.`, answer: `${fav / g}/${tot / g}` };
  },
  // 7. Entiers à somme de chiffres donnée
  () => {
    const N = int(10000, 99999), s = int(10, 25);
    let k = 0;
    for (let x = 1; x <= N; x++) { let y = x, d = 0; while (y) { d += y % 10; y = Math.floor(y / 10); } if (d === s) k++; }
    return { prompt: `Combien d'entiers entre 1 et ${N} (inclus) ont une somme de chiffres égale à ${s} ?`, answer: k };
  },
  // 8. Problème concret à plusieurs étapes (débits)
  () => {
    const v = int(6, 20) * 60, a = int(3, 9) * 5, b = int(2, 6) * 5, fuite = int(1, 4) * 5, t1 = int(5, 15);
    // A seul pendant t1 minutes, puis A + B, avec une fuite constante depuis le début.
    const apres = v - (a - fuite) * t1;
    const debit = a + b - fuite;
    const total = t1 + apres / debit;
    const ok = a > fuite && apres > 0 && Number.isInteger(total * 4);
    if (!ok) return null;
    return {
      prompt: `Une cuve vide de ${v} litres est remplie par un robinet A (${a} L/min). Une fuite fait perdre ${fuite} L/min dès le début. Après ${t1} minutes, on ouvre aussi un robinet B (${b} L/min). Au bout de combien de minutes (depuis le début) la cuve est-elle pleine ?`,
      answer: Number.isInteger(total) ? total : `${total * 4}/4`,
    };
  },
];

const tasks = [];
T.forEach((gen, i) => {
  let made = 0, guard = 0;
  while (made < perTemplate && guard++ < 1000) {
    const t = gen();
    if (!t) continue;
    if (typeof t.answer === 'string' && t.answer.endsWith('/4')) {
      const [p, q] = t.answer.split('/').map(Number); const g = gcd(p, q); t.answer = q / g === 1 ? p / g : `${p / g}/${q / g}`;
    }
    tasks.push({ id: `math-${i + 1}-${made + 1}`, type: 'math', template: i + 1, ...t, answer: String(t.answer) });
    made++;
  }
});
writeFileSync(new URL('./tasks/math.jsonl', import.meta.url), tasks.map((t) => JSON.stringify(t)).join('\n') + '\n');
console.log(`${tasks.length} problèmes écrits (graine ${seed}).`);
