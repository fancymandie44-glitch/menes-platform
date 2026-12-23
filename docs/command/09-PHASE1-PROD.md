# Phase 1 production — hôte always-on

Le propriétaire a validé le budget config A. Cette VM de développement **n’est pas** l’hôte de production.

## Cible

| Élément | Valeur |
| --- | --- |
| Fournisseur | DigitalOcean |
| Région | Toronto (`tor1`) |
| Taille | Basic 4 Go / 2 vCPU (`s-2vcpu-4gb`) — **24 USD/mois** hors taxes |
| Image | Ubuntu 24.04 |
| Domaine | `command.mymenes.com` |
| DNS actuel | `mymenes.com` est servi par WHC (`parking1.whc.ca`). La zone Netlify existe mais **n’est pas** autoritative. |

Boutique `www.mymenes.com` : ne pas modifier les enregistrements apex / `www`.

## Ce qui bloque encore le déploiement

1. Jeton API DigitalOcean (`DIGITALOCEAN_ACCESS_TOKEN`) dans l’environnement agent — jamais collé dans le chat.
2. Accès DNS WHC pour créer `command.mymenes.com A <ipv4-du-droplet>`.

Sans ces deux accès, aucun droplet n’est créé.

## Commandes (quand les accès existent)

```bash
# 1. Droplet (refuse d’en créer un second nommé menes-command)
sh command/scripts/create-droplet.sh

# 2. DNS WHC : A command → IPv4 publique du droplet. TTL 300.

# 3. Déployer
sh command/scripts/deploy-prod.sh command@<ipv4>

# 4. Critère de sortie
curl -fsS https://command.mymenes.com/health
```

`/health` doit renvoyer `application.status = ok`. Postgres et Redis restent sans port public. Caddy publie 80/443.

## Interdit

- Deux hôtes production writables.
- Ouvrir 5432 / 6379 / 11434 sur Internet.
- Utiliser cette VM cloud ou le PC Windows comme production.
