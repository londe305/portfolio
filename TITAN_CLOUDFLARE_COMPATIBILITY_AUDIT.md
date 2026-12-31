# TITAN AI - Audit de compatibilite Cloudflare / Node.js

Date d'audit : 2026-12-31

Ce rapport est produit en lecture seule. Aucun Worker, secret, service Cloudflare ou déploiement n'a été créé.

## 1. Conclusion exécutive

Le moteur TITAN actuel ne peut pas être exécuté directement dans un Cloudflare Worker.

La raison principale n'est pas OpenAI, fetch ou JavaScript ES Modules : ces éléments sont compatibles avec Workers. Les incompatibilités viennent de :

- `node:fs/promises` ;
- `node:child_process` ;
- `node:os` ;
- accès filesystem ;
- commandes Git ;
- processus `node` ;
- tests Node.js ;
- workspace temporaire ;
- chemins absolus/symboliques ;
- code qui suppose un clone local complet du dépôt.

La meilleure architecture recommandée est :

**Cloudflare Workers pour l'API, l'authentification, les jobs légers, D1/KV/R2 et l'orchestration ; GitHub Actions pour exécuter le moteur Node.js réel et les tests Git.**

Cette architecture préserve au maximum le code existant :

- les modules d'audit purs peuvent être adaptés ;
- les spécialistes déterministes peuvent être exécutés dans Actions ;
- OpenAI peut rester côté Worker ou côté job GitHub selon les besoins ;
- Security Guard reste obligatoire ;
- les corrections restent réalisées dans un job isolé ;
- les rapports sont stockés dans D1/R2 ;
- les approbations restent côté Worker et base de données.

Un serveur Ubuntu privé n'est pas nécessaire au démarrage.

Il devient utile uniquement si des contraintes futures imposent :

- Git complet et tests lourds en permanence ;
- Playwright permanent ;
- stockage local volumineux ;
- exécution longue ;
- outils système non disponibles dans GitHub Actions.

## 2. Modules inspectés

Modules analysés :

- `agent/core/ai-client.mjs`
- `agent/core/planner.mjs`
- `agent/core/orchestrator.mjs`
- `agent/core/repository-audit.mjs`
- `agent/core/security-guard.mjs`
- `agent/core/executor.mjs`
- `agent/core/correction-engine.mjs`
- `agent/core/patch-engine.mjs`
- `agent/core/git-manager.mjs`
- `agent/core/test-engine.mjs`
- `agent/core/pull-request-manager.mjs`
- `agent/core/memory.mjs`
- spécialistes Code, Design, Security, SEO, Cyberwatch, Language
- registre d'outils
- reporter
- tests Phase 1 à Phase 6

## 3. Classification des modules

### 3.1 Compatible directement

#### `planner.mjs`

Compatible directement.

Dépendances :

- aucune dépendance Node spécifique ;
- logique JavaScript pure.

Adaptation :

- aucune nécessaire.

#### `pull-request-manager.mjs`

Compatible directement avec adaptation.

Dépendances :

- `fetch` ;
- secrets d'environnement ;
- API GitHub.

Workers fournit `fetch`.

Adaptation :

- injecter les secrets via bindings ;
- générer un JWT GitHub App côté Worker ;
- obtenir un installation token ;
- ne jamais utiliser `process.env` directement sans adapter la configuration.

#### `ai-client.mjs`

Compatible avec adaptation.

Dépendances :

- `fetch` ;
- `AbortController` ;
- `setTimeout` ;
- variables d'environnement.

Workers fournit fetch et timers compatibles.

Adaptation :

- remplacer `process.env` par bindings ;
- vérifier la compatibilité exacte de `AbortSignal.any()` sur la cible Workers ;
- gérer les limites CPU/wall time ;
- protéger les clés dans les Secrets.

#### `planner.mjs`

Compatible directement.

#### `specialist-result.mjs`

Compatible directement.

### 3.2 Compatible avec adaptation

#### `orchestrator.mjs`

Non directement compatible en raison de :

- `node:fs/promises` ;
- `node:path` ;
- `node:url` ;
- chargement filesystem ;
- `process.env` ;
- `process.cwd()` ;
- outils read-only basés sur filesystem.

La logique d'orchestration, deduplication, résultats et Function Calling peut être conservée.

Adaptation :

- injecter un `RepositoryAdapter` ;
- injecter un `ConfigurationAdapter` ;
- injecter un `ArtifactStoreAdapter` ;
- faire lire les fichiers par GitHub Actions ou par l'API GitHub ;
- ne pas ouvrir de filesystem local dans le Worker.

#### `tool-registry.mjs`

Compatible partiellement.

Les outils de lecture filesystem ne sont pas compatibles directement.

Adaptation :

- remplacer `inspect_repository` et `analyze_file` par des outils utilisant GitHub Contents API ;
- conserver les contrôles de chemin ;
- conserver les permissions read-only ;
- conserver la limite d'appels.

#### `reporter.mjs`

Compatible directement.

Adaptation :

- persister les rapports dans D1/R2 ;
- ne pas dépendre du filesystem.

#### `decision-engine.mjs`

Compatible directement.

#### `health-score.mjs`

Compatible directement.

#### `specialist-result.mjs`

Compatible directement.

#### `security-guard.mjs`

Compatible uniquement comme moteur de règles si il est adapté.

Incompatibilités :

- `node:fs/promises` ;
- `node:path` ;
- `realpath` ;
- filesystem local ;
- symlinks locaux.

Adaptation obligatoire :

- conserver les décisions ALLOW/DENY/REQUIRES_APPROVAL ;
- remplacer realpath filesystem par une résolution GitHub API ;
- vérifier les chemins logiques avant toute opération ;
- vérifier les symlinks dans le tree Git ;
- conserver une vérification finale dans le job Node.js ;
- ne jamais considérer le seul contrôle Worker comme suffisant.

#### `correction-engine.mjs`

Compatible partiellement.

La logique de risque et de workflow peut être conservée.

Incompatible :

- dépendance directe à executor filesystem ;
- travail sur clone local ;
- tests locaux.

Adaptation :

- Worker prépare et persiste une correction ;
- GitHub Actions exécute la correction ;
- executor reste dans le job Node.js ;
- approbation vérifiée côté Worker puis recomputée côté job.

#### `approval-provider.mjs`

Non compatible tel quel.

Incompatibilités :

- filesystem ;
- fichier JSON local ;
- stockage temporaire OS.

Adaptation :

- persister dans D1 ;
- ajouter identifiant, hash, utilisateur, date, expiration, état ;
- verrouillage transactionnel ;
- approbation liée au diff exact ;
- invalidation si le diff change.

#### `memory.mjs`

Non compatible tel quel.

Incompatibilités :

- filesystem ;
- fichiers locaux.

Adaptation :

- D1 pour mémoire structurée ;
- R2 pour archives volumineuses ;
- KV pour cache temporaire ;
- aucune clé/token dans la mémoire.

### 3.3 Non compatible directement

#### `repository-audit.mjs`

Incompatible directement.

Raisons :

- `node:fs/promises` ;
- parcours filesystem ;
- `readdir` ;
- `stat`.

Adaptation :

- GitHub Contents API ou GitHub Tree API ;
- recevoir un snapshot archivé ;
- exécuter l'audit dans GitHub Actions ;
- conserver les spécialistes déterministes purs.

#### `executor.mjs`

Non compatible directement.

Raisons :

- filesystem ;
- Git via `node:child_process` ;
- branche active ;
- processus système ;
- écriture locale.

Adaptation :

- ne pas importer dans Worker ;
- garder une implémentation Node.js dans GitHub Actions ;
- Worker ne prépare que des intentions validées ;
- executor revalide Security Guard.

#### `patch-engine.mjs`

Non compatible directement.

Raisons :

- lecture/écriture filesystem ;
- path local ;
- hash avant/après.

Adaptation :

- garder l'algorithme de patch ;
- fournir un adapter de lecture/écriture ;
- exécuter dans Actions sur clone ;
- vérifier le contexte ;
- vérifier le hash ;
- conserver rollback.

#### `git-manager.mjs`

Non compatible directement.

Raisons :

- `node:child_process` ;
- Git CLI ;
- workspace local ;
- checkout/commit.

Adaptation :

- GitHub Actions pour Git CLI ;
- GitHub App pour API GitHub ;
- API Git Database possible pour opérations limitées ;
- ne jamais exécuter Git depuis l'API publique.

#### `test-engine.mjs`

Non compatible directement.

Raisons :

- `node:child_process` ;
- `process.execPath` ;
- Node Test Runner ;
- Git ;
- Playwright ;
- workspace local.

Adaptation :

- GitHub Actions uniquement ;
- conserver les tests existants ;
- Workers peut demander le résultat, pas les exécuter.

#### `code-agent.mjs`

Non compatible directement en entier.

Le module utilise :

- `node:fs/promises` ;
- `node:child_process` ;
- process Node ;
- filesystem.

Adaptation :

- conserver les règles déterministes ;
- adapter RepositoryAdapter ;
- syntax checks dans GitHub Actions ;
- tests Node dans Actions.

Les autres spécialistes utilisent actuellement `node:fs/promises` et filesystem, donc ils sont également non compatibles directement.

## 4. Tableau de compatibilité

| Module | Direct | Adaptation | Non compatible |
|---|---:|---:|---:|
| ai-client |  | Oui |  |
| planner | Oui |  |  |
| orchestrator |  | Oui |  |
| tool-registry |  | Oui |  |
| reporter | Oui | Oui |  |
| decision-engine | Oui |  |  |
| health-score | Oui |  |  |
| specialist-result | Oui |  |  |
| Security Guard |  | Oui |  |
| repository-audit |  |  | Oui |
| six spécialistes |  | Oui |  |
| executor |  |  | Oui |
| patch-engine |  |  | Oui |
| git-manager |  |  | Oui |
| test-engine |  |  | Oui |
| correction-engine |  | Oui |  |
| pull-request-manager |  | Oui |  |
| memory |  |  | Oui |
| approval-provider |  |  | Oui |

## 5. Comparaison des architectures

### A. Moteur entièrement dans Cloudflare Workers

Avantages :

- faible latence ;
- faible coût au démarrage ;
- API simple ;
- intégration D1/KV/R2 ;
- bon pour état et authentification.

Inconvénients :

- impossible d'exécuter directement Git CLI ;
- pas de filesystem complet ;
- pas de Node Test Runner ;
- pas de Playwright complet ;
- limites CPU/wall time ;
- impossible d'exécuter les tests actuels ;
- incompatibilité avec Security Guard filesystem.

Verdict :

**Inadapté pour le moteur complet.**

### B. Workers API + GitHub Actions pour moteur Node.js

Avantages :

- préserve presque tout le moteur Node.js ;
- GitHub Actions fournit Git, Node, tests et Playwright ;
- Workers fournit API, auth, D1/KV/R2 ;
- sécurité élevée ;
- permissions GitHub isolées ;
- coût potentiellement faible ;
- bonne autonomie.

Inconvénients :

- coordination Worker/Actions ;
- polling ou webhooks ;
- durée d'exécution GitHub ;
- stockage des artifacts ;
- authentification GitHub App.

Verdict :

**Architecture recommandée.**

### C. Workers API + serveur Ubuntu privé

Avantages :

- contrôle complet Node/Git/tests ;
- processus persistants ;
- Playwright ;
- stockage local ;
- exécution longue.

Inconvénients :

- coût serveur ;
- patching OS ;
- sauvegardes ;
- monitoring ;
- sécurité SSH ;
- maintenance ;
- exposition privée ;
- plus complexe.

Verdict :

**Réservé à une version future si GitHub Actions ne suffit plus.**

## 6. Architecture recommandée

### 6.1 Composants

1. **Frontend GitHub Pages**
   - dashboard ;
   - aucune clé ;
   - appels API authentifiés.

2. **Cloudflare API Worker**
   - auth ;
   - CSRF ;
   - rate limit ;
   - validation ;
   - D1/KV ;
   - déclenchement GitHub Actions ;
   - consultation rapports ;
   - approbations.

3. **GitHub Actions Runner**
   - clone ;
   - Git ;
   - specialists ;
   - tests ;
   - Security Guard ;
   - Executor ;
   - Patch Engine ;
   - Correction Engine ;
   - PR.

4. **GitHub App**
   - permissions minimales ;
   - déclenchement workflows ;
   - branches/PR ;
   - aucun PAT.

5. **D1**
   - rapports ;
   - corrections ;
   - approbations ;
   - statuts ;
   - jobs ;
   - logs non sensibles.

6. **KV**
   - sessions ;
   - rate limit ;
   - état temporaire ;
   - cache court.

7. **R2 optionnel**
   - rapports volumineux ;
   - diffs ;
   - artifacts ;
   - archives privées.

### 6.2 Schéma

```text
Navigateur
  -> Cloudflare Access
  -> API Worker
       -> D1/KV
       -> GitHub App API
       -> GitHub Actions dispatch

GitHub Actions
  -> checkout dépôt
  -> moteur Node.js TITAN
  -> Security Guard
  -> specialists
  -> tests
  -> patches
  -> branches
  -> PR
  -> callback / artifacts

Worker
  -> persiste rapports/états
  -> dashboard
```

### 6.3 Durable Objects

Durable Objects ne sont pas nécessaires au démarrage.

Ils deviennent utiles si :

- plusieurs requêtes concurrentes modifient la même correction ;
- verrouillage d'exécution requis ;
- orchestration longue ;
- état WebSocket/SSE ;
- idempotence distribuée ;
- prévention de doubles déclenchements.

Une file Cloudflare/Actions dispatch avec identifiant d'exécution suffit au début.

## 7. Sécurité imposée

Le backend doit :

- conserver Security Guard ;
- exécuter un second contrôle dans Actions ;
- utiliser GitHub App ;
- conserver hash du diff ;
- vérifier l'expiration ;
- invalider après modification ;
- interdire CRITICAL ;
- vérifier l'identité humaine ;
- protéger constitutions ;
- protéger `.git` ;
- protéger workflows sensibles ;
- interdire shell arbitraire ;
- ne jamais envoyer les secrets au navigateur.

## 8. Plan de déploiement

1. Valider cette architecture.
2. Créer un domaine/API Cloudflare.
3. Configurer Cloudflare Access/MFA.
4. Créer D1.
5. Créer KV.
6. Décider R2.
7. Créer la GitHub App.
8. Configurer les permissions minimales.
9. Ajouter les secrets Worker.
10. Ajouter les migrations D1.
11. Adapter les modules read-only au RepositoryAdapter.
12. Exposer le moteur Node dans GitHub Actions.
13. Ajouter callbacks/workflow_dispatch.
14. Tester dry-run.
15. Tester approbation/diff.
16. Tester une PR dans dépôt temporaire.
17. Activer progressivement.

## 9. Points à décider avant implémentation

- domaine exact ;
- IdP/Cloudflare Access ;
- durée approbation ;
- rôles ;
- rétention D1 ;
- R2 oui/non ;
- fréquence audits ;
- timeout GitHub Actions ;
- stockage privé des rapports ;
- stratégie de queue ;
- staging distinct.

## 10. Validation finale

Cette architecture est compatible avec la constitution TITAN à condition que :

- Workers ne soit jamais considéré comme environnement Node complet ;
- les opérations Git/filesystem restent dans GitHub Actions ;
- Security Guard reste obligatoire aux deux niveaux ;
- les approbations restent serveur-side ;
- aucune clé ne soit exposée ;
- les tests soient exécutés dans Actions ;
- aucune écriture ne provienne directement du dashboard.

Aucun fichier du projet n'a été modifié par cet audit.
