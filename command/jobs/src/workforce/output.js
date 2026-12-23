'use strict';

function finding(claim, classification, source, evidence) {
  return {
    claim,
    classification,
    source: source || null,
    evidence: evidence || null,
  };
}

function report({ agentId, role, title, summary, findings, recommendations, missingInformation, uncertainty, metrics }) {
  return {
    agentId,
    role,
    title,
    status: missingInformation && missingInformation.length ? 'needs_information' : 'completed',
    summary,
    findings: findings || [],
    recommendations: recommendations || [],
    missingInformation: missingInformation || [],
    uncertainty: uncertainty || null,
    metrics: metrics || {},
    externalAction: false,
    generatedAt: new Date().toISOString(),
  };
}

module.exports = { finding, report };
