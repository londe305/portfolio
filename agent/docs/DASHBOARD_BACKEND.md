# TITAN Dashboard — architecture backend

Le dashboard frontend est intégré au portfolio GitHub Pages. Il ne possède aucune clé OpenAI ou GitHub et ne doit jamais les recevoir.

## Backend recommandé

Cloudflare Workers est la solution privilégiée. Le backend doit être hébergé séparément du portfolio et exposé par une route HTTP protégée.

Pour GitHub Pages, le frontend utilise actuellement des routes relatives `/api/titan/*`. Une passerelle ou un proxy same-origin doit donc être configurée. Si le Worker est appelé directement, ajouter uniquement son origine exacte à `connect-src` dans la CSP de `index.html`.

## Authentification

- sessions sécurisées ;
- authentification forte ;
- cookies `HttpOnly`, `Secure`, `SameSite` adapté ;
- protection CSRF ;
- autorisation server-side pour chaque route ;
- aucune session publique pour les commandes sensibles ;
- aucune commande shell arbitraire.

## Routes

| Méthode | Route | Usage |
|---|---|---|
| GET | `/api/titan/status` | état du backend et compteurs |
| GET | `/api/titan/agents` | état des six agents |
| GET | `/api/titan/reports` | liste des rapports |
| GET | `/api/titan/reports/:id` | détail d'un rapport |
| GET | `/api/titan/corrections` | corrections |
| GET | `/api/titan/pull-requests` | Pull Requests |
| POST | `/api/titan/audit` | déclenchement audit |
| POST | `/api/titan/dry-run-fix` | dry-run sans modification |
| POST | `/api/titan/approvals/:id/approve` | validation humaine |
| POST | `/api/titan/approvals/:id/reject` | refus humain |

Chaque route doit appliquer authentification, autorisation, validation JSON et limitation de fréquence.

## États attendus

Le frontend distingue explicitement :

- backend non configuré ;
- chargement ;
- disponible ;
- indisponible ;
- erreur de connexion ;
- données inexistantes ;
- audit en cours/terminé ;
- validation requise.

Une réponse 404 ou l'absence de données ne signifie pas que le système est opérationnel.

## Secrets

Les variables suivantes restent côté backend :

- `OPENAI_API_KEY`
- `GITHUB_APP_TOKEN`
- `GITHUB_REPOSITORY`
- secrets de session
- secret CSRF

Elles ne doivent jamais être envoyées au navigateur ou incluses dans les rapports publics.

## Variables frontend

Aucune clé secrète n'est nécessaire dans le frontend. Les routes relatives restent la configuration actuelle. Toute origine Worker externe doit être ajoutée explicitement à la CSP.

## Déploiement

Le backend n'est pas déployé avec GitHub Pages. La configuration Cloudflare doit être réalisée séparément. Tant qu'il n'est pas configuré, le dashboard affiche un état backend non configuré et ne présente aucune donnée fictive.
