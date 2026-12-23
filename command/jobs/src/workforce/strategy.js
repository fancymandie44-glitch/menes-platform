'use strict';

const { finding, report } = require('./output');
const { latestReports, memoryValue, saveProgress } = require('./store');

function unsupported(reportRow) {
  const findings = (reportRow.body && reportRow.body.findings) || [];
  return findings.filter((item) => item.classification === 'verified' && !item.source);
}

async function runStrategy(pool, task) {
  await saveProgress(pool, task.id, 'strategy.collect', { type: task.type });
  const objectives = await memoryValue(pool, 'shared', 'objectives');
  const clothing = await latestReports(pool, 'clothing');
  const jewelry = await latestReports(pool, 'jewelry');
  const research = await latestReports(pool, 'research');
  const missing = [];
  if (!objectives) missing.push('Objectifs non enregistrés.');
  if (!clothing.length) missing.push('Rapport vêtements absent.');
  if (!jewelry.length) missing.push('Rapport bijoux absent.');

  const findings = [
    finding(
      objectives ? `Objectifs : ${objectives.content}` : 'Comparaison aux objectifs impossible.',
      objectives ? 'verified' : 'missing',
      'jarvis.memory',
      objectives ? objectives.content : null
    ),
  ];

  for (const row of [...clothing.slice(0, 1), ...jewelry.slice(0, 1), ...research.slice(0, 1)]) {
    findings.push(finding(
      `Rapport ${row.agent_id} disponible : ${row.title}`,
      'verified',
      'agents.reports',
      row.id
    ));
    for (const item of (row.body.findings || []).filter((entry) => entry.classification === 'missing').slice(0, 4)) {
      findings.push(finding(`Manque signalé par ${row.agent_id} : ${item.claim}`, 'missing', row.agent_id, item.source));
    }
    for (const item of unsupported(row)) {
      findings.push(finding(
        `Conclusion non sourcée dans le rapport ${row.agent_id} : ${item.claim}`,
        'assumption',
        'strategy-review',
        row.id
      ));
    }
  }

  if (clothing[0] && clothing[0].body.metrics && clothing[0].body.metrics.context !== 'clothing') {
    findings.push(finding('Le rapport vêtements ne déclare pas le contexte clothing.', 'assumption', 'agents.reports', clothing[0].id));
  }
  if (jewelry[0] && jewelry[0].body.metrics && jewelry[0].body.metrics.clothingCatalogRead) {
    findings.push(finding('Le rapport bijoux indique une lecture du catalogue vêtements.', 'assumption', 'agents.reports', jewelry[0].id));
  }

  return report({
    agentId: 'strategy',
    role: 'Strategy analyst',
    title: task.type === 'monthly_report' ? 'Rapport mensuel exécutif' : 'Rapport stratégique',
    summary: missing.length
      ? 'Revue limitée aux rapports disponibles. Aucune performance n’est inventée.'
      : 'Revue des deux unités à partir des rapports enregistrés et des objectifs stockés.',
    findings,
    recommendations: [
      { text: missing[0] || 'Traiter d’abord les manques de données signalés par les agents métier.', requiresApproval: false },
    ],
    missingInformation: missing,
    uncertainty: 'Les priorités stratégiques restent provisoires tant que ventes et coûts manquent.',
    metrics: {
      clothingReports: clothing.length,
      jewelryReports: jewelry.length,
      researchReports: research.length,
      objectivesPresent: !!objectives,
    },
  });
}

module.exports = { runStrategy };
