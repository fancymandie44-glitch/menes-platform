'use strict';

async function saveProgress(pool, taskId, step, detail) {
  await pool.query(
    `INSERT INTO agents.task_progress (task_id, step, detail, updated_at)
     VALUES ($1, $2, $3::jsonb, now())
     ON CONFLICT (task_id) DO UPDATE
       SET step = EXCLUDED.step, detail = EXCLUDED.detail, updated_at = now()`,
    [taskId, step, JSON.stringify(detail || {})]
  );
}

async function saveReport(pool, task, body) {
  await pool.query(
    `INSERT INTO agents.reports (agent_id, task_id, title, body)
     VALUES ($1, $2, $3, $4::jsonb)
     ON CONFLICT (task_id) DO UPDATE
       SET title = EXCLUDED.title, body = EXCLUDED.body`,
    [task.agent_id, task.id, body.title, JSON.stringify(body)]
  );
}

async function memoryValue(pool, context, key) {
  const result = await pool.query(
    `SELECT content, demo FROM jarvis.memory
      WHERE business_context = $1 AND memory_key = $2`,
    [context, key]
  );
  return result.rows[0] || null;
}

async function latestReports(pool, agentId) {
  const result = await pool.query(
    `SELECT id, agent_id, task_id, title, body, created_at
       FROM agents.reports
      WHERE agent_id = $1
      ORDER BY created_at DESC
      LIMIT 5`,
    [agentId]
  );
  return result.rows;
}

async function enqueueChild(pool, parent, agentId, type, payload) {
  const idempotencyKey = `${parent.id}:${agentId}:${type}`;
  const inserted = await pool.query(
    `INSERT INTO agents.tasks (agent_id, type, idempotency_key, payload, status, parent_task_id, requested_by_agent)
     VALUES ($1, $2, $3, $4::jsonb, 'queued', $5, $6)
     ON CONFLICT (idempotency_key) DO NOTHING
     RETURNING id, agent_id, type, status, idempotency_key`,
    [agentId, type, idempotencyKey, JSON.stringify(payload || {}), parent.id, parent.agent_id]
  );
  const task = inserted.rows[0] || (await pool.query(
    `SELECT id, agent_id, type, status, idempotency_key FROM agents.tasks WHERE idempotency_key = $1`,
    [idempotencyKey]
  )).rows[0];
  await pool.query(
    `INSERT INTO agents.handoffs (from_task_id, from_agent, to_agent, to_task_id, kind, payload)
     VALUES ($1, $2, $3, $4, 'assign', $5::jsonb)`,
    [parent.id, parent.agent_id, agentId, task.id, JSON.stringify(payload || {})]
  );
  return task;
}

module.exports = { saveProgress, saveReport, memoryValue, latestReports, enqueueChild };
