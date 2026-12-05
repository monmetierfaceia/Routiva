// Gabarits de messages. Tous les rôles reçoivent des candidats ANONYMISÉS (étiquettes mélangées),
// jamais le nom du modèle auteur, ni la vérité terrain.

const FORMAT = {
  math: 'Termine par une ligne « RÉPONSE FINALE : <nombre> » (nombre seul, fraction irréductible si non entier). Ajoute ensuite un bloc « VÉRIFICATION : » contenant un court script Python qui recalcule la réponse et l\'affiche avec print().',
  get data() {
    return this.math;
  },
  fact: 'Réponds de façon concise. Termine par une ligne « RÉPONSE FINALE : <réponse courte> ».',
  code: 'Donne la solution complète dans UN SEUL bloc ```python``` final (la fonction demandée, sans exemple d\'utilisation ni lecture d\'entrée).',
};

export function taskStatement(task) {
  let s = task.prompt;
  if (task.type === 'code') {
    s += `\n\nFonction attendue : \`${task.signature}\``;
    if (task.visibleTests?.length) {
      s += '\nExemples :\n' + task.visibleTests.map((t) => `- ${t.call} == ${JSON.stringify(t.expected)}`).join('\n');
    }
  }
  return s;
}

export function solveMessages(task, role = null) {
  const sys = ['Tu es un expert rigoureux. Raisonne étape par étape, puis donne ta réponse.', FORMAT[task.type]];
  if (role) sys.push(`Ton rôle dans l'équipe : ${role}`);
  return [
    { role: 'system', content: sys.join('\n') },
    { role: 'user', content: taskStatement(task) },
  ];
}

function renderCandidates(cands) {
  return cands
    .map((c) => {
      let s = `### Proposition ${c.label}\n${c.text.trim()}`;
      if (c.evidence) s += `\n\n[Vérification exécutée par le système] ${c.evidence}`;
      return s;
    })
    .join('\n\n');
}

// Critique croisée : le critique voit sa propre réponse et celles des autres, anonymisées.
export function critiqueMessages(task, own, others) {
  return [
    {
      role: 'system',
      content: [
        'Tu participes à une revue critique entre experts anonymes. Objectif : la bonne réponse, pas le consensus.',
        'Règles : chaque remarque doit apporter une erreur précise, une contradiction, une vérification ou une correction.',
        'Ne change pas d\'avis parce que d\'autres sont d\'accord entre eux ; change d\'avis seulement devant une erreur démontrée.',
        'Les résultats marqués [Vérification exécutée par le système] sont des faits mesurés : ils priment sur les affirmations.',
        'Format : pour chaque proposition, liste les erreurs (ou « aucune erreur trouvée »). Puis donne ta réponse révisée (ou maintenue) avec le format exigé.',
        FORMAT[task.type],
      ].join('\n'),
    },
    {
      role: 'user',
      content: `## Tâche\n${taskStatement(task)}\n\n## Ta proposition initiale\n${own.text.trim()}${own.evidence ? `\n[Vérification exécutée par le système] ${own.evidence}` : ''}\n\n## Propositions des autres experts\n${renderCandidates(others)}`,
    },
  ];
}

// Revue simple (mode Cross Review) : un relecteur cherche les erreurs d'UNE proposition.
export function reviewMessages(task, cand) {
  return [
    {
      role: 'system',
      content: [
        'Tu es relecteur. Cherche les erreurs, imprécisions et omissions de la proposition. Sois précis et vérifiable.',
        'Si tu ne trouves pas d\'erreur, dis-le explicitement : n\'invente pas de problème.',
        'Termine par ta propre réponse avec le format exigé.',
        FORMAT[task.type],
      ].join('\n'),
    },
    { role: 'user', content: `## Tâche\n${taskStatement(task)}\n\n${renderCandidates([cand])}` },
  ];
}

// Arbitrage : critères prédéfinis, pas de vote. L'arbitre voit les positions DISTINCTES
// (doublons fusionnés, sans leur nombre sauf option showCounts), les critiques et les vérifications.
export function arbiterMessages(task, positions, critiques, { showCounts = false } = {}) {
  const pos = positions
    .map((p) => {
      let s = `### Position ${p.label}${showCounts ? ` (soutenue par ${p.count})` : ''}\n${p.text.trim()}`;
      if (p.evidence) s += `\n\n[Vérification exécutée par le système] ${p.evidence}`;
      return s;
    })
    .join('\n\n');
  const crit = critiques.length ? critiques.map((c, i) => `### Critique ${i + 1}\n${c.trim()}`).join('\n\n') : '(aucune)';
  return [
    {
      role: 'system',
      content: [
        'Tu es l\'arbitre. Tu ne votes pas : le nombre de soutiens d\'une position n\'est PAS un argument.',
        'Évalue chaque position selon ces critères, dans cet ordre de priorité :',
        '1. Vérifications exécutées par le système (tests de code, scripts de calcul) : un échec mesuré disqualifie, sauf si le test lui-même est faux.',
        '2. Erreurs concrètes démontrées par les critiques (calcul, logique, fait) et non réfutées.',
        '3. Cohérence interne du raisonnement et respect exact de l\'énoncé.',
        '4. Affirmations non vérifiées : signale-les comme hypothèses.',
        'Certaines positions contiennent la critique des autres par leur auteur : les étiquettes (A, B…) citées dans ces critiques sont propres à chaque critique et ne correspondent pas aux étiquettes des positions.',
        'Tu peux construire une réponse corrigée qui combine les meilleurs éléments, si elle est mieux justifiée.',
        'Rends : « Conclusion », « Justification », « Désaccords restants », « Incertitudes », « Confiance (faible/moyenne/élevée) », puis la réponse au format exigé.',
        FORMAT[task.type],
      ].join('\n'),
    },
    { role: 'user', content: `## Tâche\n${taskStatement(task)}\n\n## Positions\n${pos}\n\n## Critiques\n${crit}` },
  ];
}

// Correction par le même modèle, à partir du résultat mesuré de la vérification (pas d'autre IA).
export function retryMessages(task, first) {
  return [
    ...solveMessages(task),
    { role: 'assistant', content: first.text },
    {
      role: 'user',
      content: `[Vérification exécutée par le système] ${first.evidence}\nCorrige ta réponse si nécessaire (si le problème vient du script de vérification et non de la réponse, dis-le). Respecte le format exigé.`,
    },
  ];
}
