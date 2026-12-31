# TITAN Cloudflare — lancement local

Cette infrastructure est locale et n'est pas déployée.

## Prérequis

- Node.js 20 ou supérieur ;
- Wrangler compatible avec ES Modules ;
- bindings D1/KV locaux uniquement.

## Tests

Depuis la racine du dépôt :

```text
Get-ChildItem cloudflare/test/*.test.mjs | ForEach-Object { node --test $_.FullName }
```

Sur Linux/macOS :

```text
for f in cloudflare/test/*.test.mjs; do node --test "$f"; done
```

## Variables attendues

Ces valeurs doivent rester dans les Secrets Cloudflare ou dans l'environnement local sécurisé :

- `TITAN_GITHUB_APP_ID`
- `TITAN_GITHUB_APP_PRIVATE_KEY`
- `TITAN_GITHUB_ACTIONS_TOKEN`
- `TITAN_GITHUB_ACTIONS_DISPATCH_URL`
- `TITAN_RATE_LIMIT`

Ne jamais les placer dans `wrangler.toml`.

## Bindings locaux

`wrangler.toml` déclare :

- `TITAN_DB` vers D1 ;
- `TITAN_KV` vers KV.

Les identifiants présents sont des placeholders. Aucun binding distant n'est créé par ce dépôt.

## CORS

Le frontend local peut utiliser `http://localhost:8080`.

Le frontend GitHub Pages utilise `https://londe305.github.io` en environnement staging.

Toute origine réelle doit être ajoutée explicitement à `TITAN_ALLOWED_ORIGIN`. Les requêtes cross-origin doivent conserver les cookies avec `credentials: include`.

## Cloudflare Access

La vérification du JWT est prévue pour l'en-tête `Cf-Access-Jwt-Assertion`.

Les valeurs `TITAN_ACCESS_TEAM_DOMAIN`, `TITAN_ACCESS_AUDIENCE` et `TITAN_ACCESS_CERTS_URL` doivent être configurées lors de l'intégration Cloudflare Access. Elles ne sont pas activées dans les placeholders locaux.

## Migrations

Les migrations sont dans `migrations/`.

Avant tout déploiement, elles devront être appliquées par Wrangler dans un environnement Cloudflare explicitement validé.

## Statut

Les services sont des interfaces locales/mocks. Aucun appel GitHub réel, OpenAI réel ou déploiement Cloudflare n'est effectué.
