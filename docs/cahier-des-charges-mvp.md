# Cahier des charges du MVP — Routiva Audit

Version 0.1 · 3 décembre 2026 · Pôle Produit & Tech
Statut : proposition de travail. À réviser quand l'étude concurrentielle et l'étude des besoins (livrables 1 et 2) seront livrées.

## 1. Problème et promesse

Positionnement retenu (étude « Routiva Audit — Concurrence, besoins, positionnement et risques », 03/12/2026) : **« ce qu'il faut changer, et la preuve que ça a marché »**, pour les développeurs qui utilisent au moins deux outils (Claude Code et Codex).

Ce que Routiva Audit n'est pas :
- un compteur de tokens : ccusage le fait déjà très bien (≈ 12 700 étoiles, ≈ 20 outils) ;
- le diagnostic intégré de Claude Code (`/usage` et ses recommandations) : il couvre Claude Code seul ;
- un routeur.

Ce qui reste libre et que le MVP doit faire mieux que quiconque :
1. **la preuve constatée** qu'un changement a fait économiser (avant/après d'une recommandation appliquée) ;
2. **le choix entre forfaits et API**, entre fournisseurs ;
3. des chiffres qui disent toujours ce qu'ils sont (observé, estimé, couvert par abonnement, simulé, constaté).

Promesse, en une commande et sans rien envoyer :

> « Voici ce qu'il faut changer dans votre usage de Claude Code et Codex, le fichier prêt à coller, et, une semaine plus tard, ce que ce changement vous a réellement fait gagner. »

**Critère d'arrêt** : sur les 100 premières installations qualifiées, au moins 20 % appliquent une recommandation et au moins 25 % reviennent à J+7. Sinon, arrêt et réexamen. Les deux mesures sont instrumentées (section 7).

## 2. Les cinq fonctions du MVP (et rien d'autre)

| # | Fonction | Pourquoi elle est indispensable | Critère d'acceptation |
|---|---|---|---|
| F1 | **Lecture locale** des sessions Claude Code **et** Codex, métadonnées seulement | Le multi-outils est la différence ; la confidentialité est la condition d'entrée | Dossiers par défaut lus sans configuration ; aucun texte de conversation ou de code conservé (test automatisé) ; 200 000 appels analysés en moins de 5 s |
| F2 | **Forfait ou API ?** par fournisseur | Question à 100–200 $/mois que personne ne traite entre fournisseurs | Projection mensuelle étiquetée « estimé », comparaison aux forfaits datés, jamais d'affirmation qu'un usage « tient » dans un quota non publié |
| F3 | **Les 3 causes de dépense les plus coûteuses**, avec preuve chiffrée | Le « pourquoi », limité à ce qui pèse | Au plus 3 causes, classées par valeur concernée ; seuil de matérialité de 5 % ; fiabilité affichée |
| F4 | **Une recommandation exportable par cause** (`--config`) | Passer du constat à l'action en 2 minutes, sans écriture automatique | Fichiers valides + LISEZMOI ; rien n'est appliqué sans l'utilisateur |
| F5 | **Mesure avant/après à J+7** | La seule économie crédible est celle qu'on constate | Déclenchée automatiquement au retour de l'utilisateur après une configuration générée (ou `--compare-at`) ; étiquetée « constaté » ; avertit sous 20 appels par période et rappelle qu'une variation n'est pas une cause |

**Ajout du 03/12/2026, rattaché à F3/F4 : la recommandation « seconde opinion »** (pont vers Council, décision COO sur la base de l'étude « Routiva Council » du pôle Stratégie). Voir section 4.5.

Le reste du rapport (répartition par modèle, type de travail, sessions les plus coûteuses) n'est là que pour étayer ces cinq fonctions.

**Hors périmètre v0.1, à décider sur données** : tableau de bord web, comptes, application automatique, autres outils (Cursor…), mesure de qualité des réponses, rejeu d'échantillons, base agrégée « ce qui marche par profil », import de factures, prix des crédits Codex saisi par l'utilisateur.

## 3. Utilisateur cible du MVP

Développeur qui utilise au moins deux outils parmi Claude Code, Codex et Cursor, ou qui hésite entre forfait et API ; il les utilise plusieurs fois par semaine, en abonnement (il bute sur les limites de quota) ou à l'API (il paie au token). Il est à l'aise avec `npx`. Ce choix sera revu avec le livrable 2.

## 4. Fiabilité des chiffres

### 4.1 Nature de chaque chiffre

| Nature | Définition | Exemple dans le rapport |
|---|---|---|
| **observé** | Compteur lu tel quel dans les journaux | 2 sessions, 28 appels |
| **exact** | Montant réellement facturé, connu avec certitude | Non produit en v0.1 : les journaux locaux ne contiennent pas la facture |
| **estimé** | Tokens relevés × tarif public API à une date donnée | « Coût API estimé : 12,40 $ » (utilisateur qui paie à l'API) |
| **couvert par abonnement** | Même calcul, mais l'usage est inclus dans un forfait : ce n'est pas une dépense | « Valeur équivalente API, couverte par votre abonnement » |
| **simulé** | Mêmes tokens recalculés avec un autre modèle | « Avec un routage adapté : −70 % (borne haute) » |
| **constaté** | Écart mesuré entre deux périodes réelles | « Valeur par appel : −35 % depuis le 15/11 » |

Règle absolue : aucun montant n'est affiché sans son étiquette, et le coût théorique d'un abonné n'est jamais appelé « dépense ». Pour un outil déclaré en abonnement, les gains simulés sont exprimés en part de consommation (quota préservé), jamais en dollars. Un test automatisé vérifie que chaque ligne de montant du rapport porte une étiquette.

### 4.2 Mode de facturation

L'utilisateur le déclare (`--billing api|abonnement|inconnu`, éventuellement par outil). Par défaut c'est « inconnu » et le libellé dit « valeur équivalente au tarif API (votre facture réelle seulement si vous payez à l'API) ». On ne devine pas le mode de facturation à partir des journaux : rien d'assez fiable ne le permet.

Cas à couvrir ensuite : crédits prépayés (même calcul que l'API, solde non connu), multi-fournisseurs (déjà géré par outil), forfaits avec quotas (traduire la simulation en « quota préservé » plutôt qu'en dollars ; la règle de conversion reste à établir car les quotas ne sont pas publiés en tokens).

### 4.3 Méthodes de calcul

- **Valeur d'un appel** = entrée × tarif entrée + sortie × tarif sortie + écriture cache 5 min × 1,25 × tarif entrée + écriture cache 1 h × 2 × tarif entrée + lecture cache × tarif lecture, le tout × 2 en mode rapide (`usage.speed = "fast"`). Paliers long contexte gérés (ex. Haiku 5.5 au-delà de 100 000 tokens). Les tokens de réflexion (`output_tokens_details.thinking_tokens`) sont déjà inclus dans la sortie : ils sont affichés, pas ajoutés.
- **Tarifs** : `src/prices.json`, avec date de vérification, source, et un indicateur `verified`. Tarifs Anthropic vérifiés le 03/12/2026 sur la page officielle. Tarifs OpenAI **non vérifiés** (la page officielle n'a pas pu être lue en entier) : le rapport affiche la part de la valeur qui en dépend. Les modèles inconnus sont comptés à 0 et listés.
- **Classement d'un appel** (heuristique, sur métadonnées) : outils en lecture seule → exploration ; outils d'édition ou de commande → édition ; aucun outil et réponse courte → échange court ; sinon → raisonnement. Les outils inconnus (MCP…) sont classés « édition » par prudence.
- **Simulation** : niveau nécessaire par type de travail (exploration et échange court → petit modèle, édition → modèle moyen, raisonnement → niveau actuel conservé). Jamais de montée en gamme. À niveau égal, version la plus récente de la même famille si elle est moins chère.
- **Hypothèses de la simulation**, toutes écrites dans le rapport : mêmes tokens avec un autre modèle (faux en pratique : un petit modèle peut faire plus d'allers-retours), cache conservé (faux si on change de modèle en cours de session). C'est pourquoi c'est une **borne haute**.
- **Avant/après** : valeur moyenne par appel et par session sur chaque période. La comparaison n'est significative qu'au-delà de 20 appels par période, et elle ne dit rien de la cause (le type de travail a pu changer).

### 4.4 Comment comparer des stratégies sans promettre d'économies théoriques (piste v0.2+)

1. Simulation (borne haute) pour choisir quoi essayer.
2. Application volontaire de la configuration par l'utilisateur.
3. Mesure constatée après 1 à 2 semaines, normalisée par type de travail (valeur par appel d'édition avant/après, etc.).
4. Indicateurs de qualité observables sans lire le contenu : nombre d'appels par session pour une tâche, taux de reprises (mêmes fichiers réédités), sessions abandonnées. À valider : ce ne sont que des indices.

### 4.5 Seconde opinion : quand une seconde IA vaut probablement son coût, et quand non

Fondement (étude Council du 03/12/2026) : à calcul égal, le débat entre IA ne fait en général pas mieux qu'un vote ; les gains mesurés viennent d'une revue par un modèle différent **suivie d'une vérification exécutable** (tests), surtout sur du code. Routiva ne recommande donc qu'une relecture unique par un modèle d'une autre famille, jamais un débat multi-tours. « Ne pas ajouter de seconde IA » est une sortie normale, affichée comme telle.

**1. Découpage en tâches.** Une tâche = une demande humaine dans une session (champ `turn` des appels normalisés). Uniquement des métadonnées : outils appelés et leur ordre, compteurs de tokens, longueur du message suivant, et deux signaux de résultat objectifs proposés par le pôle Stratégie :
- **erreurs d'outils** : drapeau `is_error` des résultats d'outils Claude Code (refus de l'utilisateur compris), code de sortie non nul des commandes Codex. La sortie elle-même n'est jamais lue ;
- **corrections ratées sur le même fichier** : un fichier re-modifié après une exécution, dans la même tâche. Les chemins sont réduits à une empreinte SHA-256 tronquée, en mémoire, jamais affichée ni envoyée.

Pistes écartées pour la v0.x : commits annulés sous 7 jours (nécessite de lire le dépôt git), score de qualité de session à la ClaudeSavvy (idée de pondération reprise, pas le code), auto-évaluation par un modèle (jamais un signal de qualité). Pas d'orchestrateur : l'advisor natif de Claude Code et PAL MCP existent déjà.

**2. Profils de tâche** (le premier qui s'applique) :

| Profil | Détection | Revue envisagée | Valeur « évitable » observée |
|---|---|---|---|
| Lecture | aucune modification de fichier | aucune | — |
| Boucle de correction | ≥ 3 cycles « modifier → exécuter une commande → re-modifier », ou ≥ 2 corrections ratées sur un fichier déjà modifié dans la tâche | relecture du diff par un autre modèle, puis tests | appels à partir de la première reprise |
| Plan coûteux | réponse sans outil ≥ 3 000 tokens avant la première modification, puis ≥ 5 modifications | relecture du plan avant d'implémenter | implémentation qui suit le plan |
| Relance humaine | modifications, puis message suivant court (≤ 120 caractères) suivi de nouvelles modifications | relecture du résultat avant de le rendre | tâche de relance |
| Passe unique | modifications sans reprise | aucune | — |

Limites connues : une relance courte peut être « continue » plutôt qu'une correction (d'où une probabilité basse) ; les commandes ne sont pas toutes des tests ; Codex applique parfois ses modifications par une commande shell, ce qui masque des cycles.

**3. Rentabilité, par profil.** Gain espéré = probabilité qu'une revue évite la reprise (`pAvoid`) × valeur évitable observée. Coût d'une revue ≈ `reviewCalls` × appel médian de la tâche (même contexte). Revue jugée **probablement rentable** si, sur au moins 3 tâches, les reprises pèsent ≥ 5 % de la valeur totale et le gain espéré ≥ 1,5 × le coût. Sinon : « pas de revue », avec la raison.

**4. Étiquetage.** Reprises = observé ; coût des revues = estimé ; verdict = hypothèse non prouvée. Le rapport précise si les probabilités sont des hypothèses par défaut ou des mesures du benchmark.

**5. Branchement du benchmark.** Tous les seuils et probabilités sont dans `src/second-opinion-params.json` (`source: "hypothese"` aujourd'hui, `pAvoid` de 0,30 pour les boucles et 0,15 pour plans et relances). Le fil benchmark produit un fichier de même format avec `source: "benchmark"`, `version`, `protocol` et ses `pAvoid` / `reviewCalls` mesurés par profil ; il se charge avec `--second-opinion-params`, puis devient la valeur par défaut dans une version suivante. Un `pAvoid` mesuré proche de 0 fait passer le profil en « pas de revue » sans changer le code.

**6. Preuve après coup.** Si la revue est recommandée lors d'un `--config`, l'audit suivant détecte l'adoption (outil de revue multi-modèles connu, par exemple `mcp__pal__…`) et compare les **boucles de correction par session** avant/après (constaté). Mesure de quantité de reprises, pas de qualité : la qualité réelle relève du benchmark.

**6 bis. Valider l'angle sur des sessions réelles.** Le benchmark mesure la qualité sur des tâches contrôlées ; il ne peut pas dire si nos signaux de métadonnées prédisent les tâches où une revue aide. Pour cela, l'avant/après local compare aussi erreurs d'outils et corrections ratées par tâche, et le signal anonyme opt-in transmet uniquement le **sens** de la variation (baisse, stable, hausse) des boucles et des erreurs, et si la revue a été adoptée. Vue `validation_seconde_opinion` : corrélation observée, pas causalité.

**6 ter. Règle « une IA + vérification exécutée » (04/12/2026, issue du benchmark, hypothèse non prouvée).** Une seule IA, suivie d'une vérification exécutée (tests, build, linter) ; une seconde IA seulement quand cette vérification échoue. Calcul sur métadonnées : une tâche de modification est « vérifiée » si une commande est exécutée après la première modification, « en échec » si l'une de ces commandes échoue (code de sortie non nul ou erreur d'outil). Une commande lancée avant toute modification est un diagnostic, pas une vérification. Trois conseils possibles : `add-verification` (au moins 50 % des tâches de modification sans vérification : ajouter des tests avant toute seconde IA), `conditional-review` (coût d'une revue réservée aux tâches en échec, comparé à une revue systématique), `too-few` (moins de 3 tâches de modification). Seuils dans `src/second-opinion-params.json` (`verification`). Le signal anonyme transmet le code du conseil (`verification_rule`), jamais les valeurs.

**7. Liste d'attente Council** : lien affiché uniquement si `ROUTIVA_COUNCIL_WAITLIST_URL` (https) est défini **et** qu'une revue est jugée rentable pour au moins un profil. Vide par défaut, rien de public. Le signal anonyme indique si le lien a été affiché et quels profils ont été jugés rentables ; les clics se comptent sur la page de destination. Un clic n'est jamais une utilisation qualifiée.

## 5. Architecture

```
bin/routiva-audit.js        point d'entrée (npx)
src/cli.js                  options, orchestration, sorties
src/adapters/               un module par outil (contrat ci-dessous)
  claude-code.js, codex.js, jsonl.js, index.js
src/pricing.js + prices.json   grille tarifaire versionnée, surchargeable
src/classify.js             type de travail de chaque appel
src/analyze.js              agrégats, simulation, avant/après
src/diagnostics.js          règles de diagnostic indépendantes (3 causes max)
src/plans.js                forfait ou API, par fournisseur
src/second-opinion.js       boucles de correction, seconde opinion, lien Council
src/state.js                suivi local des configurations générées (avant/après J+7)
src/figures.js              natures des chiffres, modes de facturation
src/report.js               rapport Markdown étiqueté
src/config-gen.js           fichiers de configuration prêts à coller
src/telemetry.js            signal anonyme opt-in
supabase/migrations/        table de collecte + vues des utilisations qualifiées
```

Choix techniques : Node.js ≥ 18.17, **zéro dépendance** (installation instantanée par `npx`, surface d'attaque minimale, rien à auditer chez des tiers), lecture des fichiers en flux ligne par ligne (pas de chargement complet en mémoire), tests avec `node:test`.

Réutiliser les sorties JSON de ccusage plutôt que nos lecteurs ? **Non pour la v0.1** : ccusage agrège par jour ou par session et ne fournit pas, par appel, les noms d'outils utilisés, indispensables au classement et au diagnostic ; il imposerait aussi une dépendance à installer. Nos lecteurs restent compatibles avec les mêmes dossiers et variables d'environnement. À réexaminer si un adaptateur devient coûteux à maintenir.

### 5.1 Contrat d'adaptateur

Un adaptateur exporte `id`, `label`, `defaultDirs(env)`, `discover(dirs, sinceMs)` et `parseFile(file)`. `parseFile` renvoie une liste d'appels normalisés :

```js
{ source, sessionId, project, timestamp, model,
  usage: { input, output, cacheWrite, cacheRead },   // tokens, cache séparé
  tools: ['Read', 'Edit'],                             // noms d'outils seulement
  promptChars, outputChars,                            // longueurs, jamais le texte
  subagent }
```

Ajouter un outil = ajouter un fichier dans `src/adapters/` et l'enregistrer dans `index.js`. Le reste du pipeline ne change pas.

### 5.2 Formats de journaux (faisabilité)

| | Claude Code | Codex CLI |
|---|---|---|
| Emplacement | `~/.claude/projects/<projet>/<session>.jsonl` et `~/.config/claude/projects/` ; `CLAUDE_CONFIG_DIR` (liste séparée par des virgules) | `~/.codex/sessions/AAAA/MM/JJ/rollout-*.jsonl` et `archived_sessions/` ; `CODEX_HOME` |
| Modèle | `message.model` des lignes `assistant` | `payload.model` des lignes `turn_context` |
| Tokens | `message.usage` : `input_tokens`, `output_tokens`, `cache_creation_input_tokens` (ventilé dans `cache_creation.ephemeral_5m_input_tokens` / `ephemeral_1h_input_tokens`), `cache_read_input_tokens`, `speed`, `output_tokens_details.thinking_tokens` | `event_msg` / `token_count` : `info.last_token_usage` (`input_tokens` incluant `cached_input_tokens`, `output_tokens`) |
| Déduplication | Une réponse = plusieurs lignes qui partagent `message.id` + `requestId`, y compris d'un fichier à l'autre | `token_count` répété avec le même `total_token_usage.total_tokens` |
| Outils | blocs `tool_use` (`name`) | `response_item` `function_call` (`name`) |
| Pièges connus | Lignes `<synthetic>` à ignorer ; sous-agents dans `projects/<projet>/<session>/subagents/*.jsonl` ; résumés de compaction (`isCompactSummary`) et sorties de commandes (messages commençant par une balise) qui ne sont pas des demandes humaines ; écritures en cache 1 h (2 × le prix d'entrée, 97 % des écritures dans le journal testé) ; rétention de 30 jours par défaut (`cleanupPeriodDays`) | Pas de `token_count` avant le 06/09/2025 ; journaux anciens sans modèle ; copies compressées `.jsonl.zst` non lues en v0.1 ; sessions dupliquées (fork) à ne compter qu'une fois (non traité en v0.1) |

Niveau de preuve : **lecteur Claude Code testé le 03/12/2026 sur de vrais journaux d'un utilisateur interne** (métadonnées seulement) ; cinq écarts corrigés et couverts par des tests de régression synthétiques (`test/regressions-journaux-reels.test.js`). Le total `totalCostUSD` que Claude Code conserve peut servir de repère de contrôle (écart attendu faible pour un utilisateur API), jamais de vérité. Codex n'a pas encore été testé sur de vrais journaux. Mise à jour du 04/12/2026, d'après le code public d'openai/codex (`codex-rs/history/src/rollout_payload.rs`, `codex-rs/rollout/src/policy.rs`) : chaque ligne est `{ timestamp, ordinal, type, payload }` ; les versions récentes écrivent une ligne `token_usage_record` par réponse (`response_id`, `model`, `usage`), qui fait foi et sert de clé de dédoublonnage, les `token_count` du même journal étant alors ignorés ; `exec_command_end` donne le code de sortie des commandes ; les messages « user » techniques (`<environment_context>`, AGENTS.md) n'ouvrent pas de tâche ; les très anciens journaux sans enveloppe ni compteur de tokens sont signalés comme tels (`test/codex-formats.test.js`, fixtures `test/fixtures/codex-formats/`). Validation initiale (03/12/2026) sur la structure publique du format, lue dans `codex-rs/protocol/src/protocol.rs` du dépôt public openai/codex : `TokenUsage` (`input_tokens` incluant `cached_input_tokens`, `cache_write_input_tokens`, `output_tokens` incluant `reasoning_output_tokens` d'après `blended_total()`), `TokenUsageInfo`, sessions dupliquées (`forked_from_id`, historique recopié compté une fois), sorties de commandes au format texte « Exit code: N » ou JSON (`test/codex-format-public.test.js`). Autres sources : emplacements, variables d'environnement, rétention et pièges Codex confirmés par la documentation publique de ccusage (lue le 03/12/2026). Les noms exacts des champs viennent de notre connaissance des formats et **doivent encore être confirmés sur un vrai journal récent** de chaque outil. C'est la première tâche de la v0.2 : un script local qui n'affiche que les noms de clés, jamais les valeurs.

## 6. Confidentialité et sécurité

- 100 % local. Aucune connexion réseau, sauf le signal anonyme si l'utilisateur l'active explicitement.
- Métadonnées seulement : le texte des conversations et le code ne sont jamais conservés en mémoire au-delà de la ligne en cours, ni écrits, ni envoyés. La sortie JSON n'inclut pas le détail des appels.
- Lecture seule des dossiers de l'outil (journaux, et pour le suivi trois clés de configuration : sous-agent présent, `model` de `settings.json`, profil `explore` de `config.toml`). Écriture uniquement là où l'utilisateur le demande (`--out`, `--config`) et dans `~/.routiva/` : `state.json` (date et identifiants des recommandations générées, créé par `--config`) et `install-id` (créé seulement si le signal anonyme est activé ou affiché).
- `--forget` supprime toutes les données locales de Routiva.
- Zéro dépendance : pas de risque de chaîne d'approvisionnement via npm.
- RGPD : l'identifiant d'installation est un UUID aléatoire, non lié à une personne, créé seulement à l'activation. Le signal ne contient ni IP stockée par nous, ni chemin, ni nom de projet, ni montant exact (tranches seulement). Il faudra une politique de confidentialité publiée avant d'ouvrir la collecte, et vérifier la journalisation des IP côté Supabase.
- Risque spécifique : un outil qui lit `~/.claude` inspire la méfiance. Réponse : code court et lisible, aucune dépendance, aucun réseau par défaut, `--show-anonymous-stats` pour voir exactement ce qui partirait.

## 7. Mesure de l'objectif et du critère d'arrêt

**Utilisation qualifiée** = un signal `audit_completed` avec `internal = false`, `report_delivered = true` et `meets_min_calls = true` (au moins 20 appels de modèle réels analysés), au plus une par installation et par jour. Vue `qualified_usages`.

**Recommandation appliquée** : lors d'un audit suivant, Routiva vérifie si l'effet de la configuration générée est visible dans les fichiers de l'utilisateur (sous-agent `explorateur.md` présent, clé `model` de `settings.json` égale à la recommandation, profil `explore` dans `config.toml`). Seules ces clés sont lues. Signal `reco_applied`.

**Retour à J+7** : une installation qualifiée qui renvoie un signal 7 jours ou plus après son premier. Le CLI le favorise : après `--config`, il demande de revenir dans 7 jours et calcule alors l'avant/après automatiquement.

Vues livrées (testées sur PostgreSQL 16) :
- `kpi_audit` : utilisations qualifiées, installations, installations revenues, configurations générées, mesures avant/après, signaux internes exclus, installations à qui une seconde opinion a été recommandée et à qui le lien Council a été affiché ;
- `critere_arret` : sur les 100 premières installations qualifiées, % ayant appliqué une recommandation, % revenues à J+7, critère atteint ou non.

Règles :
- Exclusion des usages internes : `ROUTIVA_INTERNAL=1`, ou présence de `CI` / `GITHUB_ACTIONS`. Toute l'équipe doit exporter `ROUTIVA_INTERNAL=1`.
- Le signal est opt-in : les compteurs **sous-estiment** l'usage réel et les taux sont calculés sur ceux qui partagent (biais probable vers les utilisateurs satisfaits). On ne corrige pas par extrapolation, on l'écrit.
- Sécurité de la collecte : la clé publique ne peut qu'insérer (RLS, contrôle de forme), elle ne peut rien lire ; les vues ne sont lisibles qu'avec la clé de service.
- Le point de collecte n'est pas encore ouvert : `ROUTIVA_TELEMETRY_URL` est vide par défaut, donc rien ne part. L'ouvrir est une décision séparée.

## 8. Exigences de qualité

- Tests automatisés sur **données synthétiques uniquement** (`test/fixtures/`) : lecteurs, tarifs, classification, simulation, diagnostic, étiquetage, télémétrie, CLI. Ils vérifient le fonctionnement technique ; ils ne valent pas validation par des utilisateurs.
- Performance mesurée : 200 000 appels (62 Mo) analysés en 2,2 s sur la machine de développement.
- Robustesse : lignes corrompues ignorées, dossiers absents sans erreur, message clair si aucun journal trouvé.
- Messages et rapport en français pour la v0.1 ; l'anglais sera indispensable avant un lancement public (la majorité de la cible ne lit pas le français).

## 9. Risques techniques

| Risque | Effet | Parade |
|---|---|---|
| Format des journaux qui change sans prévenir | Rapport faux ou vide | Lecteurs tolérants, tests par adaptateur, version minimale testée affichée |
| Classification heuristique trop grossière | Recommandations peu pertinentes | Seuils exposés, fiabilité affichée par diagnostic, calibrage sur de vrais journaux volontaires |
| Tarifs périmés | Valeurs fausses | Date de vérification affichée, surcharge `--prices`, mise à jour à chaque version |
| Configuration générée inadaptée | Perte de qualité pour l'utilisateur | Rien n'est appliqué automatiquement ; LISEZMOI explicite ; mesure avant/après |
| Anthropic ou OpenAI ajoutent gratuitement la même chose (déjà en partie le cas avec `/usage` pour Claude Code) | Raison d'être réduite | Rester sur ce qu'un éditeur ne fera pas : comparaison entre fournisseurs et preuve constatée multi-outils |
| Concurrent qui ajoute des recommandations | Différenciation réduite | Miser sur l'honnêteté des chiffres et la mesure constatée, plus difficiles à copier qu'une liste de conseils |

## 10. Prochaines étapes techniques

1. Confirmer les champs sur un vrai journal récent de chaque outil (script qui n'affiche que les clés).
2. Version anglaise du rapport.
3. Ouvrir le point de collecte (migration Supabase fournie) après validation et publication d'une politique de confidentialité.
4. Tester avec 5 développeurs externes volontaires et mesurer : rapport compris ? diagnostic jugé juste ? configuration appliquée ?
5. Selon les retours : lecture `.jsonl.zst` et forks Codex, normalisation de l'avant/après par type de travail, troisième adaptateur.
