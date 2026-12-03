# Routiva Audit

**Ce qu'il faut changer dans votre usage de Claude Code et Codex, et la preuve que ça a marché.**
100 % local, métadonnées seulement, aucune donnée envoyée par défaut.

> Statut : prototype v0.1, non publié sur npm. Tests sur données synthétiques uniquement.

```bash
npx routiva-audit --billing claude-code=abonnement,codex=api --config ./routiva-config
# ... appliquez la configuration qui vous convient, travaillez une semaine ...
npx routiva-audit            # mesure automatiquement l'avant/après
```

## Ce que fait l'outil (cinq choses, pas plus)

1. **Lit vos sessions Claude Code et Codex sur votre disque.** Uniquement des métadonnées : modèle, compteurs de tokens, noms d'outils, horaires, longueur des messages. Le texte des conversations et votre code ne sont ni conservés, ni analysés, ni envoyés.
2. **Forfait ou API ?** Pour chaque fournisseur, ce que votre usage vaudrait au tarif API sur un mois, face au prix des abonnements.
3. **Les 3 causes de dépense les plus coûteuses** : gros modèle sur des tâches de lecture, cache mal réutilisé, contexte qui gonfle, sessions marathon, anciennes versions de modèles, boucles d'exploration. Chaque cause vient avec sa preuve chiffrée et son niveau de fiabilité.
4. **Une configuration prête à coller par cause** (`--config`) : `settings.json` et sous-agent d'exploration pour Claude Code, profils pour Codex. Rien n'est appliqué à votre place.
5. **La mesure avant/après.** Relancez l'outil 7 jours après avoir généré une configuration : il détecte si vous l'avez appliquée et compare les deux périodes.

### Et une seconde IA ?

Routiva découpe vos sessions en tâches et repère celles où une relecture par un second modèle aurait probablement valu son coût : surtout les **boucles de correction** (modifier, lancer les tests, re-modifier, plusieurs fois), et dans une moindre mesure les longs plans suivis d'une grosse implémentation ou les corrections que vous avez dû relancer. Pour tout le reste (lecture, modifications réussies du premier coup), il répond « non ». Le verdict est étiqueté `[hypothèse non prouvée]` : les probabilités utilisées sont des hypothèses tant que notre benchmark ne les a pas mesurées (`--second-opinion-params` charge des valeurs mesurées). Jamais de débat à plusieurs tours.

## Chaque chiffre dit ce qu'il est

| Étiquette | Signification |
|---|---|
| `[observé]` | Lu tel quel dans vos journaux (appels, sessions, tokens). |
| `[estimé]` | Tokens × tarif public de l'API, à la date indiquée. C'est votre facture seulement si vous payez à l'API. |
| `[couvert par abonnement]` | Même calcul, mais l'usage est inclus dans votre forfait : **ce n'est pas une dépense**. |
| `[simulé]` | Les mêmes tokens recalculés avec un autre modèle. Borne haute, sans garantie de qualité. Pour un abonné : exprimé en part de consommation, jamais en dollars. |
| `[constaté]` | Écart mesuré entre deux périodes réelles. Une variation, pas une cause. |
| `[hypothèse non prouvée]` | Recommandation fondée sur des signaux indirects (seconde opinion). |

Déclarez votre mode de paiement avec `--billing api|abonnement|inconnu` (par défaut : inconnu), éventuellement par outil : `--billing claude-code=abonnement,codex=api`.

## Options

```
--since <durée>          7d, 30d (défaut), 12w, all
--source <id>            claude-code, codex ou all
--billing <mode>         api, abonnement, inconnu (ou par outil)
--config <dossier>       écrit la configuration de routage prête à coller
--compare-at <date>      mesure avant/après une date précise (AAAA-MM-JJ)
--out <fichier.md>       écrit aussi le rapport dans un fichier
--json                   sortie JSON, chaque chiffre avec sa nature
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
- Zéro dépendance npm.

## Développement

```bash
npm test               # tests sur données synthétiques (node:test)
npm run audit:demo     # rapport sur les journaux synthétiques de test/fixtures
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
