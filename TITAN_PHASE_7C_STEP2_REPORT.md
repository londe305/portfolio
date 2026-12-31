# TITAN AI - Rapport Phase 7C Etape 2

Date : 2026-12-31

## 1. Audit de la configuration existante

### Wrangler

Le fichier `cloudflare/wrangler.toml` declare :

- un Worker `titan-api` ;
- un environnement staging `titan-api-staging` ;
- D1 avec bindings `TITAN_DB` ;
- KV avec binding `TITAN_KV` ;
- CORS staging vers `https://londe305.github.io` ;
- variables Cloudflare Access vides.

Les identifiants D1/KV sont des placeholders.

Wrangler n'est pas installe dans l'environnement local actuel.

### Worker

Le Worker utilise `src/index.mjs` et conserve les routes `/api/titan/*`.

Les routes sont protegees par :

- authentification ;
- CSRF pour les POST ;
- roles ;
- rate limiting ;
- validation ;
- CORS strict.

### Frontend

Le dashboard utilise actuellement :

```text
/api/titan
```

Cette URL relative convient si un reverse proxy ou une passerelle same-origin existe.

Sans proxy same-origin, le frontend GitHub Pages ne peut pas atteindre directement un Worker sur un autre domaine avec des cookies/session sans configuration CORS, CSP et cookies adaptes.

La CSP actuelle autorise uniquement `connect-src 'self'`.

## 2. Options de domaine

### Option A - sous-domaine workers.dev

Forme illustrative non definitive :

```text
titan-api-staging.<sous-domaine-workers.dev>
```

Avantages :

- creation rapide ;
- aucune gestion DNS personnalisee ;
- separation staging/dev ;
- TLS automatique.

Limites :

- la valeur exacte depend du compte Cloudflare ;
- la route doit etre verifiee dans le compte ;
- l'origine doit etre ajoutee au CORS ;
- l'origine doit etre ajoutee a la CSP si le frontend appelle directement.

### Option B - domaine personnalise

Forme illustrative non definitive :

```text
titan-api-staging.<domaine-personnalise>
```

Avantages :

- domaine stable ;
- meilleure separation ;
- controle DNS ;
- URL plus lisible.

Prerequis :

- domaine ajoute au compte Cloudflare ;
- zone DNS active ;
- autorisation d'ajouter l'enregistrement ;
- certificat TLS Cloudflare ;
- route Worker configurée ;
- CORS/CSP mis a jour.

### Domaine choisi

Aucun domaine definitif n'est choisi.

Les noms exacts ne peuvent etre verifies sans :

- compte Cloudflare ;
- sous-domaine workers.dev attribué ;
- domaine personnalisé disponible ;
- autorisation DNS.

## 3. Configuration staging recommandee

Configuration locale recommandée :

```toml
[env.staging]
name = "titan-api-staging"

[env.staging.vars]
TITAN_ENV = "staging"
TITAN_ALLOWED_ORIGIN = "https://londe305.github.io"
TITAN_ACCESS_TEAM_DOMAIN = ""
TITAN_ACCESS_AUDIENCE = ""
TITAN_ACCESS_CERTS_URL = ""
TITAN_ADMIN_EMAILS = ""

[[env.staging.d1_databases]]
binding = "TITAN_DB"
database_name = "titan-staging"
database_id = "<ID_D1_STAGING>"

[[env.staging.kv_namespaces]]
binding = "TITAN_KV"
id = "<ID_KV_STAGING>"
```

Ne pas remplacer les placeholders avant creation des ressources autorisées.

## 4. Configuration CORS

Origine autorisee en staging :

```text
https://londe305.github.io
```

Headers attendus :

- `Access-Control-Allow-Origin`
- `Access-Control-Allow-Credentials`
- `Access-Control-Allow-Methods`
- `Access-Control-Allow-Headers`
- `Vary: Origin`

Pour une API sur domaine distinct, les cookies doivent etre :

- `Secure`
- `HttpOnly`
- `SameSite=None` si cross-site

La politique actuelle utilise `SameSite=Lax`, à revalider pour un domaine API cross-site.

## 5. CSP frontend

La CSP actuelle contient :

```text
connect-src 'self'
```

Si l'API est sur domaine distinct, ajouter uniquement l'origine exacte approuvee, par exemple :

```text
connect-src 'self' https://titan-api-staging.example.invalid
```

Ne pas ajouter de wildcard.

Si une passerelle same-origin est utilisée, aucune modification CSP cross-origin n'est nécessaire.

## 6. Cloudflare Access

Cloudflare Access ne doit pas être active avant :

- domaine/API staging defini ;
- issuer/audience/certs connus ;
- liste admins valide ;
- tests JWT ;
- politique d'authentification ;
- MFA.

Variables attendues :

- `TITAN_ACCESS_TEAM_DOMAIN`
- `TITAN_ACCESS_AUDIENCE`
- `TITAN_ACCESS_CERTS_URL`
- `TITAN_ADMIN_EMAILS`

## 7. API_BASE_URL frontend

Une variable frontend recommandée est :

```text
TITAN_API_BASE_URL
```

Elle doit etre injectée uniquement comme valeur publique de configuration.

Pour same-origin :

```text
/api/titan
```

Pour API cross-origin :

```text
https://<domaine-staging>/api/titan
```

Le frontend ne doit pas contenir de secret.

## 8. Commandes locales preparees

Verifier Wrangler :

```text
npx wrangler --version
```

Lister les ressources Cloudflare apres autorisation :

```text
npx wrangler d1 list
npx wrangler kv namespace list
npx wrangler deployments list --env staging
```

Creer D1 staging apres autorisation :

```text
npx wrangler d1 create titan-staging
```

Creer KV staging apres autorisation :

```text
npx wrangler kv namespace create TITAN_KV --env staging
```

Appliquer migrations staging apres autorisation :

```text
npx wrangler d1 migrations apply titan-staging --env staging --remote
```

Verifier un deploiement staging sans publier :

```text
npx wrangler deploy --env staging --dry-run
```

## 9. Procedure de verification

Apres creation autorisee :

1. verifier le domaine/API ;
2. verifier les bindings D1/KV ;
3. verifier les migrations ;
4. verifier CORS ;
5. verifier Cloudflare Access ;
6. tester GET status ;
7. tester session/CSRF ;
8. tester dry-run-fix ;
9. tester approbation avec diff ;
10. verifier les logs sans secret.

## 10. Risques et limites

- aucun domaine disponible n'a ete verifie ;
- aucun compte Cloudflare n'a ete inspecté ;
- Wrangler n'est pas installe dans l'environnement actuel ;
- les IDs D1/KV sont placeholders ;
- les secrets ne sont pas configurés ;
- Cloudflare Access n'est pas actif ;
- aucun déploiement n'a été effectué ;
- aucune ressource Cloudflare n'a été créée.

## 11. Actions necessitant autorisation

- confirmer le domaine workers.dev attribué ;
- confirmer un domaine personnalisé ;
- créer D1 staging ;
- créer KV staging ;
- appliquer les migrations ;
- configurer Cloudflare Access ;
- créer les secrets ;
- modifier CSP/CORS ;
- déployer staging ;
- tester staging.

Aucun domaine réel n'a été inventé ou enregistré.
