// Génère des fichiers de configuration de routage prêts à coller.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const EXPLORER_AGENT = `---
name: explorateur
description: À utiliser de manière proactive pour toute exploration en lecture seule du code (trouver des fichiers, lire, chercher un symbole, résumer un module). Ne modifie rien.
tools: Read, Grep, Glob
model: haiku
---

Tu explores le code en lecture seule et tu rends un résumé court et factuel :
chemins de fichiers, lignes pertinentes, réponse directe à la question posée.
`;

function share(res, keys) {
  const part = res.byCategory.filter((c) => keys.includes(c.key)).reduce((n, c) => n + c.value, 0);
  return res.total.value > 0 ? part / res.total.value : 0;
}

// Retourne la liste des fichiers proposés : [{ path, content, why }].
export function buildConfigs(res) {
  const files = [];
  const hasClaude = res.bySource.some((s) => s.key === 'claude-code');
  const hasCodex = res.bySource.some((s) => s.key === 'codex');
  const reasoningShare = share(res, ['raisonnement']);
  const explorationShare = share(res, ['exploration', 'simple']);

  if (hasClaude) {
    // opusplan : Opus pour planifier, Sonnet pour exécuter. Si le raisonnement pèse peu, Sonnet partout suffit.
    const mainModel = reasoningShare >= 0.25 ? 'opusplan' : 'sonnet';
    files.push({
      recommendation: `claude-model-${mainModel}`,
      path: 'claude-code/settings.json',
      content: JSON.stringify({ model: mainModel }, null, 2) + '\n',
      why: `À fusionner dans ~/.claude/settings.json (ou .claude/settings.json du projet). Raisonnement = ${Math.round(reasoningShare * 100)} % du coût → modèle principal « ${mainModel} ».`,
    });
    if (explorationShare > 0.05) {
      files.push({
        recommendation: 'claude-subagent-explorateur',
        path: 'claude-code/agents/explorateur.md',
        content: EXPLORER_AGENT,
        why: `À copier dans ~/.claude/agents/. Exploration et échanges courts = ${Math.round(explorationShare * 100)} % du coût : un sous-agent Haiku les prend en charge.`,
      });
    }
  }
  if (hasCodex) {
    files.push({
      recommendation: 'codex-profiles',
      path: 'codex/config.toml',
      content: [
        '# À fusionner dans ~/.codex/config.toml',
        '# Effort de raisonnement moyen par défaut ; profil « explore » pour les tâches de lecture.',
        'model_reasoning_effort = "medium"',
        '',
        '[profiles.explore]',
        'model_reasoning_effort = "low"',
        '',
        '[profiles.profond]',
        'model_reasoning_effort = "high"',
        '',
        '# Usage : codex --profile explore "où est géré le login ?"',
        '',
      ].join('\n'),
      why: `À fusionner dans ~/.codex/config.toml. Exploration et échanges courts = ${Math.round(explorationShare * 100)} % du coût.`,
    });
  }
  return files;
}

export function writeConfigs(dir, files) {
  for (const f of files) {
    const full = join(dir, f.path);
    mkdirSync(join(full, '..'), { recursive: true });
    writeFileSync(full, f.content);
  }
  const readme = ['# Configuration de routage générée par Routiva Audit', '', ...files.map((f) => `- \`${f.path}\` : ${f.why}`), ''].join('\n');
  writeFileSync(join(dir, 'LISEZMOI.md'), readme);
}
