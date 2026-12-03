// Classe chaque tour selon la nature du travail, pour estimer le niveau de modèle nécessaire.
// Heuristique volontairement simple et explicable ; les seuils sont exportés pour être ajustés.

export const THRESHOLDS = {
  smallOutputTokens: 600, // au-delà, la réponse est jugée substantielle
  explorationMaxOutputTokens: 1500,
  shortPromptChars: 400,
};

// Outils en lecture seule : lire, chercher, lister, planifier.
const READ_ONLY = new Set([
  'read', 'grep', 'glob', 'ls', 'webfetch', 'websearch', 'todowrite', 'todoread', 'bashoutput',
  'notebookread', 'update_plan', 'view_image', 'listmcpresourcestool', 'readmcpresourcetool',
]);
// Outils qui modifient du code ou exécutent des commandes.
const ACTION = new Set([
  'edit', 'multiedit', 'write', 'notebookedit', 'bash', 'apply_patch', 'shell', 'exec_command',
  'local_shell_call', 'write_stdin', 'killshell',
]);

export const CATEGORIES = {
  exploration: { label: 'Exploration (lecture, recherche)', tier: 1 },
  simple: { label: 'Échange court', tier: 1 },
  edition: { label: 'Édition de code / commandes', tier: 2 },
  delegation: { label: 'Délégation à un sous-agent', tier: 2 },
  raisonnement: { label: 'Raisonnement / conception', tier: 3 },
};

export function classifyTurn(turn, th = THRESHOLDS) {
  const tools = turn.tools.map((t) => String(t).toLowerCase());
  const out = turn.usage.output || 0;
  if (tools.length > 0) {
    if (tools.some((t) => ACTION.has(t))) return 'edition';
    if (tools.every((t) => READ_ONLY.has(t))) return out <= th.explorationMaxOutputTokens ? 'exploration' : 'raisonnement';
    if (tools.some((t) => t === 'task' || t === 'agent')) return 'delegation';
    // Outils inconnus (MCP, etc.) : prudence, niveau moyen.
    return 'edition';
  }
  if (out <= th.smallOutputTokens && (turn.promptChars || 0) <= th.shortPromptChars) return 'simple';
  return 'raisonnement';
}
