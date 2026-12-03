// Adaptateur Claude Code.
// Journaux : <CLAUDE_CONFIG_DIR ou ~/.claude ou ~/.config/claude>/projects/<projet>/<session>.jsonl
// Chaque appel au modèle produit une ou plusieurs lignes "assistant" (un bloc de contenu
// par ligne) qui partagent message.id + requestId. On ne garde que des MÉTADONNÉES :
// modèle, compteurs de tokens, noms d'outils, horodatage, longueur des textes.
// Aucun texte de prompt, de réponse ou de code n'est conservé.
import { basename, dirname, join } from 'node:path';
import { homedir } from 'node:os';
import { createHash } from 'node:crypto';
import { readJsonl, findJsonlFiles } from './jsonl.js';

// Empreinte d'un chemin de fichier : permet de reconnaître « le même fichier » sans conserver
// le chemin. Jamais affichée ni envoyée.
export const fileKey = (path) => createHash('sha256').update(String(path)).digest('hex').slice(0, 12);
const FILE_TOOLS = new Set(['Edit', 'MultiEdit', 'Write', 'NotebookEdit']);

export const id = 'claude-code';
export const label = 'Claude Code';

export function defaultDirs(env = process.env) {
  if (env.CLAUDE_CONFIG_DIR) return env.CLAUDE_CONFIG_DIR.split(',').map((d) => d.trim()).filter(Boolean);
  return [join(homedir(), '.claude'), join(homedir(), '.config', 'claude')];
}

export function discover(dirs, sinceMs = 0) {
  return dirs.flatMap((d) => findJsonlFiles(join(d, 'projects'), sinceMs));
}

function textLength(content) {
  if (typeof content === 'string') return content.length;
  if (!Array.isArray(content)) return 0;
  let n = 0;
  for (const b of content) if (b && b.type === 'text' && typeof b.text === 'string') n += b.text.length;
  return n;
}

function isHumanPrompt(entry) {
  const c = entry.message && entry.message.content;
  if (typeof c === 'string') return true;
  return Array.isArray(c) && c.some((b) => b && b.type === 'text') && !c.some((b) => b && b.type === 'tool_result');
}

// entries : itérable (sync ou async) d'objets JSON. Retourne une liste d'appels normalisés.
export async function parseEntries(entries, { file = '' } = {}) {
  const calls = new Map();
  const byToolUse = new Map(); // id d'appel d'outil → appel de modèle, pour rattacher les erreurs
  let promptChars = 0;
  let turn = 0; // numéro de la demande humaine en cours (pour repérer les boucles de correction)
  const project = file ? basename(dirname(file)) : '';
  for await (const e of entries) {
    if (!e || typeof e !== 'object') continue;
    // Résultat d'outil : on ne garde que le drapeau d'erreur (refus de l'utilisateur compris).
    if (e.type === 'user' && e.message && Array.isArray(e.message.content)) {
      for (const b of e.message.content) {
        if (b && b.type === 'tool_result' && b.is_error === true && byToolUse.has(b.tool_use_id)) byToolUse.get(b.tool_use_id).toolErrors += 1;
      }
    }
    if (e.type === 'user' && !e.isMeta && e.message && isHumanPrompt(e)) {
      promptChars = textLength(e.message.content);
      turn += 1;
      continue;
    }
    if (e.type !== 'assistant' || !e.message) continue;
    const m = e.message;
    if (!m.model || m.model === '<synthetic>' || !m.usage) continue;
    const key = m.id || e.requestId ? `${m.id || ''}:${e.requestId || ''}` : e.uuid || `ligne-${calls.size}`;
    let c = calls.get(key);
    if (!c) {
      c = {
        source: id,
        sessionId: e.sessionId || basename(file, '.jsonl'),
        project,
        timestamp: e.timestamp || null,
        model: m.model,
        usage: { input: 0, output: 0, cacheWrite: 0, cacheRead: 0 },
        tools: [],
        files: [],
        toolErrors: 0,
        outputChars: 0,
        promptChars,
        turn,
        subagent: Boolean(e.isSidechain),
      };
      calls.set(key, c);
    }
    // L'usage est recopié sur chaque ligne d'une même réponse : on garde la valeur maximale.
    const u = m.usage;
    c.usage.input = Math.max(c.usage.input, u.input_tokens || 0);
    c.usage.output = Math.max(c.usage.output, u.output_tokens || 0);
    c.usage.cacheWrite = Math.max(c.usage.cacheWrite, u.cache_creation_input_tokens || 0);
    c.usage.cacheRead = Math.max(c.usage.cacheRead, u.cache_read_input_tokens || 0);
    for (const b of Array.isArray(m.content) ? m.content : []) {
      if (b && b.type === 'tool_use' && b.name) {
        c.tools.push(b.name);
        if (b.id) byToolUse.set(b.id, c);
        const path = b.input && (b.input.file_path || b.input.notebook_path);
        if (FILE_TOOLS.has(b.name) && path) c.files.push(fileKey(path));
      }
      if (b && b.type === 'text' && typeof b.text === 'string') c.outputChars += b.text.length;
    }
  }
  return [...calls.values()];
}

export function parseFile(file) {
  return parseEntries(readJsonl(file), { file });
}
