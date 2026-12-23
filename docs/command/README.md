# MENÈS COMMAND — architecture portable, cloud-first

**Phase actuelle : 1 — runtime local, production en attente d’accès.** Compose, Postgres, Caddy et PWA se lancent depuis [`command/`](../../command/README.md). Le budget VPS est validé ; le droplet Toronto n’est pas encore créé. Voir [09-PHASE1-PROD.md](09-PHASE1-PROD.md). La boutique publique (`mymenes.com`) reste sur Netlify. Ledger Maison reste aujourd’hui un outil **local Windows**. JARVIS n’orchestre pas encore de modèles.

L’ordinateur personnel du propriétaire est un **client** et, en option, une machine de développement. Il n’est **jamais** le serveur de production.

## Livrables (ordre demandé)

| # | Document | Contenu |
| --- | --- | --- |
| 1 | [01-ARCHITECTURE.md](01-ARCHITECTURE.md) | Diagramme révisé, séparation des services, PWA multi-appareils |
| 2 | [02-HOSTING.md](02-HOSTING.md) | Exigences VPS / dédié / Linux / Windows dev / matériel futur |
| 3 | [03-COSTS.md](03-COSTS.md) | Coûts mensuels estimés par configuration |
| 4 | [04-DOCKER-COMPOSE.md](04-DOCKER-COMPOSE.md) + [design/docker-compose.yml](design/docker-compose.yml) | Design Compose, volumes persistants, réseaux |
| 5 | [05-DATABASE.md](05-DATABASE.md) | PostgreSQL, migrations, sauvegardes, export |
| 6 | [06-MIGRATION.md](06-MIGRATION.md) | Déplacement d’un serveur à un autre, un seul écrivain |
| 7 | [07-SECURITY.md](07-SECURITY.md) | HTTPS, auth, rôles, secrets, réseau, audit |

Ensuite : [08-PHASES.md](08-PHASES.md) — implémentation contrôlée, sans tout brancher d’un coup.

## Décision d’architecture (résumé)

```
Appareils (Win / Mac / iPad / iPhone / navigateur)
        │  HTTPS + session authentifiée
        ▼
Hôte always-on (VPS, dédié, ou plus tard matériel propriétaire)
  Caddy (HTTPS) → PWA COMMAND + API
  PostgreSQL (réseau interne seulement)
  Redis (file de tâches + verrous, persistant)
  Worker + scheduler (idempotence)
  JARVIS → adaptateur IA (Ollama | API distante | GPU futur)
  Stockage fichiers (volume disque + copie objet hors site)
  Monitoring + coûts + alertes
```

Fournisseurs (Netlify, Backblaze, Hetzner, DigitalOcean, OpenAI, …) restent derrière des **adaptateurs**. On peut les remplacer sans réécrire COMMAND.

Runtime phase 1 : [`command/README.md`](../../command/README.md).

## Ce qui ne change pas dans cette phase

- Pas de bascule DNS de `mymenes.com`.
- Pas de second PostgreSQL writable en production.
- Pas d’augmentation de dépense payante au-delà de la config A sans nouvel accord du propriétaire.
- Ledger : les extraits bancaires restent chiffrés ; la migration vers l’hôte COMMAND exigera une décision explicite (données sensibles).
