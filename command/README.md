# MENÈS COMMAND — runtime phase 1

Hôte local de développement. Ce n’est **pas** la production, et aucun VPS n’est loué ici.

Le PC (ou cette VM) lance Docker. Les données vivent dans des volumes nommés. Postgres et Redis n’ont **aucun** port publié.

## Démarrer en local

```bash
cd command
sh scripts/bootstrap-dev.sh
docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d --build
sh scripts/verify.sh
```

Puis ouvrir [http://127.0.0.1:8088/](http://127.0.0.1:8088/).

Santé : [http://127.0.0.1:8088/health](http://127.0.0.1:8088/health)

- `application` — API + Postgres + Redis + disque
- `ai` — indépendant ; `unavailable` tant qu’aucun fournisseur n’est configuré
- `agents` — indépendants ; JARVIS est en standby jusqu’à la phase 5

## Production (budget config A validé ; accès DigitalOcean + DNS WHC requis)

Voir [`../docs/command/09-PHASE1-PROD.md`](../docs/command/09-PHASE1-PROD.md).

Sur un VPS always-on, secrets dans `command/secrets/` (hors git), `COMMAND_DOMAIN=command.example.com`, puis :

```bash
docker compose up -d --build
```

Caddy publie 80/443 et obtient Let’s Encrypt. Ne pas utiliser `docker-compose.dev.yml` en production.

## Arrêt

```bash
docker compose -f docker-compose.yml -f docker-compose.dev.yml down
```

`down` sans `-v` conserve Postgres, Redis et les fichiers.
