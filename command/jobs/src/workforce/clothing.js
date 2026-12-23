'use strict';

const { finding, report } = require('./output');
const { fetchJson } = require('./fetch');
const { saveProgress, enqueueChild } = require('./store');

function stockOf(product) {
  if (Array.isArray(product.variants) && product.variants.length) {
    return product.variants.reduce((sum, variant) => sum + (Number(variant.stock) || 0), 0);
  }
  return Number(product.stock);
}

async function runClothing(pool, task) {
  if (task.type === 'request_research') {
    const child = await enqueueChild(pool, task, 'research', 'source_research', {
      sources: (task.payload && task.payload.sources) || [],
      question: (task.payload && task.payload.question) || 'Recherche demandée par l’agent vêtements',
      requestedBy: 'clothing',
    });
    return report({
      agentId: 'clothing',
      role: 'Clothing analyst',
      title: 'Demande de recherche vêtements',
      summary: 'Sous-tâche transmise à Research & Intelligence.',
      findings: [finding(`Recherche ${child.id} ${child.status}`, 'verified', 'agents.handoffs', child.id)],
      metrics: { delegated: 1 },
    });
  }

  const source = process.env.SHOP_STORE_URL || 'https://www.mymenes.com/api/store';
  await saveProgress(pool, task.id, 'clothing.fetch', { source });
  const catalog = await fetchJson(source);
  const products = Array.isArray(catalog.data.products) ? catalog.data.products : [];
  const findings = [
    finding(`${products.length} produit(s) lus dans le catalogue public.`, 'verified', catalog.url, String(products.length)),
    finding('Aucun historique de commandes n’est exposé par le catalogue public.', 'missing', catalog.url, 'orders absent'),
    finding('Aucun coût produit n’est présent dans le catalogue public.', 'missing', catalog.url, 'cost absent'),
  ];
  const lowStock = [];
  for (const product of products) {
    const stock = stockOf(product);
    findings.push(finding(
      `${product.name} : prix ${product.price}, stock enregistré ${Number.isFinite(stock) ? stock : 'absent'}, catégorie ${product.category || 'vide'}.`,
      'verified',
      catalog.url,
      product.id
    ));
    if (Number.isFinite(stock) && stock <= 2) lowStock.push(product.name);
  }
  if (lowStock.length) {
    findings.push(finding(
      `Stock bas selon la règle interne stock <= 2 : ${lowStock.join(', ')}.`,
      'assumption',
      'règle COMMAND stock <= 2',
      'Le seuil de réassort n’est pas configuré dans la boutique.'
    ));
  }

  return report({
    agentId: 'clothing',
    role: 'Clothing analyst',
    title: task.type === 'weekly_report' ? 'Rapport hebdomadaire vêtements' : 'Analyse catalogue vêtements',
    summary: 'Analyse limitée au catalogue public de la boutique vêtements. Ventes et marges non calculées faute de données.',
    findings,
    recommendations: [
      { text: 'Fournir l’historique des commandes et les coûts avant toute recommandation de marge ou de prix.', requiresApproval: false },
    ],
    missingInformation: [
      'Historique des ventes et commandes vêtements.',
      'Coûts produits pour calculer les marges.',
    ],
    uncertainty: 'Les opportunités de vente ne peuvent pas être vérifiées sans commandes.',
    metrics: {
      source: catalog.url,
      productCount: products.length,
      lowStockCount: lowStock.length,
      salesAvailable: false,
      costAvailable: false,
      context: 'clothing',
    },
  });
}

module.exports = { runClothing };
