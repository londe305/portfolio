# Variables et secrets Cloudflare TITAN

## Variables publiques de configuration

- `TITAN_ENV`
- `TITAN_ALLOWED_ORIGIN`
- `TITAN_ACCESS_TEAM_DOMAIN`
- `TITAN_ACCESS_AUDIENCE`
- `TITAN_ACCESS_CERTS_URL`
- `TITAN_ADMIN_EMAILS`
- `TITAN_RATE_LIMIT`

## Secrets

- `TITAN_GITHUB_APP_ID`
- `TITAN_GITHUB_APP_PRIVATE_KEY`
- `TITAN_GITHUB_ACTIONS_TOKEN`
- `TITAN_GITHUB_ACTIONS_DISPATCH_URL`

## Bindings

- `TITAN_DB` : D1
- `TITAN_KV` : KV

## Règles

- aucun secret dans `wrangler.toml` ;
- aucun secret dans Git ;
- aucun secret dans les réponses API ;
- aucun secret dans les journaux ;
- aucune valeur réelle fournie par le dépôt ;
- les secrets doivent être créés uniquement après autorisation.
