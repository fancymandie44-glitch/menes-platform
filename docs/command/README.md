# MENÈS COMMAND — architecture portable, cloud-first

**Phase actuelle : core foundation sur le runtime local déjà livré.** Login `mucci514`, jobs, fichiers, sauvegardes, IA plafonnée, alertes, journal Ledger COMMAND. Compose, Postgres, Caddy et PWA se lancent depuis [`command/`](../../command/README.md). Le tableau de bord exige une session. L’iPad ouvre la même PWA sur le Wi-Fi du PC. Voir [09-PHASE1-PROD.md](09-PHASE1-PROD.md). La boutique publique (`mymenes.com`) reste sur Netlify. Ledger Maison reste un outil **local Windows**. JARVIS reste en attente tant qu’aucun fournisseur IA n’est choisi.

Le PC personnel fait tourner COMMAND en mode local. Un serveur always-on pourra le remplacer plus tard, sans changer la PWA.

## Livrables (ordre demandé)

| # | Document | Contenu |
| --- | --- | --- |
| 1 | [01-ARCHITECTURE.md](01-ARCHITECTURE.md) | Diagramme révisé, séparation des services, PWA multi-appareils |
| 2 | [02-HOSTING.md](02-HOSTING.md) | PC local actuel, VPS optionnel plus tard, matériel futur |
| 3 | [03-COSTS.md](03-COSTS.md) | Coûts mensuels estimés par configuration |
| 4 | [04-DOCKER-COMPOSE.md](04-DOCKER-COMPOSE.md) + [design/docker-compose.yml](design/docker-compose.yml) | Design Compose, volumes persistants, réseaux |
| 5 | [05-DATABASE.md](05-DATABASE.md) | PostgreSQL, migrations, sauvegardes, export |
| 6 | [06-MIGRATION.md](06-MIGRATION.md) | Déplacement d’un serveur à un autre, un seul écrivain |
| 7 | [07-SECURITY.md](07-SECURITY.md) | HTTPS, auth, rôles, secrets, réseau, audit |

Ensuite : [08-PHASES.md](08-PHASES.md) — implémentation contrôlée, sans tout brancher d’un coup.  
Fondation centrale : [10-CORE-FOUNDATION.md](10-CORE-FOUNDATION.md).  
AI Workforce : [11-AI-WORKFORCE.md](11-AI-WORKFORCE.md).  
Starter V1 : [12-V1-STARTER.md](12-V1-STARTER.md).

## Décision d’architecture (résumé)

```
Appareils (Win / Mac / iPad / iPhone / navigateur)
        │  HTTPS + session authentifiée
        ▼
Hôte actuel : PC local. Hôte cible plus tard : always-on (VPS, dédié, ou matériel propriétaire)
  Caddy (HTTPS) → PWA COMMAND + API
  PostgreSQL (réseau interne seulement)
  Redis (file de tâches + verrous, persistant)
  Worker + scheduler (idempotence)
  JARVIS → adaptateur IA (Ollama | API distante | GPU futur)
  Stockage fichiers (volume disque + copie objet hors site)
  Monitoring + coûts + alertes
```

Fournisseurs (Netlify, Backblaze, Hetzner, DigitalOcean, OpenAI, …) restent derrière des **adaptateurs**. On peut les remplacer sans réécrire COMMAND.

Runtime local : [`command/README.md`](../../command/README.md).

## Ce qui ne change pas dans cette phase

- Pas de bascule DNS de `mymenes.com`.
- Pas de second PostgreSQL writable en production.
- Pas d’augmentation de dépense payante : le propriétaire a choisi le mode local, sans VPS.
- Ledger : les extraits bancaires restent chiffrés ; la migration vers l’hôte COMMAND exigera une décision explicite (données sensibles).
