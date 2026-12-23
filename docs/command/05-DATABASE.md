# 5. Architecture base de données et stockage

## Moteur

**PostgreSQL 16** est la base de production primaire. SQLite de Ledger Maison n’est acceptable qu’en local transitoire ; la cible COMMAND est Postgres.

Credentials : utilisateur `command`, mot de passe dans un secret fichier, jamais dans l’image ni dans git. Postgres écoute seulement sur le réseau Docker `internal`.

## Schémas (cible)

| Schéma | Contenu |
| --- | --- |
| `auth` | users, roles, sessions, devices, totp |
| `audit` | journal append-only (qui, quoi, quand, ip, résultat) |
| `jobs` | file persistante, idempotency_key UNIQUE, statut, tentatives |
| `jarvis` | conversations, choix de modèle, tokens, coût estimé |
| `files` | métadonnées fichiers (chemin volume, sha256, taille, owner) |
| `cost` | compteurs hébergement / IA / stockage / API / réseau, plafonds |
| `ledger` | journal COMMAND local en cents ; Ledger Maison Windows reste séparé |
| `ops` | santé agents, incidents, accusés d’alerte |

Migrations **versionnées** (`schema_migrations` + fichiers `0001_….sql` numérotés). Appliquer au démarrage de `api` en mode déployé, ou via job dédié. Jamais de changement manuel silencieux en prod.

## Sauvegardes

| Quoi | Fréquence | Où |
| --- | --- | --- |
| `pg_dump -Fc` | quotidien + avant migration | volume local `backup-data` ; copie hors site seulement si le propriétaire la décide |
| WAL / PITR | option phase ultérieure | même région + copie |
| Fichiers `file-data` | quotidien | archive tar sur `backup-data` |
| Config Compose + Caddyfile | à chaque changement | git (sans secrets) |
| Secrets | copie hors ligne propriétaire | gestionnaire / coffre, pas le repo |

Rétention proposée : 7 quotidiennes, 4 hebdo, 6 mensuelles. Tester une **restauration** au moins une fois par trimestre.

## Restauration

1. Hôte propre, volumes vides.
2. Restaurer secrets.
3. `pg_restore` du dump choisi.
4. Restaurer `file-data`.
5. `docker compose up`.
6. Vérifier checksums fichiers + `SELECT count(*)` tables critiques.
7. Healthchecks verts.

## Export / import

- Export : dump Postgres + archive fichiers + `manifest.json` (versions images, checksums, date).
- Import : même manifeste sur le nouvel hôte. Voir [06-MIGRATION.md](06-MIGRATION.md).

## Fichiers

Les binaires ne vont **pas** dans Postgres (sauf petits blobs justifiés). Métadonnées en base, octets sur `file-data`, copie objet. Chiffrement au repos pour relevés bancaires (AES-256-GCM, clé dérivée / KMS fichier).

## Redis

Pas une source de vérité métier. AOF pour ne pas perdre la file. En cas de perte Redis : reconstruire les jobs `queued` depuis la table `jobs` Postgres.

## Règle d’or

Un seul Postgres **writable** de production. Un replica lecture seule est autorisé plus tard ; deux writers indépendants sont interdits.
