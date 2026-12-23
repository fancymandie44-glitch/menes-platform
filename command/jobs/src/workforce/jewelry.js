'use strict';

const { finding, report } = require('./output');
const { fetchText } = require('./fetch');
const { saveProgress, enqueueChild } = require('./store');

function visibleText(html) {
  return String(html || '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

async function readJewelrySite() {
  const primary = process.env.JEWELRY_PUBLIC_URL || 'https://www.mymenesjewelry.com/';
  const fallback = process.env.JEWELRY_SITE_URL || 'https://menesjewelrygrillzprice.netlify.app/';
  try {
    return await fetchText(primary);
  } catch (err) {
    const page = await fetchText(fallback);
    page.fallbackFrom = primary;
    page.fallbackReason = err.message;
    return page;
  }
}

async function runJewelry(pool, task) {
  if (task.type === 'request_research') {
    const child = await enqueueChild(pool, task, 'research', 'source_research', {
      sources: (task.payload && task.payload.sources) || [],
      question: (task.payload && task.payload.question) || 'Recherche demandée par l’agent bijoux',
      requestedBy: 'jewelry',
    });
    return report({
      agentId: 'jewelry',
      role: 'Jewelry analyst',
      title: 'Demande de recherche bijoux',
      summary: 'Sous-tâche transmise à Research & Intelligence.',
      findings: [finding(`Recherche ${child.id} ${child.status}`, 'verified', 'agents.handoffs', child.id)],
      metrics: { delegated: 1 },
    });
  }

  await saveProgress(pool, task.id, 'jewelry.fetch', {});
  const page = await readJewelrySite();
  const text = visibleText(page.text);
  const titleMatch = page.text.match(/<title>([^<]+)<\/title>/i);
  const title = titleMatch ? titleMatch[1].trim() : '';
  const custom = /sur mesure|custom/i.test(text);
  const findings = [
    finding(title ? `Titre de page lu : ${title}` : 'Titre de page absent.', title ? 'verified' : 'missing', page.url, title || null),
    finding(
      custom ? 'La page publique mentionne une offre sur mesure.' : 'La page lue ne confirme pas de flux de commandes sur mesure.',
      custom ? 'verified' : 'missing',
      page.url,
      custom ? 'sur mesure' : null
    ),
    finding('Aucune commande bijoux n’est connectée à COMMAND.', 'missing', 'jewelry orders', null),
    finding('Aucun coût fournisseur n’est connecté. Les marges ne sont pas calculées.', 'missing', 'jewelry costs', null),
  ];
  if (page.fallbackFrom) {
    findings.push(finding(
      `Le domaine public ${page.fallbackFrom} n’a pas répondu (${page.fallbackReason}). Lecture faite sur ${page.url}.`,
      'verified',
      page.url,
      page.fallbackReason
    ));
  }

  return report({
    agentId: 'jewelry',
    role: 'Jewelry analyst',
    title: task.type === 'weekly_report' ? 'Rapport hebdomadaire bijoux' : 'Analyse site bijoux',
    summary: 'Analyse limitée à la page publique bijoux. Commandes, marges et fournisseurs restent non vérifiés.',
    findings,
    recommendations: [
      { text: 'Connecter le suivi des commandes sur mesure et les coûts avant d’évaluer la performance.', requiresApproval: false },
    ],
    missingInformation: [
      'Commandes et historique bijoux.',
      'Coûts et fournisseurs.',
      'File réelle des commandes sur mesure.',
    ],
    uncertainty: 'Les tendances marché ne sont pas déduites de cette seule page.',
    metrics: {
      source: page.url,
      pageTitle: title,
      customOfferMentioned: custom,
      ordersAvailable: false,
      costAvailable: false,
      context: 'jewelry',
      clothingCatalogRead: false,
    },
  });
}

module.exports = { runJewelry };
