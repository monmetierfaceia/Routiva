// Modèles SIMULÉS pour tester la chaîne complète sans clé ni réseau (--dry-run et tests).
// Les chiffres produits avec ce simulateur ne mesurent RIEN sur les vrais modèles : étiquette « simulé ».
import { rng } from './modes.js';

function findTask(tasks, messages) {
  const user = messages.find((m) => m.role === 'user')?.content || '';
  return tasks.find((t) => user.includes(t.prompt));
}

function solveText(task, correct, rand) {
  if (task.type === 'code') {
    const body = correct ? task.solution : `def ${task.entry}(*args, **kwargs):\n    return None`;
    return `Voici ma solution.\n\`\`\`python\n${body}\n\`\`\``;
  }
  if (task.type === 'math' || task.type === 'data') {
    const wrong = `${Number.parseInt(task.answer, 10) + 1 + Math.floor(rand() * 5)}`;
    const ans = correct ? task.answer : wrong;
    // Un modèle qui se trompe écrit parfois un script juste qui révèle son erreur.
    const printed = correct || rand() < 0.5 ? task.answer : wrong;
    return `Raisonnement…\nRÉPONSE FINALE : ${ans}\nVÉRIFICATION :\n\`\`\`python\nprint(${JSON.stringify(printed)})\n\`\`\``;
  }
  return `RÉPONSE FINALE : ${correct ? task.answer : 'Inconnu'}`;
}

// skills : { 'mock:a': 0.6, ... } probabilité de répondre juste au premier jet.
export function makeSimulator(tasks, skills, seed = 1) {
  const rand = rng(seed);
  return (messages, model) => {
    const task = findTask(tasks, messages);
    if (!task) return 'RÉPONSE FINALE : ?';
    const sys = messages[0].content;
    const user = messages.find((m) => m.role === 'user').content;
    const p = skills[`mock:${model}`] ?? skills[model] ?? 0.5;
    if (sys.startsWith('Tu es un expert rigoureux')) return solveText(task, rand() < p, rand);
    // Critique, relecture ou arbitrage : on choisit la proposition dont la vérification système est bonne.
    const blocks = user.split(/### (?:Proposition|Position) /).slice(1);
    const good = blocks.find((b) => /(\d+)\/\1 réussis|cohérent avec/.test(b));
    if (good) return good.replace(/^[A-Z]\n/, '').replace(/\[Vérification exécutée[\s\S]*$/, '');
    return solveText(task, rand() < p, rand);
  };
}
