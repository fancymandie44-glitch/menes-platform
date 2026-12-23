# 6. Stratégie de migration d’hôte

Objectif : déplacer **toute** l’application COMMAND d’un serveur A vers un serveur B sans deux bases production writables en parallèle.

## Préparation (B encore vide)

1. Provisionner B (Docker, pare-feu, DNS TTL bas 300 s).
2. Copier les secrets (rotation si le canal de copie n’est pas sûr).
3. `docker compose pull` des **mêmes** tags d’images que A.
4. Créer les volumes vides.

## Gel des écritures sur A

1. Annoncer maintenance.
2. Passer API A en **read-only** (flag `COMMAND_READ_ONLY=1`).
3. Attendre la fin des jobs en cours (drain worker).
4. Confirmer : plus aucune écriture applicative.

À partir d’ici, A n’est plus writer. B n’est pas encore writer.

## Sauvegarde

1. `pg_dump -Fc` sur A.
2. Archive `file-data` + checksums SHA-256.
3. Copier Compose, Caddyfile, tags d’images.
4. Upload objet + copie hors ligne.
5. Vérifier checksums du dump et de l’archive.

## Restauration sur B

1. Restaurer secrets.
2. Restaurer Postgres + fichiers.
3. `docker compose up -d`.
4. Healthchecks : application, IA, agents.
5. Vérification d’intégrité : counts, checksums fichiers, dernier `audit` id, dernier job id.
6. Smoke PWA login depuis un téléphone et un PC.

## Bascule DNS / HTTPS

1. Pointer le domaine vers B.
2. Caddy obtient / réutilise le certificat.
3. Vérifier HTTPS et cookies `Secure`.
4. Garder A en read-only 24–48 h (rollback possible).

## Rollback

Si B échoue **avant** d’avoir reçu des écritures : repointer DNS vers A, retirer le read-only sur A.

Si B a déjà accepté des écritures : B est le seul writer. Rollback = nouvelle migration B → A avec le même protocole, pas un double-write.

## Interdit

- Deux `api` prod écrivant dans deux Postgres.
- DNS round-robin vers A et B tous deux writables.
- Copier le volume `pg-data` d’un Postgres **en cours d’écriture** sans dump cohérent.

## Rotation de secrets (si compromise ou copie risquée)

Session secret, mot de passe Postgres, Redis, clés IA, token objet. Invalider les sessions. Documenter l’heure dans l’audit.
