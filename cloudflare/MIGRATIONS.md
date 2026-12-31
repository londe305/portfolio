# Migrations D1 TITAN

Les migrations sont conçues pour D1.

## Ordre

1. `0001_initial.sql`
2. `0002_indexes.sql`

## Tables

- executions
- reports
- agents
- findings
- corrections
- approvals
- pull_requests
- audit_log

## Contraintes

- statuts limités par `CHECK` ;
- relations via clés étrangères ;
- clés uniques ;
- timestamps UTC sous forme ISO ;
- hash de diff ;
- expiration d'approbation ;
- index sur les recherches principales.

## Avant production

- appliquer dans un environnement staging ;
- sauvegarder ;
- vérifier les migrations ;
- vérifier les contraintes ;
- tester les doubles déclenchements ;
- tester l'expiration ;
- confirmer les politiques de rétention.
