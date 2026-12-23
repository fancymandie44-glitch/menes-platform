# 2. Exigences d’hébergement

## Hôtes supportés

| Type | Usage | Notes |
| --- | --- | --- |
| VPS (recommandé pour démarrer) | Production COMMAND | 2–4 vCPU, 4–8 Go RAM, 80 Go SSD minimum |
| Serveur dédié | Charge IA locale / plus de disque | Même Compose, plus de CPU/RAM |
| Windows / Linux **dev** | Développement seulement | Docker Desktop ou Docker Engine ; jamais la prod |
| Matériel propriétaire futur | Même images Docker | Migration documentée dans [06-MIGRATION.md](06-MIGRATION.md) |

L’hôte doit : Docker Engine + Compose v2, horloge NTP, disque avec snapshots ou volume nommé, pare-feu, IPv4 ou IPv6 public, nom de domaine.

## Minimum production (sans GPU)

- 4 Go RAM si pas d’Ollama ; **8 Go** si Ollama 7B/8B CPU.
- 80 Go disque (OS + images + Postgres + fichiers + modèles légers).
- 1 IPv4 publique.
- Ports ouverts : **22 (SSH restreint)**, **80**, **443**. Rien d’autre.
- Sauvegarde hors site obligatoire avant mise en prod.

## Région

Pour un propriétaire au Québec / Canada : préférer un datacenter **Canada Est / Toronto / New York / Ashburn** pour la latence. Hetzner EU est moins cher mais plus loin. DigitalOcean a des régions US/Canada selon l’offre du moment — vérifier avant commande.

## Ce que l’hôte ne doit pas être

- Le PC Windows du propriétaire (`127.0.0.1`, Docker Desktop local).
- Un tunnel éphémère (`trycloudflare`, ngrok) comme URL de production.
- Un disque Docker **sans** volume nommé (les données disparaîtraient au recreate).

## Environnements

| Env | Hôte | Données |
| --- | --- | --- |
| `dev` | PC ou VM | Postgres jetable, secrets factices |
| `staging` | Petit VPS ou même VPS, Compose project séparé | Copie anonymisée |
| `prod` | VPS / dédié always-on | Volume réel, backups, HTTPS |

Un seul Postgres **writable** de production à la fois.

## Accès admin

SSH par clé, utilisateur non-root, `ufw`/`nftables`. Pas de mot de passe root. Panel hébergeur (Hetzner/DO) en 2FA. Redémarrage Docker au boot (`systemd`).

## Domaine

`command.mymenes.com` (ou domaine dédié) pointe A/AAAA vers l’hôte. Caddy obtient Let’s Encrypt. La boutique publique peut rester sur Netlify.

## Développement local

Runtime local : `command/docker-compose.yml` + `command/docker-compose.dev.yml`. Voir [`../../command/README.md`](../../command/README.md). Le fichier `docs/command/design/docker-compose.yml` reste le contrat de conception.
