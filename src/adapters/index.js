// Registre des adaptateurs. Pour ajouter un outil (Cursor, Gemini CLI, Aider...),
// créer un module qui exporte { id, label, defaultDirs(env), discover(dirs, sinceMs), parseFile(file) }
// et qui renvoie des appels normalisés (voir docs/cahier-des-charges-mvp.md, « Contrat d'adaptateur »).
import * as claudeCode from './claude-code.js';
import * as codex from './codex.js';

export const ADAPTERS = [claudeCode, codex];

export function getAdapter(id) {
  return ADAPTERS.find((a) => a.id === id) || null;
}
