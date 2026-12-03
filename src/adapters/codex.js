// Adaptateur OpenAI Codex CLI.
// Journaux : <CODEX_HOME ou ~/.codex>/sessions/AAAA/MM/JJ/rollout-*.jsonl
// Modèle : "turn_context" (ou "session_meta"). Consommation : événements "token_count",
// champ last_token_usage = consommation du dernier appel. Métadonnées seulement.
import { basename, join } from 'node:path';
import { homedir } from 'node:os';
import { readJsonl, findJsonlFiles } from './jsonl.js';

export const id = 'codex';
export const label = 'Codex';

export function defaultDirs(env = process.env) {
  return [env.CODEX_HOME || join(homedir(), '.codex')];
}

export function discover(dirs, sinceMs = 0) {
  return dirs.flatMap((d) => [...findJsonlFiles(join(d, 'sessions'), sinceMs), ...findJsonlFiles(join(d, 'archived_sessions'), sinceMs)]);
}

const textLen = (content) => (Array.isArray(content) ? content.reduce((n, c) => n + (c && typeof c.text === 'string' ? c.text.length : 0), 0) : 0);

// Seul le code de sortie est lu dans le résultat d'une commande ; la sortie elle-même est ignorée.
// Deux formats connus : JSON avec metadata.exit_code, ou texte commençant par « Exit code: N ».
// Seule la première ligne (ou le champ de métadonnées) est examinée.
function commandFailed(output) {
  if (typeof output !== 'string') return false;
  if (output.startsWith('{')) {
    try {
      const o = JSON.parse(output);
      const code = o && o.metadata ? o.metadata.exit_code : undefined;
      return typeof code === 'number' && code !== 0;
    } catch {
      return false;
    }
  }
  const m = /^Exit code: (-?\d+)/.exec(output.slice(0, 40));
  return Boolean(m) && Number(m[1]) !== 0;
}

export async function parseEntries(entries, { file = '' } = {}) {
  const calls = [];
  let model = null;
  let sessionId = basename(file, '.jsonl');
  let project = '';
  let tools = [];
  let outputChars = 0;
  let promptChars = 0;
  let lastTotal = -1;
  let turn = 0;
  for await (const e of entries) {
    if (!e || typeof e !== 'object') continue;
    const p = e.payload || {};
    if (e.type === 'session_meta') {
      if (p.id) sessionId = p.id;
      if (p.cwd) project = p.cwd;
      if (p.model) model = p.model;
    } else if (e.type === 'turn_context') {
      if (p.model) model = p.model;
      if (p.cwd) project = p.cwd;
    } else if (e.type === 'response_item') {
      if (p.type === 'function_call' || p.type === 'custom_tool_call' || p.type === 'local_shell_call') tools.push(p.name || p.type);
      else if (p.type === 'function_call_output' && calls.length && commandFailed(p.output)) calls[calls.length - 1].toolErrors += 1;
      else if (p.type === 'message' && p.role === 'user') {
        promptChars = textLen(p.content);
        turn += 1;
      }
      else if (p.type === 'message' && p.role === 'assistant') outputChars += textLen(p.content);
    } else if (e.type === 'event_msg' && p.type === 'token_count' && p.info && p.info.last_token_usage) {
      const total = p.info.total_token_usage ? p.info.total_token_usage.total_tokens : null;
      if (total != null && total === lastTotal) continue; // événement répété : pas un nouvel appel
      if (total != null) lastTotal = total;
      const u = p.info.last_token_usage;
      const cached = u.cached_input_tokens || 0;
      calls.push({
        // Une session dupliquée (fork) recopie l'historique de la session d'origine, événements
        // token_count compris : cette clé permet de ne compter ces appels qu'une fois.
        dedupKey: `codex:${e.timestamp || ''}:${total ?? ''}:${u.total_tokens ?? ''}`,
        source: id,
        sessionId,
        project,
        timestamp: e.timestamp || null,
        model: model || 'inconnu',
        // input_tokens inclut les tokens en cache : on les sépare pour appliquer le bon tarif.
        // output_tokens inclut le raisonnement (reasoning_output_tokens), comme le confirme
        // blended_total() = entrée non cachée + sortie dans codex-rs/protocol/src/protocol.rs.
        usage: { input: Math.max(0, (u.input_tokens || 0) - cached), output: u.output_tokens || 0, cacheWrite: 0, cacheRead: cached, thinking: u.reasoning_output_tokens || 0 },
        tools,
        files: [],
        toolErrors: 0,
        outputChars,
        promptChars,
        turn,
        subagent: false,
      });
      tools = [];
      outputChars = 0;
    }
  }
  return calls;
}

export function parseFile(file) {
  return parseEntries(readJsonl(file), { file });
}
