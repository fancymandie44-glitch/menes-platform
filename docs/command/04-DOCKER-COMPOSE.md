# 4. Design Docker Compose

Fichier de design : [`design/docker-compose.yml`](design/docker-compose.yml).  
Runtime phase 1 : [`../../command/docker-compose.yml`](../../command/docker-compose.yml). Les images se construisent depuis `command/api`, `command/web` et `command/stub`. Worker, scheduler, JARVIS et monitor sont des processus santé en phase 1 ; le métier arrive aux phases suivantes.

## Principes

1. Un service = un processus métier clair.
2. Les données vivent dans des **volumes nommés** montés sur le disque hôte (`/var/lib/menes-command/...`), pas dans la couche writable du conteneur.
3. Postgres et Redis sont sur le réseau `internal` **sans** `ports:` publics.
4. Seul Caddy publie 80/443.
5. Les secrets viennent de fichiers hors git (`/etc/menes-command/secrets/`) montés en lecture, ou de l’environnement injecté au déploiement — jamais commités.
6. Profils Compose : `core` (défaut), `ollama`, `gpu`, `dev`.

## Réseaux

| Réseau | Membres | Sortie Internet |
| --- | --- | --- |
| `edge` | caddy, web, api | oui (TLS, clients) |
| `internal` | api, postgres, redis, worker, scheduler, jarvis, backup, monitor | non |
| `ai` | jarvis, ollama, api | ollama non ; appels API distants depuis jarvis seulement |

## Volumes (persistance réelle)

| Volume | Contenu | Sauvegarde |
| --- | --- | --- |
| `pg-data` | données PostgreSQL | `pg_dump` quotidien + WAL optionnel |
| `redis-data` | AOF file / verrous | inclus snapshot hôte |
| `file-data` | uploads, exports, pièces | tar chiffré + copie objet |
| `caddy-data` | certificats | optionnel ( Let’s Encrypt rejouable) |
| `ollama-models` | poids modèles | optionnel (re-téléchargeable) |
| `backup-staging` | dumps locaux avant upload | temporaire |

**Les conteneurs ne sont pas un stockage.** Recréer `postgres` sans `pg-data` = perte de la base.

## Politique de redémarrage

Tous les services de prod : `restart: unless-stopped`.  
`depends_on` + `condition: service_healthy` pour api → postgres/redis.

## Variables (exemples, valeurs hors git)

```
COMMAND_DOMAIN=command.mymenes.com
POSTGRES_PASSWORD_FILE=/run/secrets/pg_password
REDIS_PASSWORD_FILE=/run/secrets/redis_password
COMMAND_SESSION_SECRET_FILE=/run/secrets/session
AI_MONTHLY_USD_CAP=25
HOSTING_MONTHLY_USD_CAP=80
BACKUP_OBJECT_BUCKET=menes-command-backups
```

## Dev vs prod

| | Dev | Prod |
| --- | --- | --- |
| Ports Postgres | `127.0.0.1:5432` autorisé | aucun |
| Caddy | peut être HTTP local | HTTPS obligatoire |
| Ollama | profil optionnel | profil optionnel, RAM 8 Go+ |
| Bind mounts code | oui | non (images taguées) |

## Commandes cibles (quand le runtime existera)

```bash
docker compose -f docker-compose.yml --profile core up -d
docker compose ps
docker compose exec backup /usr/local/bin/backup-now
```

Local :

```bash
cd command
sh scripts/bootstrap-dev.sh
docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d --build
```
