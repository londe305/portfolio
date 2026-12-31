# Security Guard TITAN AI

## Fonctionnement

Toutes les operations de modification passees par `agent/core/executor.mjs` doivent etre validees par `agent/core/security-guard.mjs`.

Operations controlees :

- `write`
- `overwrite`
- `delete`
- `rename`
- `move`
- `create`

Le guard doit etre appele avant toute operation du systeme de fichiers. Il ne doit jamais etre contourne par un specialiste.

## Racine autorisee

Toutes les ressources sont resolues relativement a la racine du depot autorisee.

Le guard refuse :

- les chemins absolus situés hors du depot ;
- les chemins contenant `..` ;
- les chemins normalises hors depot ;
- les chemins Windows ou Linux ;
- les liens symboliques pointant hors depot ;
- les liens symboliques pointant vers une ressource protegee.

Les chemins reels sont verifies avant chaque operation sensible.

## Permissions

Le guard retourne trois decisions :

- `ALLOW` : operation autorisee ;
- `DENY` : operation interdite ;
- `REQUIRES_APPROVAL` : validation humaine externe requise.

Une validation humaine est fournie par un `approvalProvider` externe au modele IA. Le modele ne peut pas transformer un refus en autorisation.

## Ressources protegees

La configuration est stockée dans `agent/policies/protected-files.json`.

Les constitutions suivantes sont protegees :

- `TITAN_AI_CONSTITUTION.md`
- `agent/prompts/portfolio-constitution.md`

Les dossiers declares comme proteges sont également interdits en modification automatique. Les chemins declares avec validation humaine exigent une autorisation externe avant l'operation.

## Executor

`agent/core/executor.mjs` impose :

- un nom de branche dediee ;
- une branche differente de `main` et `master` ;
- le passage obligatoire par le Security Guard ;
- la verification de la branche courante avant chaque operation.

Les spécialistes ne disposent pas d'une fonction d'ecriture directe.

## Journal de securite

`agent/core/security-journal.mjs` écrit les evenements dans un emplacement privé.

Par defaut, le journal est enregistré dans le dossier temporaire du systeme :

`<temp>/titan-ai/security.jsonl`

Il peut etre configure via `TITAN_SECURITY_LOG`.

Le journal contient :

- date ;
- identifiant d'execution ;
- agent demandeur ;
- operation ;
- fichier concerne ;
- resultat ;
- motif ;
- identifiant d'execution.

Les secrets et contenus sensibles ne sont pas ecrits dans le journal.

## Tests

La suite `agent/tests/security-guard.test.mjs` couvre notamment :

- creation autorisee ;
- modification, suppression, renommage et déplacement interdits ;
- chemin absolu protege ;
- séparateurs Windows ;
- path traversal ;
- sortie du depot ;
- lien symbolique protege ;
- opération non autorisee ;
- contournement de l'executor ;
- validation humaine requise ;
- identite byte par byte des constitutions ;
- distribution aux six spécialistes.
