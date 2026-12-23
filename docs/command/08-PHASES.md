# 8. Phases d’implémentation (contrôlées)

Ne pas tout construire d’un coup. Chaque phase a un critère de sortie. Aucune phase n’augmente une dépense payante sans accord du propriétaire.

| Phase | Livrable | Critère de sortie |
| --- | --- | --- |
| **0 — Design** | Ces documents + Compose design | Revue propriétaire |
| **1 — Hôte local** | Docker, Caddy, Postgres volume, health, PWA iPad | `/health` application=ok en local ; iPad ouvre la PWA sur le Wi-Fi du PC |
| **2 — Auth PWA** | Login, rôles, sessions, audit login | iPhone + Windows voient la même session métier |
| **3 — Jobs** | Redis AOF, worker, scheduler, idempotence | Kill worker → reprise sans doublon |
| **4 — Fichiers + backup** | Volume fichiers, dump quotidien, restore drill | Restore chronométré réussi |
| **5 — Adaptateur IA** | Ollama et/ou API, plafonds, choix JARVIS | App up si IA down ; plafond bloque le payant |
| **6 — Coûts + alertes** | Module monitoring ressources | Alerte à 80 % du plafond |
| **7 — Ledger hors PC** | Migrer Ledger vers Postgres COMMAND | PC éteint, Ledger toujours joignable |
| **8 — Option boutique** | Adaptateur lecture Netlify, migration plus tard | Boutique inchangée tant que non décidé |

Phase 0 est livrée. Phase 1 tourne **en local** depuis `command/`, sans VPS payant. Phase 2 ajoute login `mucci514`, sessions, et réinitialisation du mot de passe. Phase 3 ajoute la file de jobs Redis + Postgres, worker, scheduler, et clés d’idempotence. Phase 4 ajoute fichiers, dump local et test de restauration. Phase 5 ajoute l’adaptateur IA plafonné ; COMMAND reste up si l’IA est absente. Phase 6 ajoute les alertes à 80 % du plafond. Phase 7 ajoute un journal Ledger dans Postgres COMMAND, sans déplacer Ledger Maison Windows. Phase 8 lit la boutique Netlify sans la modifier. L’iPad utilisera la même PWA authentifiée sur le Wi-Fi du PC. Voir [09-PHASE1-PROD.md](09-PHASE1-PROD.md). Le critère « PC éteint n’affecte rien » attendra un hôte always-on, seulement si le propriétaire décide plus tard d’en payer un. En mode local, Ledger et COMMAND s’arrêtent avec le PC.
