// Extraction et normalisation des réponses finales.
// Convention imposée aux modèles : une ligne « RÉPONSE FINALE : … » (ou un bloc ```python``` pour le code).

export function extractFinal(text) {
  if (!text) return null;
  const re = /R[ÉE]PONSE\s+FINALE\s*[:：]\s*(.+)/gi;
  let m;
  let last = null;
  while ((m = re.exec(text))) last = m[1];
  if (last == null) {
    const en = /FINAL\s+ANSWER\s*[:：]\s*(.+)/gi;
    while ((m = en.exec(text))) last = m[1];
  }
  if (last == null) return null;
  return last.replace(/\*\*/g, '').replace(/`/g, '').trim();
}

// Dernier bloc de code Python du texte (les modèles proposent souvent un brouillon puis une version finale).
export function extractCode(text) {
  if (!text) return null;
  const blocks = [...text.matchAll(/```(?:python|py)?\s*\n([\s\S]*?)```/gi)].map((m) => m[1]);
  return blocks.length ? blocks[blocks.length - 1].trim() : null;
}

// Bloc « VÉRIFICATION » : script Python que le modèle propose pour vérifier son calcul.
export function extractVerification(text) {
  if (!text) return null;
  // Tolère la mise en forme Markdown (« **VÉRIFICATION :** ») entre le mot et le bloc de code.
  const m = text.match(/V[ÉE]RIFICATION[^`]{0,40}```(?:python|py)?[^\n]*\n([\s\S]*?)```/i);
  return m ? m[1].trim() : null;
}

// Normalisation numérique : « 1 234,5 », « 1,234.5 », « 3/4 », « 42 € » → nombre comparable.
export function toNumber(s) {
  if (s == null) return null;
  let t = String(s).trim().toLowerCase();
  t = t.replace(/^[^0-9\-+.,/]*/, '').replace(/[^0-9.,/\-+eE]+$/, '');
  t = t.replace(/[\s  ]/g, '');
  const frac = t.match(/^([-+]?\d+)\/(\d+)$/);
  if (frac) return Number(frac[1]) / Number(frac[2]);
  if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(t)) t = t.replace(/,/g, '');
  else if (/^[-+]?\d+,\d+$/.test(t)) t = t.replace(',', '.');
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

// Tirets Unicode inclus (‐ ‑ ‒ – — −) : constaté au pilote, « Nour‑Sultan » écrit avec U+2011.
const STRIP = /[\s'’"«».,;:!?()\-\u2010-\u2015\u2212]/g;
export function normText(s) {
  return String(s ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/^(le|la|les|l'|the|a|an)\s+/, '')
    .replace(STRIP, '');
}

// Clé de regroupement : deux réponses « identiques » au sens du type de tâche.
export function answerKey(task, final) {
  if (final == null) return null;
  if (task.type === 'math' || task.type === 'data') {
    const n = toNumber(final);
    return n == null ? `txt:${normText(final)}` : `num:${+n.toPrecision(12)}`;
  }
  return `txt:${normText(final)}`;
}
