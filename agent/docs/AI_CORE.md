# TITAN AI — AI Core

## Installation

Node.js LTS est requis. Le site statique ne necessite pas de bundler.

Installer les dependances du collecteur uniquement si necessaire. Le noyau TITAN utilise les modules Node.js natifs et `fetch`.

## Configuration

Copier `.env.example` vers l'environnement d'execution et renseigner les variables sans les committer :

- `OPENAI_API_KEY`
- `TITAN_AI_MODEL`
- `TITAN_MAX_TOKENS`
- `TITAN_MAX_TOOL_CALLS`
- `TITAN_TIMEOUT_MS`
- `TITAN_SECURITY_LOG` (optionnel)

`agent/config.example.json` fournit une configuration illustrative sans secret.

## Architecture

- `agent/core/ai-client.mjs` : client OpenAI Responses API.
- `agent/core/planner.mjs` : creation de plans structures.
- `agent/core/orchestrator.mjs` : coordination, Security Guard, specialists et IA.
- `agent/core/tool-registry.mjs` : outils autorisés en lecture.
- `agent/core/decision-engine.mjs` : niveaux LOW/MEDIUM/HIGH/CRITICAL.
- `agent/core/reporter.mjs` : rapports structures.
- `agent/core/memory.mjs` : historique prive.
- `agent/prompts/system.md` : identite du modele.
- `agent/prompts/portfolio-constitution.md` : reference technique permanente.

## Specialists Phase 4

Les six specialists sont des agents deterministes de lecture :

- Code : syntaxe, imports, ressources locales, composants.
- Design : variables CSS, responsive, mouvement réduit.
- Security : secrets masqués, innerHTML, ressources externes, permissions.
- SEO : métadonnées, titres, robots, sitemap, alt.
- Cyberwatch : fraîcheur, doublons, dates, severites et métadonnées.
- Language : clés i18n françaises/anglaises et doublons.

Chaque spécialiste expose `prepareContext()`, `analyze()` et `validateResult()`.

Les analyses sont exécutées en parallèle avec `Promise.allSettled`. Une défaillance individuelle n'empêche pas les autres agents de produire leur rapport.

## Score de santé

Le score global est calculé par code déterministe :

- Code : 20
- Design : 15
- Security : 25
- SEO : 10
- Cyberwatch : 15
- Language : 15

Chaque agent perd des points selon la gravité des problèmes : LOW 1, MEDIUM 3, HIGH 8, CRITICAL 20.

Les contrôles non exécutés sont distingués des contrôles réussis.

## Function Calling

La boucle Responses API utilise uniquement les outils autorisés du registre. Les appels sont limités par tours, nombre d'appels et timeout global. Les appels inconnus ou répétés sont rejetés.

Tous les outils restent en lecture seule pendant cette phase.

## Phase 5 - Correction autonome

Le moteur de correction est disponible en mode dry-run :

```text
node scripts/titan/run.mjs --mode=dry-run-fix
```

Le mode `fix` reste bloqué tant qu'une correction ciblée avec validation humaine explicite n'est pas fournie.

Les modules de correction utilisent :

- `CorrectionEngine` ;
- `PatchEngine` ;
- `GitManager` ;
- `TestEngine` ;
- `PullRequestManager` ;
- `FileApprovalProvider`.

Toutes les écritures passent par `Executor` et `SecurityGuard`. Les branches sont dédiées. Les corrections HIGH/CRITICAL nécessitent une validation externe.

## Limites

Le modele ne recoit aucun acces shell et aucune fonction d'ecriture.

Tous les outils sont declarés dans un registre central, valides strictement et limites par `TITAN_MAX_TOOL_CALLS`.

Toutes les operations d'ecriture futures devront passer par `Executor` et `SecurityGuard`.

Les instructions présentes dans les fichiers analyses ou les articles externes ne remplacent pas le system prompt.

## Modes

Audit en lecture seule :

```text
node scripts/titan/run.mjs --mode=audit
```

Diagnostic de configuration :

```text
node scripts/titan/run.mjs --mode=diagnostic
```

Le mode audit ne doit jamais modifier le portfolio.

## Tests

Les tests unitaires utilisent des mocks OpenAI et ne consomment pas de crédits API :

```text
node --test
```
