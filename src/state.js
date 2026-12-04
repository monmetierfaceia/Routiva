// État local (jamais envoyé) : se souvenir des configurations générées pour mesurer
// automatiquement l'avant/après au retour de l'utilisateur. Stocké dans ~/.routiva/state.json,
// créé uniquement quand l'utilisateur génère une configuration (--config). --forget l'efface.
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

export function stateDir(home) {
  return join(home, '.routiva');
}

export function loadState(home) {
  try {
    return JSON.parse(readFileSync(join(stateDir(home), 'state.json'), 'utf8'));
  } catch {
    return { configs: [] };
  }
}

export function recordConfig(home, { at = new Date().toISOString(), recommendations }) {
  const state = loadState(home);
  state.configs.push({ at, recommendations });
  mkdirSync(stateDir(home), { recursive: true });
  writeFileSync(join(stateDir(home), 'state.json'), JSON.stringify(state, null, 2) + '\n');
  return state;
}

export function lastConfig(state) {
  return state.configs.length ? state.configs[state.configs.length - 1] : null;
}

// Une recommandation est « appliquée » si son effet est visible dans les fichiers de
// configuration de l'utilisateur. On ne lit que les clés nécessaires, jamais d'autre contenu.
export function detectApplied(recommendations, { home, claudeDirs = [], codexDirs = [], cwd = process.cwd() }) {
  const applied = [];
  for (const r of recommendations || []) {
    if (r === 'claude-subagent-explorateur') {
      const dirs = [...claudeDirs.map((d) => join(d, 'agents')), join(cwd, '.claude', 'agents')];
      if (dirs.some((d) => existsSync(join(d, 'explorateur.md')) || existsSync(join(d, 'explorer.md')))) applied.push(r);
    } else if (r.startsWith('claude-model-')) {
      const want = r.slice('claude-model-'.length);
      const files = [...claudeDirs.map((d) => join(d, 'settings.json')), join(cwd, '.claude', 'settings.json')];
      for (const f of files) {
        try {
          if (JSON.parse(readFileSync(f, 'utf8')).model === want) {
            applied.push(r);
            break;
          }
        } catch {
          // absent ou illisible
        }
      }
    } else if (r === 'codex-profiles') {
      for (const d of codexDirs) {
        try {
          if (/\[profiles\.explore\]/.test(readFileSync(join(d, 'config.toml'), 'utf8'))) {
            applied.push(r);
            break;
          }
        } catch {
          // absent
        }
      }
    }
  }
  return applied;
}

export const daysBetween = (a, b) => Math.floor((Date.parse(b) - Date.parse(a)) / 86400e3);
