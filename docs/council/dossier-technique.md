# Routiva Council — dossier technique (pôle Tech / IA / Qualité)

> **Mise à jour du 3 décembre 2026, après décision du PDG** : Council n'est pas développé comme produit. Ce prototype devient l'expérience qui apprend à Routiva Audit **quand une deuxième IA vaut son coût, et quand il ne faut pas en utiliser**. Il produit une règle de décision par catégorie de tâche (§ 7) et compare aussi « une IA + vérification outillée », sans deuxième IA.

3 décembre 2026. Couvre les livrables 3 (architecture), 4 (arbitrage), 6 (coûts), 7 (UX) et 10 (prototype). Le protocole de mesure (livrable 5) est dans [protocole-benchmark.md](protocole-benchmark.md).

**Position de départ, honnête :** aucune mesure n'a encore été faite sur de vrais modèles. La littérature récente est défavorable au « débat » pur (voir § 2). Le prototype est construit pour **tester** l'idée, pas pour la défendre.

## 1. Architecture (livrable 3)

```
Demande ─► Analyse (type, risque, budget) ─► Choix du mode
                                              │
     ┌──────────────┬──────────────┬──────────┴──────────┬───────────────────┐
  Quick answer   Cross review    AI Council          Deep debate
   1 modèle      A ► B ► arbitre  N indépendants ►    N rôles, r tours,
                                  critiques anonymes ► arrêt si convergence
                                  arbitre
     └──────────────┴──────────────┴──────────┬──────────┴───────────────────┘
                                              ▼
                          Vérificateur système (exécute tests, calculs)
                                              ▼
                     Réponse finale + déroulé consultable + coût constaté
```

Briques du prototype (`council/src/`) :

| Brique | Fichier | Rôle |
|---|---|---|
| Fournisseurs | `providers.js` | Un seul client « compatible OpenAI » pour Gemini, Groq, OpenRouter ; cadence par fournisseur, reprises sur 429, cache disque (reprise après quota sans repayer) |
| Modes | `modes.js` | quick, vote, auto-cohérence, cross review, council, deep debate, variante adaptative |
| Gabarits | `prompts.js` | Messages de résolution, critique, relecture, arbitrage |
| Vérificateur | `verify.js`, `sandbox.js` | Exécute les tests d'exemple et les scripts de calcul proposés par les modèles, isolés et sans réseau |
| Notation | `grade.js` | Compare à la vérité terrain (benchmark uniquement) |
| Coûts | `cost.js` | Coût constaté (tokens API) et formule d'estimation |
| Mesure | `bench.js`, `stats.js`, `report.js` | Plan apparié, IC bootstrap, McNemar, rapport |

**Moteur commun avec Routiva Audit.** Les deux produits partagent la même table de tarifs (format identique : USD par million de tokens, champ `verified` et date de vérification), le même principe d'étiquetage des chiffres (observé / estimé / simulé / constaté) et le même usage zéro dépendance sous Node ≥ 18.17. Quand la PR d'Audit sera fusionnée, on extraira `pricing` et `figures` dans un module commun (`packages/core`). Je ne le fais pas maintenant pour ne pas lier ce prototype à une PR non fusionnée. Synergie produit : Audit sait quels modèles un développeur utilise et ce qu'ils coûtent ; Council pourrait recommander « pour ce type de tâche, une relecture croisée par un petit modèle coûte X et évite Y erreurs », chiffres mesurés à l'appui.

**Sélection des modèles.** La directive demande une sélection fondée sur des performances évaluées. Le benchmark produit exactement ces données, par type de tâche. Tant qu'elles n'existent pas, la sélection est manuelle (`bench/config.json`). On ne prétendra pas « sélection intelligente » sans table de performances mesurées.

## 2. Ce que dit la recherche (sources vérifiées le 3 décembre 2026)

| Étude | Résultat utile pour nous |
|---|---|
| Choi, Zhu, Li — *Debate or Vote*, 2025 ([arXiv 2508.17536](https://arxiv.org/abs/2508.17536)) | Sur 7 benchmarks, le vote majoritaire explique l'essentiel du gain attribué au débat ; le débat seul n'améliore pas l'exactitude en espérance |
| Wynn, Satija, Hadfield — *Talk Isn't Always Cheap*, 2025 ([arXiv 2509.05396](https://arxiv.org/html/2509.05396v2)) | Le débat fait baisser l'exactitude dans 21 configurations sur 30 ; les modèles passent de juste à faux par conformisme |
| Kaesberg et al. — *Voting or Consensus?*, ACL Findings 2025 ([arXiv 2502.19130](https://arxiv.org/pdf/2502.19130)) | Plus d'agents aide, plus de tours nuit ; le vote vaut mieux pour le raisonnement, le consensus pour la connaissance |
| Hu, Shen, Lakshmipathi — 2026 ([arXiv 2605.09618](https://arxiv.org/pdf/2605.09618)) | À plafond de tokens égal, le débat ne bat pas le vote de façon fiable ; déclencher le débat seulement quand les votes divergent est la seule stratégie qui gagne un peu (+1,3 à +1,7 pt, non significatif) |

Conséquences de conception, appliquées dans le prototype :

1. **Le vote est la référence à battre** (hypothèse H2 du protocole), pas le modèle seul.
2. **Mode adaptatif** : on ne lance la confrontation que si les réponses indépendantes divergent. Coût réduit d'autant.
3. **Un seul tour par défaut** : les tours supplémentaires dégradent souvent le résultat. Deep debate s'arrête dès que les réponses convergent.
4. **L'avantage possible est ailleurs que dans la discussion** : dans la **vérification exécutée** (tests, calculs) que le système injecte dans le débat. L'ablation `council-sans-verif` mesure précisément cette part.

## 3. Méthode d'arbitrage sans vote (livrable 4)

| Mécanisme | Implémentation | Pourquoi |
|---|---|---|
| Anonymisation | Étiquettes A, B, C mélangées à chaque tâche (graine reproductible), jamais de nom de modèle | Éviter la déférence envers une « marque » |
| Positions, pas voix | Les réponses identiques sont fusionnées ; l'arbitre ne voit **pas** combien de modèles soutiennent une position | Empêcher l'arbitre de compter |
| Critères prédéfinis, dans l'ordre | 1) vérifications exécutées ; 2) erreurs démontrées non réfutées ; 3) cohérence et respect de l'énoncé ; 4) affirmations non vérifiées signalées comme hypothèses | Décider sur des preuves, pas sur la majorité |
| Vérification par exécution | Code : tests d'exemple exécutés dans un bac à sable sans réseau. Calcul : chaque modèle fournit un script Python, le système l'exécute et signale si le résultat diffère de la réponse annoncée | Un fait mesuré prime sur une affirmation |
| Consignes anti-conformisme | « Ne change d'avis que devant une erreur démontrée » ; « n'invente pas de problème » | Les études montrent des bascules juste → faux par complaisance |
| Arbitre distinct | Modèle différent des participants par défaut | Limiter l'auto-préférence |
| Positions initiales conservées | L'arbitre voit les réponses initiales **et** révisées | Une erreur introduite pendant le débat reste rattrapable |
| Sortie structurée | Conclusion, justification, désaccords restants, incertitudes, confiance | Exigence de la directive (étape 6) |

Limite assumée : pour les questions factuelles, aucune source n'est consultée en v0. La « vérification par sources » demanderait un accès web, donc d'autres coûts et risques ; elle sera évaluée séparément.

## 4. Coût par requête (livrable 6)

Formule (dans `cost.js`) avec n participants, r tours, q tokens de question, a tokens de réponse, c tokens de critique :

- Quick : 1 appel.
- Vote : n appels.
- Cross review : 3 appels.
- Council : n + n·r + 1 appels ; chaque critique relit les n−1 autres réponses, l'arbitre relit tout, donc le volume d'entrée croît en n².

Estimation pour q = 300, a = 600, c = 800 tokens (**estimé**, tailles supposées ; tarifs de la table d'Audit vérifiés le 3 décembre 2026 sur la page officielle Anthropic) :

| Mode | Appels | Économique (Haiku 5.5, 0,10/0,50 $) | Milieu de gamme (Sonnet 5.5 ; arbitre Opus 5.5) | Haut de gamme (Opus 5.5) | Multiplicateur vs Quick |
|---|---|---|---|---|---|
| Quick answer | 1 | 0,00033 $ | 0,0066 $ | 0,0132 $ | ×1 |
| Vote (3) | 3 | 0,0010 $ | 0,0198 $ | 0,0396 $ | ×3 |
| Cross review | 3 | 0,0013 $ | 0,0352 $ | 0,0516 $ | ×4 à 5 |
| Council (3 modèles, 1 tour) | 7 | 0,0036 $ | 0,0864 $ | 0,1428 $ | ×11 à 13 |
| Council adaptatif (60 % d'unanimité supposée) | 4,6 | 0,0020 $ | 0,0464 $ | 0,0809 $ | ×6 à 7 |
| Deep debate (3 modèles, 2 tours) | 10 | 0,0056 $ | 0,1266 $ | 0,2232 $ | ×17 à 19 |
| Deep debate (4 modèles, 3 tours) | 17 | 0,0109 $ | 0,2356 $ | 0,4356 $ | ×33 |

Les modèles « qui raisonnent » produisent souvent 5 à 10 fois plus de tokens que ces hypothèses : les montants absolus montent d'autant, les multiplicateurs restent proches. Le benchmark remplacera ces estimations par des tokens **constatés** par mode. Sur les offres gratuites, le coût facturé est **0 $** ; la vraie contrainte est le quota (voir README).

Lecture business : un council coûte environ **10 à 13 fois** une réponse simple. Il ne se justifie que si le gain de qualité mesuré vaut ce prix pour l'utilisateur, ce que H1 et H2 doivent établir.

## 5. Expérience utilisateur (livrable 7, en bref)

- **Une question, une réponse.** Le mode est choisi automatiquement (Quick par défaut), avec un sélecteur discret « Plus fiable » qui passe en Cross review ou Council et affiche le **coût et le délai estimés avant** de lancer.
- **Réponse finale en tête** : conclusion, puis « Pourquoi », « Désaccords restants », « Ce qui a été vérifié » (ex. « 2/2 tests réussis », « calcul recontrôlé »), niveau de confiance seulement s'il est calibré par le benchmark.
- **Déroulé repliable** : réponses initiales, critiques, arbitrage, avec les modèles nommés après coup (l'anonymat ne sert qu'aux IA).
- **Coût constaté affiché** après chaque réponse (tokens, appels, durée), même étiquetage que Routiva Audit.
- **Pas de promesse « meilleure réponse »** tant que le benchmark ne l'a pas démontrée pour le type de tâche concerné.

## 6. Prototype (livrable 10)

Dossier `council/` du dépôt, séparé de l'outil Audit, zéro dépendance. Commandes et clés : voir [council/README.md](../../council/README.md).

État au 3 décembre 2026 :

- 14 tests automatisés passent : règle de décision (IA seule par défaut, escalade seulement sur gain constaté et dans le budget), relance « IA + vérification » seulement si la vérification échoue, extraction des réponses, validité des 90 tâches (chaque solution de référence réussit ses tests ; chaque réponse de maths est recalculée par un second programme), isolation du bac à sable (délai, pas de réseau), anonymisation et non-comptage côté arbitre, nombre d'appels par mode, statistiques, client HTTP (reprise sur 429, cache, clé jamais écrite).
- Une simulation complète (`npm run bench:dry`) fait tourner tous les modes sur des modèles **factices** : elle vérifie la chaîne, elle ne mesure rien.
- **Aucun appel à un vrai modèle n'a été fait** : aucune clé n'est configurée, et l'environnement cloud actuel bloque `api.groq.com` et `openrouter.ai` (Gemini est joignable).

## 7. Règle de décision pour Routiva Audit

Chaque exécution du benchmark produit, par catégorie de tâche (calcul, code, faits), une recommandation lisible par Audit (`results/*-regle.json`) :

- **Une seule IA** par défaut. C'est une issue à part entière, pas un échec.
- **Une IA + vérification** (tests ou calcul exécutés, une correction) si cela améliore la qualité de façon constatée. Pas de deuxième IA.
- **Une deuxième IA** (relecture croisée, vote, council) seulement si son gain est constaté **et** qu'elle bat les stratégies moins chères, dans le budget fixé.

Exemple de sortie (valeurs simulées, ne mesurent rien) :

| Catégorie | Recommandation | Budget ≤ ×1,5 | ≤ ×4 | ≤ ×12 |
|---|---|---|---|---|
| code | une IA seule | une IA seule | une IA seule | une IA seule |

Comment Audit s'en servira (à confirmer après le pilote) : Audit classe déjà les sessions par type de travail. Pour chaque type couvert par le benchmark, il pourra afficher « pour ce type de tâche, une vérification par tests améliore la réussite de X points pour un coût ×Y (constaté sur N tâches) » ou « une deuxième IA n'apporte rien de mesurable ici ». Une recommandation ne sera affichée que pour une catégorie où le benchmark a assez de tâches.

Vers un moteur de recommandation propriétaire : chaque benchmark ajoute des lignes (tâche, catégorie, stratégie, réussite, tokens, durée). C'est un actif qui s'accumule et que les concurrents n'ont pas sous cette forme. Mais la règle actuelle ne connaît que 3 catégories et des modèles gratuits ; l'étendre aux sessions réelles des utilisateurs demandera de mesurer la qualité sans vérité terrain (signaux d'échec observables : tests échoués, relances, corrections). C'est le point le plus difficile, et il n'est pas résolu.
