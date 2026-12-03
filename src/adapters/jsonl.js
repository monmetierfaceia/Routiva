import { createReadStream, readdirSync, statSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { join } from 'node:path';

// Lit un fichier JSONL ligne à ligne, sans charger tout le fichier en mémoire.
// Les lignes illisibles (fichier tronqué, écriture en cours) sont ignorées.
export async function* readJsonl(file) {
  const rl = createInterface({ input: createReadStream(file, { encoding: 'utf8' }), crlfDelay: Infinity });
  for await (const line of rl) {
    if (!line.trim()) continue;
    try {
      yield JSON.parse(line);
    } catch {
      // ignorée
    }
  }
}

// Liste les .jsonl d'un dossier (récursif, profondeur limitée) modifiés depuis sinceMs.
export function findJsonlFiles(dir, sinceMs = 0, depth = 0, out = []) {
  if (depth > 6) return out;
  let names;
  try {
    names = readdirSync(dir);
  } catch {
    return out;
  }
  for (const name of names) {
    const full = join(dir, name);
    let st;
    try {
      st = statSync(full);
    } catch {
      continue;
    }
    if (st.isDirectory()) findJsonlFiles(full, sinceMs, depth + 1, out);
    else if (name.endsWith('.jsonl') && st.mtimeMs >= sinceMs) out.push(full);
  }
  return out;
}
