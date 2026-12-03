// « Seconde opinion » : repérer, à partir des seules métadonnées, quand une revue par un
// second modèle a des chances d'être rentable, et quand elle ne l'est pas.
//
// Ce que dit la recherche (synthèse du pôle Stratégie, 03/12/2026) :
// - le débat entre IA n'apporte en général pas plus qu'un vote à calcul égal ;
// - les gains crédibles viennent d'une revue par un modèle différent ADOSSÉE À UNE
//   VÉRIFICATION exécutable (tests), surtout sur du code ;
// - inutile sur les questions simples et l'exploration.
//
// Donc on ne recommande une seconde opinion que là où l'on observe des BOUCLES DE CORRECTION :
// dans une même demande, le modèle modifie le code, exécute une commande (tests, build),
// puis re-modifie, plusieurs fois de suite. Chaque tour de boucle supplémentaire coûte un
// appel complet ; une revue croisée du diff pourrait en éviter une partie. C'est une
// HYPOTHÈSE : rien dans les journaux ne prouve qu'une revue aurait évité ces reprises.

const EXEC = new Set(['bash', 'shell', 'exec_command', 'local_shell_call', 'write_stdin']);
const WRITE = new Set(['edit', 'multiedit', 'write', 'notebookedit', 'apply_patch']);
const lower = (tools) => tools.map((t) => String(t).toLowerCase());
const isExec = (c) => lower(c.tools).some((t) => EXEC.has(t));
const isWrite = (c) => lower(c.tools).some((t) => WRITE.has(t));

// Outils de seconde opinion déjà présents (serveurs MCP connus) : sert à détecter l'adoption.
export const REVIEW_TOOL_PATTERN = /^mcp__(pal|zen|ensemble|second[-_]?opinion|council)/i;

export const SO_THRESHOLDS = {
  minCycles: 3, // modifier → exécuter → re-modifier, au moins 3 fois dans une même demande
  minLoops: 3, // au moins 3 boucles sur la période
  minShare: 0.05, // les reprises pèsent au moins 5 % de la valeur totale
  payoffRatio: 3, // les reprises valent au moins 3 fois le coût estimé des revues
};

// Découpe chaque session en demandes humaines et y compte les cycles modifier → exécuter → modifier.
export function findFixLoops(calls, th = SO_THRESHOLDS) {
  const groups = new Map();
  for (const c of calls) {
    const k = `${c.source}:${c.sessionId}:${c.turn ?? 0}`;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(c);
  }
  const loops = [];
  for (const list of groups.values()) {
    list.sort((a, b) => String(a.timestamp).localeCompare(String(b.timestamp)));
    let cycles = 0;
    let sawExecSinceWrite = false;
    let started = false;
    let firstReworkIndex = -1;
    list.forEach((c, i) => {
      if (isWrite(c)) {
        if (started && sawExecSinceWrite) {
          cycles += 1;
          if (cycles === 1) firstReworkIndex = i;
        }
        started = true;
        sawExecSinceWrite = false;
      }
      if (isExec(c) && started) sawExecSinceWrite = true;
    });
    if (cycles >= th.minCycles) {
      const rework = list.slice(firstReworkIndex);
      const values = list.map((c) => c.value).sort((a, b) => a - b);
      loops.push({
        source: list[0].source,
        sessionId: list[0].sessionId,
        cycles,
        calls: list.length,
        reworkValue: rework.reduce((n, c) => n + c.value, 0),
        // Coût d'une revue ≈ un appel médian de la boucle (même contexte, même ordre de grandeur).
        reviewCost: values[Math.floor(values.length / 2)] || 0,
      });
    }
  }
  return loops;
}

export function assessSecondOpinion(res, th = SO_THRESHOLDS) {
  const loops = findFixLoops(res.calls, th);
  const reworkValue = loops.reduce((n, l) => n + l.reworkValue, 0);
  const reviewCost = loops.reduce((n, l) => n + l.reviewCost, 0);
  const total = res.total.value || 0;
  const reworkShare = total ? reworkValue / total : 0;
  const lowValue = res.calls.filter((c) => c.category === 'exploration' || c.category === 'simple').reduce((n, c) => n + c.value, 0);
  const alreadyUsing = res.calls.some((c) => c.tools.some((t) => REVIEW_TOOL_PATTERN.test(String(t))));
  const recommended = loops.length >= th.minLoops && reworkShare >= th.minShare && reworkValue >= th.payoffRatio * reviewCost;
  let reason;
  if (recommended) reason = 'boucles de correction fréquentes et coûteuses';
  else if (loops.length < th.minLoops) reason = `trop peu de boucles de correction (${loops.length})`;
  else if (reworkShare < th.minShare) reason = 'les reprises pèsent trop peu dans votre consommation';
  else reason = 'une revue coûterait presque autant que les reprises qu’elle pourrait éviter';
  return {
    recommended,
    reason,
    loops: loops.length,
    cycles: loops.reduce((n, l) => n + l.cycles, 0),
    reworkValue,
    reworkShare,
    reviewCost,
    notWorthShare: total ? lowValue / total : 0,
    alreadyUsing,
    // Indicateur suivi dans le temps : boucles par session (constaté avant/après).
    loopsPerSession: res.sessionCount ? loops.length / res.sessionCount : 0,
  };
}

// Lien de liste d'attente « Council » : désactivé tant que ROUTIVA_COUNCIL_WAITLIST_URL n'est pas
// défini. Affiché seulement si une seconde opinion est pertinente pour cet utilisateur.
export function waitlistUrl(env = process.env) {
  const url = (env.ROUTIVA_COUNCIL_WAITLIST_URL || '').trim();
  return /^https:\/\//.test(url) ? url : null;
}
