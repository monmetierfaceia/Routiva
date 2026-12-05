# Routiva Audit

*[English version](README.md)*

**Vous utilisez Claude Code ou Codex ? Routiva vous dit ce qu'il faut changer pour consommer moins, puis mesure si ça a marché.**

- 🔒 **Rien ne quitte votre ordinateur.** L'analyse se fait en local, sur des métadonnées (modèle, compteurs de tokens, noms d'outils, horaires). Le texte de vos conversations et votre code ne sont ni conservés, ni analysés, ni envoyés. Aucune connexion réseau par défaut, aucune dépendance npm.
- ⏱️ **Une commande, sans compte ni installation durable** (Node.js 18.17 ou plus récent, Windows, macOS ou Linux) :

```bash
npx github:monmetierfaceia/Routiva
```

> Statut : prototype v0.1. Rapport en français. Testé sur des données synthétiques et sur les journaux Claude Code d'un membre de l'équipe ; Codex validé sur la structure publique de ses journaux.

## En 60 secondes

1. **Vérifiez Node.js** (18.17 ou plus récent) : `node --version`. Pas de Node ? Installez la version LTS depuis [nodejs.org](https://nodejs.org).
2. **Lancez** dans n'importe quel terminal (Terminal macOS, shell Linux, PowerShell ou cmd sous Windows), depuis n'importe quel dossier :
   ```bash
   npx github:monmetierfaceia/Routiva --lang fr
   ```
   npx demande une fois d'installer le paquet (répondez `y`). Il est téléchargé depuis GitHub et l'analyse prend quelques secondes.
3. **Lisez le rapport** affiché : où part votre budget, puis les causes principales et quoi changer.
4. **En option :**
   - Abonné à Claude ou ChatGPT ? Ajoutez `--billing claude-code=abonnement` (ou `codex=abonnement`) : rien ne sera présenté comme une dépense.
   - Besoin des fichiers prêts à coller ? Ajoutez `--config ./routiva-config`.
   - Revenez dans 7 jours avec la même commande : Routiva mesure ce qui a changé.

Rien trouvé ? Routiva indique où il a cherché. Si vos journaux sont ailleurs (autre compte, WSL, conteneur), ajoutez `--claude-dir <dossier>` ou `--codex-dir <dossier>`.

## Ce que vous obtenez

1. **Où part votre budget**, par outil, modèle et type de travail, en dollars si vous payez à l'API, en part de quota si vous êtes abonné.
2. **Forfait ou API ?** Ce que votre usage vaudrait au tarif API sur un mois, face au prix des abonnements Claude et ChatGPT.
3. **Les 3 causes principales** de votre consommation (gros modèle sur des tâches de lecture, cache mal réutilisé, contexte qui gonfle, mode rapide, sessions marathon...), avec la preuve chiffrée.
4. **Des fichiers de configuration prêts à coller** (`--config ./routiva-config`). Rien n'est appliqué à votre place.
5. **La preuve que ça a marché** : relancez la même commande une semaine plus tard, Routiva compare automatiquement avant et après.

Et une réponse honnête à « une seconde IA vaudrait-elle le coup ? », qui est souvent « non ». La règle par défaut : une IA et une vérification exécutée (tests, build) ; une seconde IA seulement quand cette vérification échoue.

```bash
# Dites-lui comment vous payez (sinon les montants sont des équivalents API) :
npx github:monmetierfaceia/Routiva --lang fr --billing claude-code=abonnement,codex=api --config ./routiva-config
```

## Exemple de sortie

*Exemple fictif, généré à partir des données de test du dépôt (`npm run audit:demo`).*

```markdown
## Où part votre budget

- claude-code : 0,84 $ [couvert par abonnement], équivalent API d’un usage couvert par votre abonnement : ce n’est pas une dépense
- codex : 0,04 $ [estimé], coût API estimé
- claude-code, avec un routage adapté : consommation pondérée au tarif API réduite de 70 % [simulé], soit du quota préservé, pas de l'argent.

## Les causes principales et quoi changer

### 1. Un modèle haut de gamme fait du travail de lecture
- Constat : 14 appels de lecture/recherche ou d'échange court (35 % de la valeur totale) passent par un modèle plus cher que nécessaire. [observé]
- Gain possible : 34 % de la consommation [simulé]
- À faire : Déléguer l'exploration à un sous-agent sur un petit modèle.
- Prêt à coller : fichier `claude-code/agents/explorateur.md` (avec --config)
- Fiabilité du diagnostic : moyenne
```

## Chaque chiffre dit ce qu'il est

| Étiquette | Signification |
|---|---|
| `[observé]` | Lu tel quel dans vos journaux (appels, sessions, tokens). |
| `[estimé]` | Tokens × tarif public de l'API, à la date indiquée. C'est votre facture seulement si vous payez à l'API. |
| `[couvert par abonnement]` | Même calcul, mais l'usage est inclus dans votre forfait : **ce n'est pas une dépense**. |
| `[simulé]` | Les mêmes tokens recalculés avec un autre modèle. Borne haute, sans garantie de qualité. Pour un abonné : en part de consommation, jamais en dollars. |
| `[constaté]` | Écart mesuré entre deux périodes réelles. Une variation, pas une cause. |
| `[hypothèse non prouvée]` | Recommandation fondée sur des signaux indirects (seconde opinion). |

## Options

```
--since <durée>          7d, 30d (défaut), 12w, all
--source <id>            claude-code, codex ou all
--billing <mode>         api, abonnement, inconnu (ou par outil)
--config <dossier>       écrit la configuration de routage prête à coller
--compare-at <date>      mesure avant/après une date précise (AAAA-MM-JJ)
--out <fichier.md>       écrit aussi le rapport dans un fichier
--json                   sortie JSON, chaque chiffre avec sa nature
--lang <en|fr>           langue du rapport (défaut : celle du système, sinon anglais)
--prices <fichier.json>  remplace la grille tarifaire (format de src/prices.json)
--second-opinion-params <fichier.json>  probabilités et seuils mesurés de la seconde opinion
--claude-dir / --codex-dir   dossiers à analyser
--share-anonymous-stats  envoie un signal anonyme (voir plus bas)
--show-anonymous-stats   affiche ce signal sans l'envoyer
--forget                 supprime ~/.routiva
```

Dossiers lus par défaut : `$CLAUDE_CONFIG_DIR` ou `~/.claude` et `~/.config/claude` (sous-dossier `projects/`), `$CODEX_HOME` ou `~/.codex` (`sessions/` et `archived_sessions/`).

## Confidentialité

- Aucune connexion réseau par défaut.
- Fichiers écrits : seulement ceux que vous demandez (`--out`, `--config`), plus `~/.routiva/state.json` (date et identifiants des recommandations générées, pour la mesure avant/après) et `~/.routiva/install-id` (seulement si vous activez ou affichez le signal anonyme). `--forget` efface tout.
- **Signal anonyme (opt-in)** : `--share-anonymous-stats` ou `ROUTIVA_TELEMETRY=1`. Il contient uniquement des tranches (nombre d'appels, valeur, % d'économie simulée), les identifiants des causes détectées, et des booléens (configuration générée, recommandation appliquée, avant/après mesuré, seconde opinion recommandée, lien Council affiché). Jamais de chemin, de nom de projet, de modèle ou de montant exact. Lancez `--show-anonymous-stats` pour le voir avant tout envoi.
- Tant qu'aucun point de collecte n'est configuré (le cas par défaut), `--share-anonymous-stats` n'envoie rien : il affiche le signal et un lien vers un ticket GitHub pré-rempli, que vous relisez et envoyez vous-même. Ce ticket est public et lié à votre compte GitHub.
- Zéro dépendance npm.

## Développement

```bash
npm test               # tests sur données synthétiques (node:test), aussi lancés sur Linux, Windows et macOS à chaque PR
npm run audit:demo     # rapport sur les journaux synthétiques de test/fixtures
npm run usages         # compte les utilisations qualifiées à partir des signaux partagés (tickets GitHub usage-signal)
```

Ajouter un outil : un module dans `src/adapters/` (contrat dans [docs/cahier-des-charges-mvp.md](docs/cahier-des-charges-mvp.md#51-contrat-dadaptateur)), enregistré dans `src/adapters/index.js`.

Variables d'environnement :

| Variable | Rôle |
|---|---|
| `ROUTIVA_INTERNAL=1` | **Obligatoire pour l'équipe Routiva** : marque le signal comme interne, jamais compté comme utilisation qualifiée. `CI` et `GITHUB_ACTIONS` ont le même effet. |
| `ROUTIVA_TELEMETRY_URL` | Point de collecte (vide par défaut : rien n'est envoyé). Ex. `https://<projet>.supabase.co/rest/v1/audit_events` |
| `ROUTIVA_TELEMETRY_KEY` | Clé publique du point de collecte (droit d'insertion seulement). Jamais dans le code. |
| `ROUTIVA_COUNCIL_WAITLIST_URL` | Lien de liste d'attente « Council » (https uniquement). Vide par défaut : aucun lien affiché. Affiché seulement quand une seconde opinion est recommandée. |

Le schéma de collecte et les vues de suivi (utilisations qualifiées, critère d'arrêt) sont dans `supabase/migrations/`. Le cahier des charges du MVP est dans [docs/cahier-des-charges-mvp.md](docs/cahier-des-charges-mvp.md).

## Licence

MIT
