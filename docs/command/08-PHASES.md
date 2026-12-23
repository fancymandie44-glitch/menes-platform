# 8. Phases d’implémentation (contrôlées)

Ne pas tout construire d’un coup. Chaque phase a un critère de sortie. Aucune phase n’augmente une dépense payante sans accord du propriétaire.

| Phase | Livrable | Critère de sortie |
| --- | --- | --- |
| **0 — Design** | Ces documents + Compose design | Revue propriétaire |
| **1 — Hôte vide** | VPS, Docker, Caddy HTTPS, Postgres volume, health | `https://command…/health` application=ok ; PC éteint n’affecte rien |
| **2 — Auth PWA** | Login, rôles, sessions, audit login | iPhone + Windows voient la même session métier |
| **3 — Jobs** | Redis AOF, worker, scheduler, idempotence | Kill worker → reprise sans doublon |
| **4 — Fichiers + backup** | Volume fichiers, dump quotidien, restore drill | Restore chronométré réussi |
| **5 — Adaptateur IA** | Ollama et/ou API, plafonds, choix JARVIS | App up si IA down ; plafond bloque le payant |
| **6 — Coûts + alertes** | Module monitoring ressources | Alerte à 80 % du plafond |
| **7 — Ledger hors PC** | Migrer Ledger vers Postgres COMMAND | PC éteint, Ledger toujours joignable |
| **8 — Option boutique** | Adaptateur lecture Netlify, migration plus tard | Boutique inchangée tant que non décidé |

Phase 0 est livrée. Phase 1 tourne **en local** depuis `command/`. Le propriétaire a validé le budget config A (~24 USD/mois pour le VPS Toronto). Le droplet n’est pas encore créé : il manque le jeton DigitalOcean et l’accès DNS WHC. Voir [09-PHASE1-PROD.md](09-PHASE1-PROD.md). Le critère « PC éteint n’affecte rien » exige encore cet hôte always-on.
