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
