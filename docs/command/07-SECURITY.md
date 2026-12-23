# 7. Architecture sécurité

## Surface publique

| Port | Service | Auth |
| --- | --- | --- |
| 443 / 8443 local | Caddy → PWA / API | session après login |
| 80 / 8088 local | HTTP ; en local, accès LAN + téléchargement du CA | — |
| 22 | SSH, seulement si hôte always-on | clé, IP allowlist si possible |

En mode local, Caddy écoute sur le LAN (`0.0.0.0:8088` et `0.0.0.0:8443`) pour que l’iPad joigne COMMAND. Ce n’est **pas** une exposition Internet. Le certificat HTTPS local est signé par un CA de maison ; l’iPad doit faire confiance à ce CA.

**Jamais** : Postgres 5432, Redis 6379, Ollama 11434, monitor admin, sur Internet.

## Authentification

- Comptes nominatifs, mots de passe Argon2id.
- Compte propriétaire : `mucci514`, email de récupération associé.
- Mot de passe oublié : code à usage unique écrit sur le PC dans `command/secrets/password_reset.txt` (pas d’envoi email tant qu’aucun SMTP n’est configuré).
- TOTP recommandé pour le rôle `owner`.
- Sessions serveur (cookie `HttpOnly` `Secure` `SameSite=Lax`).
- Rate-limit login et reset.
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

Always-on : Let’s Encrypt via Caddy. HSTS. Pas de mixed content.

Mode local : certificat maison généré par `scripts/make-local-certs.sh` ou `START-COMMAND.bat`. Les clés restent dans `command/certs/`, hors git. L’iPad installe `/local-ca.pem` puis ouvre HTTPS pour la PWA.

## Boutique Netlify actuelle

Hors scope de durcissement COMMAND, mais COMMAND ne doit pas exposer `ADMIN_PASSWORD` boutique dans le frontend. L’adaptateur boutique utilise un secret serveur.
