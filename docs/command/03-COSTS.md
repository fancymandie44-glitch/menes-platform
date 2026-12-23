# 3. Coûts mensuels estimés

Prix **USD hors taxes**, relevés le **22 décembre 2026** sur les pages / agrégateurs publics. Ils bougent ; revérifier avant tout achat. Le propriétaire a choisi le mode local : **aucune** ressource payante n’est commandée.

Sources principales : DigitalOcean Droplets (pages 2026), Hetzner Cloud / dédié (relevés déc. 2026), Backblaze B2 ($6.95 / To / mois), Hetzner GEX45 (€214 / mois).

## Configurations

### Local — choix actuel

| Poste | Choix | USD / mois |
| --- | --- | --- |
| Hôte | PC Windows déjà possédé | 0 extra |
| HTTPS | Certificat local maison | 0 |
| **Total** | | **0** |

COMMAND s’arrête si le PC s’éteint. Les configs ci-dessous restent des options always-on, non commandées.

### A — Démarrage COMMAND always-on (optionnel)

| Poste | Choix | USD / mois |
| --- | --- | --- |
| VPS | DigitalOcean Basic 4 Go / 2 vCPU (Toronto ou NYC si dispo) | 24 |
| IPv4 | Inclus chez DO en général ; Hetzner +0,60 | 0–1 |
| Sauvegarde objet | B2 ~20–50 Go | &lt; 1 |
| Monitoring | Uptime Kuma **dans** Compose | 0 |
| Domaine | déjà `mymenes.com` | 0 extra |
| IA | API distante **plafonnée** (voir plus bas) | 0–25 |
| **Total hors IA** | | **~25–30** |
| **Total avec plafond IA 25 $** | | **~50–55** |

Alternative moins chère, plus loin : Hetzner EU CX23 4 Go ~6,50–7 + IPv4 (souvent en rupture) ou CPX22 4 Go ~18–23.

### B — COMMAND + Ollama CPU (modèles 3B–8B)

| Poste | Choix | USD / mois |
| --- | --- | --- |
| VPS | 8 Go / 4 vCPU (DO 48 $ ; Hetzner US CPX31 ~73 $) | 48–73 |
| Disque extra modèles | 40–80 Go si besoin | 4–8 |
| B2 | 50–100 Go | ~1 |
| IA API de secours | plafond | 0–25 |
| **Total** | | **~55–110** |

Ollama CPU est lent. Utile pour la **confidentialité** (relevés Ledger), pas pour le débit.

### C — GPU dédié (Ollama confortable)

| Poste | Choix | USD / mois |
| --- | --- | --- |
| Serveur GPU | Hetzner GEX45 RTX PRO 4000 24 Go | ~249 (214 €) + setup unique ~249 $ |
| VPS COMMAND séparé (optionnel) | 4 Go | 24 |
| **Total** | | **~250–280** + setup |

À n’activer **qu’avec accord du propriétaire**. Pour un usage léger, l’API budget est souvent moins chère qu’un GPU idle.

### D — Boutique actuelle (inchangée)

Netlify Functions + Blobs : coût plateforme actuel (souvent bas / palier existant). **Non modifié** par COMMAND en phase 0.

## IA — ordre de grandeur

- API budget (type gpt-4o-mini / nano) : fractions de dollar par million de tokens de sortie ; un usage propriétaire modéré tient souvent sous **10–25 $/mois** si plafonné.
- Ollama sur VPS CPU : coût = le VPS, pas le token ; qualité et latence limitées.
- GPU dédié : ~250 $/mois **même idle**.

JARVIS choisit le modèle selon tâche, coût, confidentialité, perf — et **refuse** un appel payant si le plafond mensuel est atteint, sauf override propriétaire.

## Plafonds par défaut proposés (à confirmer)

| Poste | Plafond mensuel |
| --- | --- |
| Hébergement | 80 $ (config B max sans GPU) |
| IA API | 25 $ |
| Stockage objet | 5 $ |
| Réseau / egress | 10 $ |
| **Hard stop** | toute hausse au-dessus = alerte + blocage |

## Ce qui n’est pas inclus

TVA / TPS-TVQ, nom de domaine nouveau, SMS d’alerte, temps humain, frais de setup GPU.
