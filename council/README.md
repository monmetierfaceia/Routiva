# Routiva Council — prototype expérimental

Faire travailler plusieurs IA ensemble (réponses indépendantes, critiques croisées anonymes, arbitrage fondé sur des vérifications) **et mesurer honnêtement** si cela bat un modèle seul ou un simple vote.

Non publié, non destiné aux utilisateurs. Documentation : [dossier technique](../docs/council/dossier-technique.md) · [protocole de benchmark pré-enregistré](../docs/council/protocole-benchmark.md).

## Commandes

```bash
cd council
npm test                                   # 14 tests hors ligne
npm run bench:dry                          # chaîne complète sur modèles FACTICES (ne mesure rien)
node bin/routiva-council.js check          # clés présentes ? fournisseurs joignables ? isolation réseau ?
node bin/routiva-council.js models groq    # identifiants exacts des modèles disponibles
node bin/routiva-council.js bench --limit 10            # pilote : 10 tâches par lot
node bin/routiva-council.js bench --types math --reps 3 # un seul lot, 3 répétitions
node bin/routiva-council.js report results/run-….jsonl  # recalculer un rapport
node bin/routiva-council.js ask "question" --mode council --trace
```

Les résultats bruts vont dans `results/` (non versionné) ; les réponses des modèles sont mises en cache dans `results/cache/` : relancer après un dépassement de quota ne refait pas les appels déjà réussis.

## Clés API (offres gratuites, zéro dépense)

| Fournisseur | Variable | Où la créer | Offre gratuite (à revérifier au moment du test) |
|---|---|---|---|
| Groq | `GROQ_API_KEY` | console.groq.com → API Keys | Constaté le 03/12/2026 sur `openai/gpt-oss-120b` (en-têtes de réponse) : 1 000 req/jour, 8 000 tokens/min. Page tierce : 200 000 tokens/jour |
| Google Gemini | `GEMINI_API_KEY` | aistudio.google.com → Get API key | Modèles Flash et Flash-Lite gratuits ; limites visibles seulement dans AI Studio. **Sur l'offre gratuite, Google peut utiliser les contenus envoyés pour améliorer ses produits** (sans conséquence ici : les tâches sont synthétiques) |
| OpenRouter (optionnel) | `OPENROUTER_API_KEY` | openrouter.ai → Keys | Modèles `:free` : 20 req/min et **50 req/jour** sans achat de crédits, 1 000 req/jour après 10 $ de crédits (dépense : non engagée) |

**Ne jamais coller une clé dans le chat, un fichier versionné ou un message.** Deux façons sûres :

1. **Pour que Claude lance le benchmark dans le cloud** : Paramètres du projet → Environnement cloud → roue dentée de l'environnement → Variables d'environnement : ajouter `GROQ_API_KEY` et `GEMINI_API_KEY`. Une nouvelle session les prend en compte. L'hôte `api.groq.com` doit aussi être autorisé dans « Accès réseau » (Claude le demandera via une fenêtre d'approbation).
Dans l'environnement cloud, Node ne passe par le proxy réseau que si `NODE_USE_ENV_PROXY=1` est défini (Node ≥ 22.21).

2. **Sur votre machine** : `export GROQ_API_KEY=…` dans le terminal, puis les commandes ci-dessus.

## Quota et durée du pilote (estimé)

Par tâche et par répétition : 15 à 16 appels (3 réponses, 0 ou 1 correction après vérification, 2 tirages d'auto-cohérence, 2 pour la relecture croisée, 4 pour le council, 4 pour l'ablation). Le modèle de référence sur Groq reçoit 5 à 6 de ces appels. Avec ~1 500 tokens par appel et 200 000 tokens/jour, cela fait environ 25 tâches par jour : **pilote de 30 tâches en 1 à 2 jours**, benchmark complet (90 tâches × 3) en 10 à 12 jours, sauf à répartir sur d'autres modèles gratuits.
