'use strict';

const { runJarvis } = require('./jarvis');
const { runClothing } = require('./clothing');
const { runJewelry } = require('./jewelry');
const { runResearch } = require('./research');
const { runStrategy } = require('./strategy');
const { saveReport, saveProgress } = require('./store');

const RUNNERS = {
  jarvis: runJarvis,
  clothing: runClothing,
  jewelry: runJewelry,
  research: runResearch,
  strategy: runStrategy,
};

async function runWorkforceTask(pool, task) {
  const runner = RUNNERS[task.agent_id];
  if (!runner) return null;
  const body = await runner(pool, task);
  await saveReport(pool, task, body);
  await saveProgress(pool, task.id, 'done', { title: body.title, status: body.status });
  await pool.query(
    `INSERT INTO ops.notifications (kind, message, detail)
     VALUES ('report', $1, $2::jsonb)`,
    [`Rapport terminé : ${body.title}`, JSON.stringify({ agentId: task.agent_id, taskId: task.id })]
  );
  return body;
}

module.exports = { runWorkforceTask };
