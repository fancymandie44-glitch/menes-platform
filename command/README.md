# MENÈS COMMAND — mode local

Pas de VPS. Pas de facture mensuelle. Le PC Windows lance Docker. L’iPad ouvre la PWA sur le même Wi-Fi.

Si le PC est éteint, COMMAND s’arrête.

Connexion : identifiant `mucci514` (ou l’email du compte). Le mot de passe est dans `command/secrets/owner_password` et n’est jamais commité. Mot de passe oublié : le code de réinitialisation est écrit dans `command/secrets/password_reset.txt`.

## Démarrer sur Windows

1. Docker Desktop démarré.
2. Double-cliquer `START-COMMAND.bat`.
3. Sur le PC : [http://127.0.0.1:8088/](http://127.0.0.1:8088/)
4. Connexion `mucci514` avec le mot de passe de `command/secrets/owner_password`.

## Démarrer en ligne de commande

```bash
cd command
sh scripts/bootstrap-dev.sh
docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d --build
sh scripts/print-local-urls.sh
```

Postgres et Redis n’ont aucun port publié.

## iPad

1. iPad et PC sur le **même Wi-Fi**.
2. Autoriser le port dans le pare-feu Windows si demandé (`8088` et `8443`).
3. Dans Safari, ouvrir `http://IP-DU-PC:8088/local-ca.pem`, installer le profil, puis l’activer dans **Réglages → Général → Informations → Réglages de confiance des certificats**.
4. Ouvrir l’URL **HTTPS**, par exemple `https://192.168.x.x:8443/`.
5. Partager → **Sur l’écran d’accueil**.

L’URL HTTP `http://192.168.x.x:8088/` ouvre le tableau de bord. L’installation PWA complète sur iPad demande HTTPS et le certificat local de confiance.

`START-COMMAND.bat` utilise Docker Desktop et `openssl` (fourni par Git for Windows).

## Jobs

Le worker et le scheduler tournent en local. Une tâche a une clé unique : si le worker est tué, la reprise ne crée pas un second effet.

## Fichiers, IA, Ledger, boutique

- Fichiers et sauvegardes restent sur le PC. `sh scripts/restore-drill.sh` chronomètre une restauration.
- JARVIS n’appelle aucun fournisseur payant tant que le propriétaire n’en choisit pas un. Le plafond bloque le payant.
- Le journal Ledger dans COMMAND est local. Ledger Maison Windows n’est pas déplacé.
- La boutique est lue seulement. `mymenes.com` reste sur Netlify.

## AI Workforce

Les agents JARVIS, vêtements, bijoux, recherche et stratégie produisent des rapports sourcés. Les ventes, coûts et tendances absents sont marqués manquants. Aucune action sensible n’est exécutée.

## Core foundation

Le Command Center ajoute navigation, agents enregistrés, tâches, approbations et arrêt d’urgence. Une action sensible attend le détail exact et une décision du propriétaire. Aucune intégration de paiement, de publicité ou de message externe n’est branchée.

```bash
node tests/run.js
```

## Santé

- `application` — API + Postgres + Redis + disque
- `ai` — indépendant
- `agents` — indépendants

## Arrêt

```bash
docker compose -f docker-compose.yml -f docker-compose.dev.yml down
```

`down` sans `-v` conserve Postgres, Redis et les fichiers.
