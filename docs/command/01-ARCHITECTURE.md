# 1. Architecture révisée

## Décision actuelle

Le propriétaire a choisi le **mode local**, sans VPS payant. COMMAND tourne sur le PC. L’iPad et les autres appareils ouvrent la même PWA. Si le PC est éteint, COMMAND local s’arrête. L’architecture always-on ci-dessous reste le contrat si un hôte distant est choisi plus tard.

## Contrainte d’origine

MENÈS COMMAND doit rester en ligne si l’ordinateur personnel est éteint. L’application primaire tourne alors sur un **serveur always-on**. Tous les appareils se connectent à **la même** application centrale authentifiée.

## État actuel (constaté dans ce dépôt)

| Surface | Où ça tourne aujourd’hui | Dépend du PC ? |
| --- | --- | --- |
| Boutique `mymenes.com` | Netlify + Functions + Blobs | Non (déjà always-on) |
| Console admin | Netlify | Non |
| Ambassador PWA | Netlify | Non |
| Ledger Maison | Docker / Python **sur le PC Windows** | **Oui** |
| MENÈS COMMAND / JARVIS | Absent du dépôt | — |

Ledger est donc le premier composant qui casse la règle « PC éteint = système mort ». COMMAND doit absorber ou remplacer ce modèle local.

## Diagramme cible

```mermaid
flowchart TB
  subgraph clients [Clients : PC, iPad, iPhone, navigateur]
    WIN[Windows]
    MAC[Mac]
    IPAD[iPad]
    IPH[iPhone]
    BR[Navigateur]
  end

  subgraph host [Hôte always-on]
    CADDY[Caddy HTTPS]
    PWA[Frontend PWA COMMAND]
    API[Backend API]
    JARVIS[Orchestration JARVIS]
    WORKER[Background workers]
    SCHED[Scheduler]
    PG[(PostgreSQL)]
    REDIS[(Redis AOF)]
    FILES[Fichiers persistants]
    MON[Monitoring + coûts]
  end

  subgraph adapters [Adaptateurs isolés]
    AI[IA: Ollama / API / GPU]
    OBJ[Objet: disque / B2 / S3]
    MAIL[Email / push]
    SHOP[Boutique Netlify ou futur hôte]
    PAY[Paiements]
  end

  WIN --> CADDY
  MAC --> CADDY
  IPAD --> CADDY
  IPH --> CADDY
  BR --> CADDY
  CADDY --> PWA
  CADDY --> API
  API --> PG
  API --> REDIS
  API --> FILES
  API --> JARVIS
  JARVIS --> AI
  WORKER --> REDIS
  WORKER --> PG
  SCHED --> REDIS
  API --> adapters
  MON --> API
  MON --> PG
  MON --> AI
```

## Séparation des services

| Service Compose | Rôle | Persistance |
| --- | --- | --- |
| `caddy` | TLS, reverse proxy, seul port public 80/443 | Certificats volume |
| `web` | PWA COMMAND (statique + service worker) | Aucune (rebuild) |
| `api` | Auth, RBAC, métier COMMAND, adaptateurs | Aucune (état dans PG / fichiers) |
| `postgres` | Base primaire | Volume `pg-data` + dumps hors site |
| `redis` | File, verrous, cache session optionnel | Volume `redis-data` (AOF) |
| `worker` | Tâches asynchrones, reprises | File Redis + lignes PG |
| `scheduler` | Crons (sauvegardes, alertes, imports) | Jobs en PG, verrou leader |
| `jarvis` | Orchestration agents / choix de modèle | Historique en PG |
| `ollama` | Modèles locaux (profil optionnel) | Volume `ollama-models` |
| `files` | API fichiers ou montage partagé | Volume `file-data` |
| `backup` | `pg_dump` + archive fichiers + upload objet | Artefacts hors hôte |
| `monitor` | Santé, métriques, coûts | Volume métriques court + PG |

Chaque service a un healthcheck. `restart: unless-stopped`. PostgreSQL **n’expose aucun port** sur l’interface publique.

## PWA multi-appareils

Une seule origine HTTPS (`command.<domaine>`). Le service worker met en cache le shell UI ; les données viennent toujours du serveur. iPhone / iPad : installation « Sur l’écran d’accueil », cookies `Secure` + `SameSite`. Aucune logique métier uniquement dans le navigateur.

## Santé distinguée

Le endpoint `/health` retourne **trois** états indépendants :

1. **Application** — API + Postgres + disque.
2. **Fournisseur IA** — Ollama local ou API distante (COMMAND peut rester up si l’IA est down).
3. **Agents** — chaque agent JARVIS (ledger, boutique, ops) a son propre statut.

Un agent down n’implique pas que COMMAND est down.

## Adaptateurs

Le code métier appelle des interfaces (`AiProvider`, `ObjectStore`, `ShopCatalog`, `Notifier`). Les implémentations Netlify / Hetzner / OpenAI / Ollama vivent dans `adapters/`. Changer de fournisseur = changer la config + l’adaptateur, pas le domaine.

## Boutique publique

Phase 0–N : `mymenes.com` reste sur Netlify (déjà indépendant du PC). COMMAND **lit** la boutique via l’adaptateur boutique. Une migration boutique vers le même hôte Docker est possible plus tard, sans être requise pour que COMMAND soit always-on.
