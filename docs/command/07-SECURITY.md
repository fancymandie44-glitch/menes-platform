# 7. Architecture sécurité

## Surface publique

| Port | Service | Auth |
| --- | --- | --- |
| 443 | Caddy → PWA / API | session après login |
| 80 | redirection HTTPS | — |
| 22 | SSH | clé, IP allowlist si possible |

**Jamais** : Postgres 5432, Redis 6379, Ollama 11434, monitor admin, sur Internet.

## Authentification

- Comptes nominatifs, mots de passe Argon2id.
- TOTP recommandé pour le rôle `owner`.
- Sessions serveur (cookie `HttpOnly` `Secure` `SameSite=Lax`).
- Rate-limit login.
- Appareils : liste des sessions révocables (iPhone perdu = révocation).

PWA : même auth que le navigateur. Pas de mot de passe dans le service worker.

## Rôles (RBAC)

| Rôle | Droits |
| --- | --- |
| `owner` | tout, plafonds de coût, secrets, migrations |
| `operator` | ops quotidiennes, pas de rotation secrets ni hausse de plafond |
| `readonly` | lecture tableaux de bord |
| `agent` | identité machine JARVIS, scopes étroits |

Les endpoints `/admin`, `/api/admin/*`, backup, restore, cost-override exigent `owner` ou `operator` selon l’action. Aucun endpoint d’administration anonyme.

## Secrets

- Hors git, hors image.
- Fichiers `0600` sur l’hôte, montés en secrets Compose.
- Rotation documentée.
- Clés IA distinctes par environnement.
- Chiffrement fichiers sensibles (Ledger) séparé du mot de passe Postgres.

## Réseau

- Pare-feu hôte : 22/80/443 seulement.
- Réseaux Docker `internal` / `ai` sans route publique.
- SSH : clés uniquement, fail2ban ou équivalent.
- Mises à jour OS régulières.

## Audit

Journal append-only : login, échec login, changement de rôle, export, restore, hausse de plafond, appel IA payant, accès fichier sensible. Rétention ≥ 1 an. L’owner peut exporter l’audit.

## Sauvegardes = sécurité

Backup chiffré hors site. Test de restore. Un backup non testé n’est pas un backup.

## Notifications d’erreur

Canal owner (email au minimum). Distinguer : app down, IA down, agent down, plafond coût, échec backup.

## HTTPS

Let’s Encrypt via Caddy. HSTS. Pas de mixed content.

## Boutique Netlify actuelle

Hors scope de durcissement COMMAND, mais COMMAND ne doit pas exposer `ADMIN_PASSWORD` boutique dans le frontend. L’adaptateur boutique utilise un secret serveur.
