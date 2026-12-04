# Résultats du pilote — 4 décembre 2026

**Données constatées** (appels réels, offres gratuites, 0 $ facturé). 30 tâches (10 calcul, 10 code, 10 faits), 1 répétition. Configuration : amendement 3 du protocole. Défauts corrigés avant ce lancement : amendements 4 et 5. Pilote **exploratoire** : il ne peut confirmer aucune hypothèse (il en faudrait ~100 tâches × 3).

## 1. Chiffres

| Stratégie | Réussite | Appels | Tokens / requête (×IA seule) | Durée réelle |
|---|---|---|---|---|
| IA seule (gpt-oss-120b, référence) | 80 % (24/30) | 1 | 636 (×1) | 1,4 s |
| **IA seule + vérification exécutée** | **93 % (28/30)** | 1,2 | 887 (×1,4) | 1,9 s |
| Vote des 3 IA | 83 % (25/30) | 3 | 2 169 (×3,4) | 3,4 s |
| Auto-cohérence (3 tirages) | 80 % | 3 | ×3,2 | 1,5 s |
| Relecture croisée | 100 % (30/30) | 3 | 3 838 (×6,0) | 9,0 s |
| Council | 100 % | 7 | 10 950 (×17) | 10,4 s |
| Council adaptatif | 100 % | 4,5 | 6 304 (×9,9) | 5,7 s |
| Council **sans** vérification exécutée | 87 % | 7 | ×18 | 11,3 s |

Par catégorie : **code** 100 % partout (tâches trop faciles pour ces modèles : aucun enseignement) ; **faits** 90 à 100 % ; **calcul** 50 % pour l'IA seule, 90 % avec vérification, 100 % en relecture croisée ou council.

## 2. D'où vient le gain (lecture tâche par tâche)

Seulement **6 tâches sur 30** départagent les stratégies :

- **5 problèmes de calcul** du même gabarit (somme des chiffres d'une grande puissance) : aucune IA ne sait le faire « de tête », toutes se trompent, et le vote se trompe aussi. Dès que le système **exécute** le script de calcul proposé, la bonne réponse apparaît. Sans exécution, le council ne corrige qu'1 cas sur 5.
- **1 question factuelle** (capitale du Kazakhstan) : deux IA donnent l'ancien nom (Nour-Soultan), une donne Astana ; la relecture et le council retiennent Astana.

Autrement dit : **le gain vient de la vérification exécutée, pas du débat.** Le council sans vérification fait à peine mieux que le vote (87 % contre 83 %, 1 tâche d'écart), ce qui rejoint la littérature (le vote capte l'essentiel, le débat seul n'ajoute presque rien).

## 3. Hypothèses (pré-enregistrées, lecture exploratoire)

| | Écart | IC 95 % | Lecture |
|---|---|---|---|
| H1 council > IA seule | +20 pts | +6,7 ; +33,3 | Positif, mais porté par 6 tâches |
| H2 council > vote | +16,7 pts | +3,3 ; +30 | Positif, mais disparaît sans la vérification exécutée |
| H3 relecture croisée > IA seule | +20 pts | +6,7 ; +33,3 | Positif |
| H5 IA + vérification > IA seule | +13,3 pts | +3,3 ; +26,7 | Positif, pour un coût ×1,4 |
| H6 council > IA + vérification | +6,7 pts | 0 ; +16,7 | **Non démontré** |

## 4. Le signal qui compte pour Audit

« La vérification exécutée échoue » est un signal **à une seule IA**, disponible avant de payer une deuxième. Sur le pilote : il s'allume sur 5 tâches sur 30 ; quand il s'allume, la relecture croisée corrige **100 %** des cas ; quand il ne s'allume pas, elle n'est utile que dans 4 % des cas ; il repère 5 des 6 cas où une deuxième IA a servi.

Politique dérivée (**exploratoire**, non pré-enregistrée, à confirmer) : « une IA + vérification ; deuxième IA seulement si la vérification échoue » → 29/30 (97 %) pour environ ×2,3 les tokens de l'IA seule, contre ×6 pour la relecture systématique et ×17 pour le council.

## 5. Règle de décision produite

| Catégorie | Règle pré-enregistrée | Lecture prudente |
|---|---|---|
| Calcul | Relecture croisée (+50 pts, ×5,3) ; ≤ ×4 : IA + vérification | **IA + vérification**, deuxième IA seulement si la vérification échoue : la relecture ne bat pas significativement la vérification seule |
| Code | Une IA seule | Une IA seule ; et gpt-oss-20b fait aussi bien pour ×0,79 (économie mesurée) — mais tâches trop faciles |
| Faits | Une IA seule | Une IA seule (1 seul cas où une 2e IA a aidé) |

## 6. Limites

- 30 tâches, 1 répétition : tendance, pas preuve. Le gain repose sur 6 tâches, dont 5 d'un seul gabarit.
- Tâches de code trop faciles (plafond à 100 %) : à remplacer par des tâches plus dures avant le benchmark complet.
- Modèles gratuits uniquement ; effort de raisonnement réduit pour tenir dans les quotas.
- Les tâches et réponses sont dans un dépôt public : régénérer (nouvelle graine) pour les mesures suivantes.
- Deux défauts de notation ou de vérification ont été trouvés et corrigés pendant le pilote (amendements 4 et 5) ; d'autres peuvent exister.
