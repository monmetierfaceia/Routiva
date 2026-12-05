# Protocole de benchmark Routiva Council — pré-enregistré

Version 1 — 3 décembre 2026. Ce document est figé **avant** toute exécution sur de vrais modèles. Toute modification ultérieure doit être datée et justifiée ici, et les résultats obtenus avant la modification restent publiés.

## 1. Question posée

Faire critiquer et arbitrer plusieurs IA donne-t-il de **meilleurs résultats vérifiables** qu'un modèle seul, et surtout qu'un **simple vote** entre les mêmes modèles, à coût connu ?

Pourquoi le vote est la référence décisive : la littérature récente montre que l'essentiel du gain attribué au « débat multi-agents » vient en réalité du vote majoritaire (Choi et al., *Debate or Vote*, 2025), que le débat fait souvent passer des réponses justes à fausses par conformisme (Wynn et al., *Talk Isn't Always Cheap*, 2025 : baisse dans 21 cellules sur 30), et qu'à budget de tokens comparable le débat ne bat pas le vote de façon fiable (Hu et al., 2026). Si Routiva Council ne bat pas le vote, sa valeur n'est pas démontrée.

## 2. Tâches (vérité terrain objective, aucune note donnée par une IA)

| Lot | Nombre | Vérité terrain | Notation |
|---|---|---|---|
| Maths | 40 (8 gabarits × 5) | Paramètres tirés au hasard (graine 20261203), réponse exacte calculée par force brute et recoupée par un second calcul indépendant en Python | Égalité numérique exacte (fractions acceptées) |
| Code | 20 fonctions Python originales | Solution de référence ; tests attendus calculés en l'exécutant | Tous les tests (2 visibles + 4 à 7 cachés) doivent passer, exécution isolée sans réseau |
| Faits | 30 questions à réponse courte et stable | Réponse + variantes acceptées | Correspondance exacte après normalisation |

Les problèmes de maths sont générés : ils ne peuvent pas figurer tels quels dans les données d'entraînement. Les tâches de code sont écrites pour ce benchmark. Les questions factuelles sont plus faciles (effet plafond attendu) : elles servent surtout à mesurer **les dégâts** du débat (bonnes réponses rendues fausses).

## 3. Bras comparés (plan apparié)

Pour chaque tâche et chaque répétition, les **mêmes** réponses indépendantes servent à plusieurs bras. Les écarts mesurés ne dépendent donc pas du hasard des premiers jets.

| Bras | Ce que c'est | Appels |
|---|---|---|
| `seul:<modèle>` | Chaque participant seul | 1 |
| `vote-modeles` | Vote majoritaire sur les 3 réponses indépendantes (code : candidat qui réussit le plus de tests d'exemple) | 3 |
| `auto-coherence3` | 3 tirages du modèle de référence + vote | 3 |
| `cross-review` | Mode 2 : A répond, B relit, l'arbitre consolide | 3 |
| `council` | Mode 3 : 3 réponses, 3 critiques croisées anonymes, 1 arbitre | 7 |
| `council-adaptatif` | Débat seulement si les 3 réponses divergent, sinon réponse commune | 3 à 7 |
| `council-sans-verif` | Ablation : council sans les vérifications exécutées par le système | 7 |
| `deep-debate<r>` | Mode 4 (optionnel) : r tours, arrêt si convergence | jusqu'à 3 + 3r + 1 |

Le modèle de référence est **déclaré à l'avance** : le premier participant de `bench/config.json`. Le « meilleur modèle seul » choisi après coup est montré, mais il est biaisé en sa faveur et n'entre pas dans les hypothèses.

## 4. Hypothèses et règle de décision

Différence de précision B − A, appariée, intervalle de confiance à 95 % par bootstrap groupé par tâche (5 000 tirages) ; test de McNemar exact en complément.

| Code | Hypothèse | Confirmée si |
|---|---|---|
| H1 | council > modèle de référence seul | IC 95 % entièrement > 0 |
| **H2** | **council > vote des mêmes réponses** | IC 95 % entièrement > 0 |
| H3 | cross-review > auteur seul | IC 95 % entièrement > 0 |
| H4 | council adaptatif ≥ vote, pour un coût inférieur au council complet | borne basse de l'IC > −2 pts |
| E1 (exploratoire) | council > auto-cohérence | — |
| E2 (exploratoire) | council − council-sans-verif = apport de la vérification outillée | — |

**Règle de décision, fixée à l'avance :**

- **H2 confirmée** sur le benchmark complet → le débat arbitré a une valeur propre ; Council peut être développé comme produit, sur les types de tâches où l'écart est positif.
- **H2 non confirmée mais E2 nettement positive** → la valeur vient de la vérification exécutée (tests, calculs), pas du débat. On construit « réponse vérifiée » (vote + vérification), moins cher, et on abandonne la promesse « débat ».
- **Ni l'un ni l'autre** → on n'affirme aucun gain de qualité. Le multi-modèle n'est gardé que s'il apporte autre chose de mesurable (désaccords signalés, confiance calibrée).
- Le **taux de dégâts** (référence juste → council faux) est publié dans tous les cas.

## 5. Échantillon, répétitions, puissance

- **Pilote** (offres gratuites) : 10 tâches par lot, 1 répétition, soit 30 couples tâche-répétition. Il valide la chaîne et donne un ordre de grandeur. **Il ne peut confirmer aucune hypothèse** : pour détecter un écart de 10 points en apparié, il faut environ 100 à 200 tâches.
- **Complet** : 90 tâches × 3 répétitions (température 0,7 pour les réponses, 0,2 pour l'arbitre).
- Une tâche-répétition qui échoue (quota, panne) est réexécutée plus tard grâce au cache ; elle n'est jamais remplacée par une autre tâche.

## 6. Garde-fous contre l'auto-évaluation et les biais

- Aucune IA ne note : la notation est faite par du code, contre la vérité terrain et des tests cachés jamais montrés aux modèles.
- Les critiques et l'arbitre voient des propositions **anonymisées** (étiquettes A, B, C mélangées à chaque tâche), jamais le nom du modèle.
- L'arbitre voit des **positions distinctes**, doublons fusionnés, **sans leur nombre de soutiens** : il ne peut pas compter les voix.
- Les vérifications système (tests d'exemple, scripts de calcul) n'utilisent ni la vérité terrain ni les tests cachés.
- Tous les résultats bruts (`results/*.jsonl`) et le cache des réponses sont conservés : on peut tout recalculer.
- Coûts et tokens : **constatés** (renvoyés par l'API). Les coûts en dollars au tarif payant sont **estimés**. Sur offre gratuite, le coût facturé est **0 $**.

## 7. Amendement 1 — 3 décembre 2026, avant toute exécution réelle

Décision du PDG : Council n'est pas un produit ; le benchmark sert à apprendre à Routiva Audit **quand** une deuxième IA vaut son coût, et à pouvoir recommander de **ne pas** en utiliser. Ajouts, fixés avant toute mesure :

1. **Nouveau bras `seul+verif`** : une seule IA ; si ses propres tests d'exemple ou son script de calcul échouent, le **même** modèle reçoit le résultat et corrige une fois. 1 à 2 appels, aucune deuxième IA. Il répond à la question « une vérification outillée suffit-elle ? ».
2. **Nouvelles hypothèses** : H5 `seul+verif` > IA seule ; H6 council > `seul+verif`.
3. **Budget comparable** : les comparaisons se lisent par niveau de coût. Environ 1 appel : `seul`, `seul+verif`. Environ 3 appels : `vote-modeles`, `auto-coherence3`, `cross-review`. Environ 7 appels : `council`, `council-sans-verif`. Une stratégie chère ne « gagne » que si elle bat les stratégies moins chères, pas seulement l'IA seule.
4. **Temps réel** : en plus des tokens, on mesure la durée réelle en supposant que les appels d'une même étape partent en parallèle (somme des maxima par étape).
5. **Règle de décision par catégorie** (`src/recommend.js`), produite automatiquement avec chaque rapport (`results/*-regle.json`) :
   - par défaut, **une seule IA** ;
   - une stratégie plus chère n'est recommandée que si son gain face à l'IA seule est **constaté** (borne basse de l'IC 95 % > 0) ;
   - parmi les stratégies gagnantes, on prend la moins chère à moins de 5 points de la meilleure ;
   - la règle est aussi donnée par plafond de budget (≤ ×1,5, ≤ ×4, ≤ ×12 le coût de l'IA seule) : sans stratégie gagnante sous le plafond, c'est l'IA seule ;
   - une autre IA seule, nettement moins chère et pas plus de 5 points en dessous, est signalée comme **économie mesurée**.
6. **Trois étiquettes, jamais mélangées** : *économie théorique* (tarifs × tokens supposés, dossier technique), *économie mesurée* (tokens constatés sur le benchmark à qualité non inférieure), *amélioration de qualité constatée* (vérité terrain, IC 95 % > 0).

## 8. Amendement 2 — 3 décembre 2026, avant toute exécution réelle

À la demande du pôle Stratégie : l'hypothèse dont dépend la différenciation d'Audit est que des **signaux observables** permettent de prédire où une stratégie plus chère aide. Le benchmark en teste l'analogue sur tâches à vérité terrain (section « Signaux prédictifs » du rapport) :

- **S1, vérification échouée** (tests d'exemple ou script de calcul en échec) : coûte une seule IA, donc utilisable avant de payer une deuxième.
- **S2, désaccord entre les réponses indépendantes** : suppose d'avoir déjà payé plusieurs IA ; sert de référence.
- Pour chaque signal et chaque stratégie : P(utile ∣ signal), P(utile ∣ pas de signal), part des cas utiles détectés, dégâts évités quand on n'escalade pas.

Ce que le benchmark **ne** teste pas : les signaux de **métadonnées de session** (reprises sur les mêmes fichiers, rejets, commits annulés). Il faut pour cela des sessions réelles avec un résultat connu ; c'est une expérience distincte.

Bras non retenu pour l'instant : l'« advisor » natif de Claude Code (Sonnet conseillé par Opus). Il exige l'API Anthropic payante, ce qui contredit la règle « zéro dépense ». Les seuls chiffres disponibles sont ceux d'Anthropic (+2,7 pts sur SWE-bench Multilingual, −11,9 % de coût), non vérifiés de façon indépendante. Il sera ajouté si une dépense est approuvée.

## 9. Amendement 3 — 3 décembre 2026, 16 h 40, avant tout résultat exploitable

Premier lancement du pilote interrompu sans résultat analysé : Gemini 2.5 n'est plus ouvert aux nouveaux comptes, et le quota journalier gratuit de `gemini-3.5-flash` (arbitre) s'est épuisé après environ 5 tâches. Configuration du pilote, figée avant d'en lire les résultats :

- Participants : `groq:openai/gpt-oss-120b` (référence pré-déclarée, inchangée), `groq:qwen/qwen3.8-27b`, `groq:openai/gpt-oss-20b`.
- Arbitre : `gemini:gemini-3.5-flash-lite` (distinct des participants).
- Effort de raisonnement réduit, identique dans tous les bras pour un même modèle (quotas gratuits).
- Un quota journalier épuisé arrête le lot proprement ; la relance reprend grâce au cache, sans changer de tâches.

Les 5 tâches traitées lors du premier lancement ne sont pas utilisées.

## 10. Amendement 4 — 3 décembre 2026, 17 h 10 : correction d'un défaut de mesure

Le pilote relancé (13 tâches traitées avant épuisement du quota journalier de tokens de `qwen3.8-27b`) a révélé un **défaut du code**, pas un réglage : le script de vérification n'était pas reconnu quand le modèle écrivait « **VÉRIFICATION :** » en gras (cas habituel de `gpt-oss-120b`). Conséquences : la vérification système manquait pour une partie des réponses, et le bras `seul+verif` relançait le modèle à tort. Les résultats de ce lancement sont **écartés**. Le défaut est corrigé et couvert par un test ; le pilote est relancé à l'identique sur les mêmes 30 tâches. Les réponses indépendantes déjà obtenues sont réutilisées (cache), seules les étapes en aval sont recalculées.

## 11. Amendement 5 — 4 décembre 2026 : correction d'un défaut de notation

En relisant les cas départageants du pilote, la notation des questions factuelles ne reconnaissait pas les tirets Unicode (« Nour‑Sultan » écrit avec U+2011). Corrigé et testé ; les 30 tâches ont été renotées à partir des mêmes réponses (cache), sans nouvel appel. Les variantes acceptées pré-enregistrées n'ont pas changé. Résultats : [resultats-pilote.md](resultats-pilote.md).

## 12. Amendement 6 — 4 décembre 2026, AVANT le benchmark complet : la règle d'escalade

Le pilote a suggéré une politique, découverte après coup. Elle est ici **pré-enregistrée** pour être testée honnêtement sur des tâches nouvelles.

**Bras `escalade`** : une seule IA (le modèle de référence) répond. Le système exécute sa vérification (tests d'exemple pour le code, script de calcul pour les calculs et les données). Si la vérification **réussit**, on garde cette réponse (1 appel). Si elle **échoue** (test raté, script absent, en erreur ou incohérent avec la réponse), on passe à la relecture croisée : une 2e IA relit, l'arbitre consolide (3 appels au total). Pour les questions factuelles, aucune vérification n'existe : l'escalade n'a jamais lieu.

| Code | Hypothèse | Confirmée si |
|---|---|---|
| **H7** | escalade > IA seule | IC 95 % de l'écart entièrement > 0 |
| **H8** | escalade non inférieure à la relecture systématique, pour moins de la moitié de son coût | borne basse de l'IC 95 % de (escalade − relecture) > −5 pts **et** tokens moyens de l'escalade < 50 % de ceux de la relecture |

Si H7 et H8 sont confirmées : c'est la règle que Routiva Audit pourra recommander (« ajoutez une vérification exécutable ; ne payez une 2e IA que quand elle échoue »). Si H7 seule : la règle améliore la qualité mais coûte trop. Si aucune : on ne la recommande pas.

**Nouvelles tâches** (graine 20261204, toutes recalculées par un second programme ou par leur solution de référence) :

| Lot | Nombre | Nouveauté |
|---|---|---|
| Calcul | 39 (13 gabarits × 3) | 5 nouveaux gabarits de calcul exact : nombre de diviseurs, Fibonacci modulo, nombres premiers dans un intervalle, jours entre deux dates, écriture en base 7 |
| Données | 15 (3 gabarits × 5) | **Nouveau type** : analyse d'un tableau CSV fourni (chiffre d'affaires filtré, médiane, comptage conditionnel) |
| Code | 30 | 10 nouvelles tâches plus dures (ordonnancement pondéré, cache LRU, analyseur d'expressions, tri topologique, jours ouvrés français avec lundi de Pâques, distance d'édition, monnaie à pièces limitées, CSV avec guillemets, palindrome suivant à 200 chiffres) |
| Faits | 30 | inchangé |

**Bras retirés** pour tenir dans les quotas gratuits (200 000 tokens/jour par modèle sur Groq), car déjà tranchés au pilote : auto-cohérence (aucun apport) et council sans vérification (ablation). **Répétitions** : 1 sur les 114 tâches (le nombre de tâches pèse plus que les répétitions pour la puissance) ; une 2e si les quotas le permettent, analysée séparément.

## 13. Limites connues

- Modèles gratuits uniquement : les résultats peuvent différer sur des modèles de pointe.
- Questions factuelles sans recherche de sources en v0 : la vérification « par sources » n'est pas testée.
- Les tâches sont en français : cela favorise un peu les modèles à bon français.
- L'exécution de code généré est isolée (dossier jetable, limites CPU et mémoire, réseau coupé quand le système le permet), mais ce n'est pas un bac à sable de sécurité complet : on lance le benchmark dans un conteneur jetable.
