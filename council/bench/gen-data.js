// Génère bench/tasks/data.jsonl : petites analyses de données sur un tableau fourni dans l'énoncé
// (le genre de tâche où une IA « de tête » se trompe et où un script vérifie tout).
// Montants en centimes entiers en interne : aucune ambiguïté d'arrondi.
// Usage : node bench/gen-data.js [graine] [nombre_par_gabarit]
import { writeFileSync } from 'node:fs';
import { rng } from '../src/modes.js';

const seed = Number(process.argv[2] || 20261204);
const per = Number(process.argv[3] || 5);
const R = rng(seed);
const int = (a, b) => a + Math.floor(R() * (b - a + 1));
const pick = (xs) => xs[int(0, xs.length - 1)];
const REG = ['Nord', 'Sud', 'Est', 'Ouest'];
const PROD = ['A', 'B', 'C', 'D'];

function table(n) {
  const rows = [];
  for (let i = 0; i < n; i++) {
    rows.push({ id: i + 1, mois: int(1, 6), region: pick(REG), produit: pick(PROD), qte: int(1, 40), prix: int(150, 4999) });
  }
  return rows;
}
const euros = (c) => `${Math.floor(c / 100)}.${String(c % 100).padStart(2, '0')}`;
const render = (rows) =>
  'id;mois;region;produit;quantite;prix_unitaire_eur\n' + rows.map((r) => `${r.id};${r.mois};${r.region};${r.produit};${r.qte};${euros(r.prix)}`).join('\n');

const T = [
  (rows) => {
    const reg = pick(REG), prod = pick(PROD);
    const c = rows.filter((r) => r.region === reg && r.produit === prod).reduce((s, r) => s + r.qte * r.prix, 0);
    return { q: `Quel est le chiffre d'affaires total (somme de quantite × prix_unitaire_eur), en euros, des ventes de la région ${reg} pour le produit ${prod} ?`, answer: euros(c) };
  },
  (rows) => {
    const reg = pick(REG);
    const q = rows.filter((r) => r.region === reg).map((r) => r.qte).sort((a, b) => a - b);
    if (!q.length) return null;
    const m = q.length % 2 ? q[(q.length - 1) / 2] : (q[q.length / 2 - 1] + q[q.length / 2]) / 2;
    return { q: `Quelle est la médiane de la colonne quantite pour les lignes de la région ${reg} ?`, answer: String(m) };
  },
  (rows) => {
    const mois = int(1, 6), seuil = int(100, 600) * 100;
    const k = rows.filter((r) => r.mois === mois && r.qte * r.prix > seuil).length;
    return { q: `Combien de lignes du mois ${mois} ont un montant (quantite × prix_unitaire_eur) strictement supérieur à ${seuil / 100} euros ?`, answer: String(k) };
  },
];

const tasks = [];
T.forEach((gen, i) => {
  let made = 0;
  while (made < per) {
    const rows = table(int(35, 60));
    const t = gen(rows);
    if (!t) continue;
    tasks.push({ id: `data-${i + 1}-${made + 1}`, type: 'data', template: i + 1, prompt: `Voici un tableau de ventes (CSV, séparateur « ; »).\n\n${render(rows)}\n\n${t.q}`, answer: t.answer });
    made++;
  }
});
writeFileSync(new URL('./tasks/data.jsonl', import.meta.url), tasks.map((t) => JSON.stringify(t)).join('\n') + '\n');
console.log(`${tasks.length} tâches de données écrites (graine ${seed}).`);
