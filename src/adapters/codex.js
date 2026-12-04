// Adaptateur OpenAI Codex CLI.
// Journaux : <CODEX_HOME ou ~/.codex>/sessions/AAAA/MM/JJ/rollout-*.jsonl (et archived_sessions/).
// Format lu dans le code public d'openai/codex (branche main, 04/12/2026) :
// - chaque ligne = { timestamp, ordinal?, type, payload } (RolloutItemWire, codex-rs/history) ;
// - "session_meta" (id, cwd), "turn_context" (model, cwd), "response_item" (ResponseItem) ;
// - consommation : "token_usage_record" (une ligne par réponse, avec response_id et modèle),
//   sinon, dans les versions plus anciennes, "event_msg" de type "token_count"
//   (info.last_token_usage = consommation du dernier appel) ;
// - très anciens journaux (sans enveloppe { type, payload }) : aucun compteur de tokens, rien à chiffrer.
// Métadonnées seulement : aucun texte, aucune sortie de commande n'est conservé.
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
const firstText = (content) => (Array.isArray(content) ? (content.find((c) => c && typeof c.text === 'string') || {}).text || '' : '');

// Seul le code de sortie est lu dans le résultat d'une commande ; la sortie elle-même est ignorée.
// Deux formats connus : JSON avec metadata.exit_code, ou texte commençant par « Exit code: N ».
export function commandFailed(output) {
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

const TOOL_ITEMS = new Set(['function_call', 'custom_tool_call', 'local_shell_call', 'web_search_call', 'tool_search_call', 'image_generation_call']);
const KNOWN_TYPES = new Set(['session_meta', 'turn_context', 'response_item', 'event_msg', 'token_usage_record', 'compacted', 'dynamic_tools_updated', 'inter_agent_communication', 'inter_agent_communication_metadata', 'world_state', 'retained_context', 'security_risk_score', 'realtime_item']);
// Lignes des très anciens journaux : objets ResponseItem bruts, sans enveloppe.
const LEGACY_TYPES = new Set(['message', 'reasoning', 'function_call', 'function_call_output', 'local_shell_call', 'custom_tool_call', 'custom_tool_call_output']);

function toUsage(u) {
  const cached = Math.max(0, u.cached_input_tokens || 0);
  const write = Math.max(0, u.cache_write_input_tokens || 0);
  // input_tokens inclut les tokens en cache (non_cached_input = input - cached dans protocol.rs) ;
  // output_tokens inclut le raisonnement (blended_total = entrée non cachée + sortie).
  return { input: Math.max(0, (u.input_tokens || 0) - cached - write), output: u.output_tokens || 0, cacheWrite: write, cacheRead: cached, thinking: u.reasoning_output_tokens || 0 };
}

export async function parseEntries(entries, { file = '' } = {}) {
  // Lecture en deux temps : si le journal contient des token_usage_record (une ligne par réponse),
  // ce sont eux qui font foi ; les token_count du même journal sont alors ignorés (doublons).
  const all = [];
  for await (const e of entries) if (e && typeof e === 'object') all.push(e);
  const format = { lines: all.length, unknown: 0, legacy: false, usageSource: null };
  const hasRecords = all.some((e) => e.type === 'token_usage_record');
  format.usageSource = hasRecords ? 'token_usage_record' : all.some((e) => e.type === 'event_msg' && e.payload && e.payload.type === 'token_count') ? 'token_count' : null;

  const calls = [];
  let model = null;
  let sessionId = basename(file, '.jsonl');
  let project = '';
  let tools = [];
  let outputChars = 0;
  let promptChars = 0;
  let lastTotal = -1;
  let turn = 0;
  const failedCallIds = new Set();
  const lastCall = () => calls[calls.length - 1];
  const markFailed = (callId) => {
    if (!calls.length || (callId && failedCallIds.has(callId))) return;
    if (callId) failedCallIds.add(callId);
    lastCall().toolErrors += 1;
  };
  const push = (e, u, extra) => {
    calls.push({
      source: id,
      sessionId,
      project,
      timestamp: e.timestamp || null,
      model: model || 'inconnu',
      usage: toUsage(u),
      tools,
      files: [],
      toolErrors: 0,
      outputChars,
      promptChars,
      turn,
      subagent: false,
      ...extra,
    });
    tools = [];
    outputChars = 0;
  };

  for (const e of all) {
    const p = e.payload || {};
    if (!e.payload && LEGACY_TYPES.has(e.type)) {
      format.legacy = true;
      continue;
    }
    if (!e.type && e.id && e.timestamp && !e.payload) {
      format.legacy = true; // première ligne d'un très ancien journal (métadonnées de session)
      continue;
    }
    if (!KNOWN_TYPES.has(e.type)) {
      format.unknown += 1;
      continue;
    }
    if (e.type === 'session_meta') {
      if (p.id) sessionId = p.id;
      if (p.cwd) project = p.cwd;
      if (p.model) model = p.model;
    } else if (e.type === 'turn_context') {
      if (p.model) model = p.model;
      if (p.cwd) project = p.cwd;
    } else if (e.type === 'response_item') {
      if (TOOL_ITEMS.has(p.type)) tools.push(p.name || p.type);
      else if (p.type === 'function_call_output' && commandFailed(typeof p.output === 'string' ? p.output : p.output && p.output.content)) markFailed(p.call_id);
      else if (p.type === 'message' && p.role === 'user') {
        // Codex injecte aussi des messages « user » techniques (<environment_context>, AGENTS.md) :
        // seuls les messages humains ouvrent une nouvelle tâche.
        const t = firstText(p.content);
        if (!t.trimStart().startsWith('<') && !t.startsWith('# AGENTS.md')) {
          promptChars = textLen(p.content);
          turn += 1;
        }
      } else if ((p.type === 'message' && p.role === 'assistant') || p.type === 'agent_message') outputChars += textLen(p.content);
    } else if (e.type === 'event_msg' && p.type === 'exec_command_end') {
      if (typeof p.exit_code === 'number' && p.exit_code !== 0) markFailed(p.call_id);
    } else if (e.type === 'token_usage_record' && p.usage) {
      if (p.model) model = p.model;
      // Une session dupliquée (fork) recopie l'historique d'origine : l'identifiant de réponse
      // permet de ne compter chaque réponse qu'une fois.
      push(e, p.usage, { dedupKey: p.response_id ? `codex:resp:${p.response_id}` : `codex:${e.timestamp || ''}:${p.usage.total_tokens ?? ''}` });
    } else if (!hasRecords && e.type === 'event_msg' && p.type === 'token_count' && p.info && p.info.last_token_usage) {
      const total = p.info.total_token_usage ? p.info.total_token_usage.total_tokens : null;
      if (total != null && total === lastTotal) continue; // événement répété : pas un nouvel appel
      if (total != null) lastTotal = total;
      const u = p.info.last_token_usage;
      push(e, u, { dedupKey: `codex:${e.timestamp || ''}:${total ?? ''}:${u.total_tokens ?? ''}` });
    }
  }
  calls.format = format;
  return calls;
}

export function parseFile(file) {
  return parseEntries(readJsonl(file), { file });
}
