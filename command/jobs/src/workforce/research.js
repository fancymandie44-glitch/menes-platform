'use strict';

const { finding, report } = require('./output');
const { fetchText } = require('./fetch');
const { saveProgress, memoryValue } = require('./store');

function pageTitle(html) {
  const match = String(html || '').match(/<title>([^<]+)<\/title>/i);
  return match ? match[1].replace(/\s+/g, ' ').trim() : '';
}

async function runResearch(pool, task) {
  const payload = task.payload || {};
  let sources = Array.isArray(payload.sources) ? payload.sources.map(String).filter(Boolean) : [];
  if (!sources.length) {
    const stored = await memoryValue(pool, 'shared', 'research_sources');
    if (stored && stored.content) {
      sources = stored.content.split(/\s+/).filter((item) => /^https?:\/\//.test(item));
    }
  }
  if (!sources.length) {
    return report({
      agentId: 'research',
      role: 'Research analyst',
      title: 'Recherche en attente de sources',
      summary: 'Aucune source n’a été fournie. Aucune tendance ni concurrent n’est inventé.',
      findings: [finding('Sources de recherche absentes.', 'missing', null, null)],
      recommendations: [{ text: 'Fournir les URL à consulter ou enregistrer shared/research_sources.', requiresApproval: false }],
      missingInformation: ['Liste de sources ou de concurrents à consulter.'],
      uncertainty: 'Sans source récupérée, aucun fait de marché n’est établi.',
      metrics: { sourcesFetched: 0, verifiedFindings: 0 },
    });
  }

  const findings = [];
  const missing = [];
  let fetched = 0;
  for (const source of sources.slice(0, 5)) {
    await saveProgress(pool, task.id, 'research.fetch', { source, fetched });
    try {
      const page = await fetchText(source);
      fetched += 1;
      const title = pageTitle(page.text);
      findings.push(finding(
        title ? `Page récupérée, titre : ${title}` : 'Page récupérée sans titre.',
        'verified',
        page.url,
        `HTTP ${page.status}`
      ));
    } catch (err) {
      if (err.recoverable) throw err;
      missing.push(`Source non lue : ${source} (${err.message})`);
      findings.push(finding(`Source non lue : ${source}`, 'missing', source, err.message));
    }
  }

  findings.push(finding(
    'Les titres de pages ne prouvent pas une tendance de marché.',
    'assumption',
    'research-method',
    'Une tendance exige plusieurs sources datées, non fournies ici.'
  ));

  return report({
    agentId: 'research',
    role: 'Research analyst',
    title: 'Recherche sourcée',
    summary: `${fetched} source(s) récupérée(s). Les faits vérifiés sont séparés des hypothèses.`,
    findings,
    recommendations: [{ text: 'Ajouter des sources datées avant de conclure sur une tendance.', requiresApproval: false }],
    missingInformation: missing,
    uncertainty: 'La recherche se limite aux pages effectivement lues.',
    metrics: { sourcesFetched: fetched, verifiedFindings: findings.filter((item) => item.classification === 'verified').length },
  });
}

module.exports = { runResearch };
