# 2. Exigences d’hébergement

## Choix actuel

Le propriétaire refuse un VPS payant. **L’hôte actuel est le PC Windows local**, avec la PWA joignable depuis l’iPad sur le même Wi-Fi. Un VPS reste une option future, pas une étape obligatoire.

## Hôtes supportés

| Type | Usage | Notes |
| --- | --- | --- |
| PC Windows local | Hôte actuel de COMMAND | Docker Desktop ; iPad sur le même Wi-Fi ; PC éteint = COMMAND arrêté |
| VPS | Always-on optionnel plus tard | 2–4 vCPU, 4–8 Go RAM, 80 Go SSD minimum |
| Serveur dédié | Charge IA locale / plus de disque | Même Compose, plus de CPU/RAM |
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

## Ce que l’hôte always-on ne doit pas être

- Un tunnel éphémère (`trycloudflare`, ngrok) comme URL durable.
- Un disque Docker **sans** volume nommé (les données disparaîtraient au recreate).

Le PC local est l’hôte actuel choisi. Il n’est pas always-on : s’il s’éteint, COMMAND s’arrête.

## Environnements

| Env | Hôte | Données |
| --- | --- | --- |
| `dev` | PC ou VM | Postgres jetable, secrets factices |
| `local` | PC Windows du propriétaire | Volume réel local, HTTPS local, PWA iPad sur le Wi-Fi |
| `staging` | Petit VPS ou même VPS, Compose project séparé | Copie anonymisée |
| `prod` | VPS / dédié always-on, si le propriétaire le choisit plus tard | Volume réel, backups, HTTPS |

Un seul Postgres **writable** de production à la fois.

## Accès admin

SSH par clé, utilisateur non-root, `ufw`/`nftables`. Pas de mot de passe root. Panel hébergeur (Hetzner/DO) en 2FA. Redémarrage Docker au boot (`systemd`).

## Domaine

`command.mymenes.com` (ou domaine dédié) pointe A/AAAA vers l’hôte. Caddy obtient Let’s Encrypt. La boutique publique peut rester sur Netlify.

## Développement local

Runtime local : `command/docker-compose.yml` + `command/docker-compose.dev.yml`. Voir [`../../command/README.md`](../../command/README.md). Le fichier `docs/command/design/docker-compose.yml` reste le contrat de conception.
