'use strict';

const { finding, report } = require('./output');
const { memoryValue, latestReports, enqueueChild, saveProgress } = require('./store');

const ASSIGNABLE = {
  clothing: ['catalog_analysis', 'weekly_report', 'request_research'],
  jewelry: ['catalog_analysis', 'weekly_report', 'request_research'],
  research: ['source_research'],
  strategy: ['weekly_report', 'monthly_report', 'review_reports'],
};

async function runJarvis(pool, task) {
  await saveProgress(pool, task.id, 'jarvis.start', { type: task.type });
  const objectives = await memoryValue(pool, 'shared', 'objectives');
  const pending = await pool.query(`SELECT count(*)::int AS n FROM ops.approvals WHERE status = 'pending'`);
  const open = await pool.query(
    `SELECT agent_id, type, status, count(*)::int AS n
       FROM agents.tasks
      WHERE status IN ('queued', 'running', 'awaiting_approval', 'failed', 'stopped')
      GROUP BY agent_id, type, status
      ORDER BY agent_id`
  );
  const failed = await pool.query(
    `SELECT id, agent_id, type, last_error
       FROM agents.tasks
      WHERE status = 'failed'
      ORDER BY updated_at DESC
      LIMIT 8`
  );

  if (task.type === 'assign_task') {
    const target = String((task.payload && task.payload.targetAgent) || '');
    const taskType = String((task.payload && task.payload.taskType) || '');
    const allowed = ASSIGNABLE[target] || [];
    if (!allowed.includes(taskType)) {
      const error = new Error('JARVIS ne peut assigner que les tâches autorisées.');
      error.recoverable = false;
      throw error;
    }
    const child = await enqueueChild(pool, task, target, taskType, task.payload.childPayload || {});
    await saveProgress(pool, task.id, 'jarvis.assigned', { childId: child.id });
    return report({
      agentId: 'jarvis',
      role: 'Chief of staff',
      title: 'Assignation JARVIS',
      summary: `Tâche ${taskType} assignée à ${target}.`,
      findings: [finding(`Tâche enfant ${child.id} pour ${target}`, 'verified', 'agents.tasks', child.status)],
      missingInformation: [],
      metrics: { assigned: 1 },
    });
  }

  if (task.type === 'monitor') {
    const children = await pool.query(
      `SELECT id, agent_id, type, status, last_error
         FROM agents.tasks
        WHERE parent_task_id = $1
        ORDER BY created_at`,
      [task.payload && task.payload.parentTaskId ? task.payload.parentTaskId : task.id]
    );
    return report({
      agentId: 'jarvis',
      role: 'Chief of staff',
      title: 'Suivi des tâches',
      summary: `${children.rowCount} tâche(s) suivie(s).`,
      findings: children.rows.map((row) => finding(
        `${row.agent_id} ${row.type} est ${row.status}`,
        'verified',
        'agents.tasks',
        row.last_error || row.id
      )),
      missingInformation: [],
      metrics: { monitored: children.rowCount },
    });
  }

  if (task.type === 'coordinate_reports') {
    const assigned = [];
    for (const [agentId, taskType] of [['clothing', 'weekly_report'], ['jewelry', 'weekly_report'], ['strategy', 'weekly_report']]) {
      assigned.push(await enqueueChild(pool, task, agentId, taskType, { coordinatedBy: task.id }));
    }
    return report({
      agentId: 'jarvis',
      role: 'Chief of staff',
      title: 'Coordination des rapports',
      summary: 'Rapports hebdomadaires demandés aux agents vêtements, bijoux et stratégie.',
      findings: assigned.map((child) => finding(
        `${child.agent_id} ${child.type} ${child.status}`,
        'verified',
        'agents.handoffs',
        child.id
      )),
      missingInformation: [],
      metrics: { assigned: assigned.length },
    });
  }

  const clothing = await latestReports(pool, 'clothing');
  const jewelry = await latestReports(pool, 'jewelry');
  const missing = [];
  if (!objectives) missing.push('Objectifs de l’entreprise non enregistrés dans la mémoire shared/objectives.');
  if (!clothing.length) missing.push('Aucun rapport vêtements enregistré.');
  if (!jewelry.length) missing.push('Aucun rapport bijoux enregistré.');

  const findings = [
    finding(
      objectives ? `Objectifs enregistrés : ${objectives.content}` : 'Aucun objectif enregistré.',
      objectives ? (objectives.demo ? 'assumption' : 'verified') : 'missing',
      'jarvis.memory',
      objectives ? objectives.content : null
    ),
    finding(`${pending.rows[0].n} approbation(s) en attente.`, 'verified', 'ops.approvals', String(pending.rows[0].n)),
    finding(`${failed.rowCount} tâche(s) en échec récente(s).`, 'verified', 'agents.tasks', String(failed.rowCount)),
  ];

  for (const row of open.rows) {
    findings.push(finding(`${row.agent_id} ${row.type} : ${row.n} ${row.status}`, 'verified', 'agents.tasks', row.status));
  }

  const conflicts = [];
  if (clothing[0] && jewelry[0]) {
    const clothingSources = JSON.stringify(clothing[0].body.metrics || {});
    const jewelrySources = JSON.stringify(jewelry[0].body.metrics || {});
    if (clothingSources.includes('jewelry') || jewelrySources.includes('clothing-catalog')) {
      conflicts.push('Un rapport semble mélanger les contextes vêtements et bijoux.');
    }
  }

  const title = task.type === 'executive_summary' ? 'Résumé exécutif' : 'Priorités du jour';
  return report({
    agentId: 'jarvis',
    role: 'Chief of staff',
    title,
    summary: missing.length
      ? 'Priorités établies à partir des tâches et des manques constatés. Aucun chiffre métier n’a été inventé.'
      : 'Priorités établies à partir des objectifs enregistrés et des rapports disponibles.',
    findings: findings.concat(conflicts.map((text) => finding(text, 'assumption', 'agents.reports', null))),
    recommendations: [
      { text: missing[0] || 'Traiter les approbations en attente avant toute action sensible.', requiresApproval: false },
    ],
    missingInformation: missing,
    uncertainty: missing.length ? 'Les priorités restent incomplètes tant que les informations manquantes ne sont pas fournies.' : null,
    metrics: {
      pendingApprovals: pending.rows[0].n,
      failedTasks: failed.rowCount,
      openGroups: open.rowCount,
      clothingReports: clothing.length,
      jewelryReports: jewelry.length,
    },
  });
}

module.exports = { runJarvis };
