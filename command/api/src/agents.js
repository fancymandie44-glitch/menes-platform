'use strict';

const { isSensitive, getControl } = require('./control');

async function listAgents(pool) {
  const agents = await pool.query(
    `SELECT id, name, business_context, capabilities, status, created_at
       FROM agents.registry
      ORDER BY name`
  );
  const tasks = await pool.query(
    `SELECT id, agent_id, type, idempotency_key, status, attempts, max_attempts, approval_id, result, last_error, created_at, finished_at
       FROM agents.tasks
      ORDER BY created_at DESC
      LIMIT 40`
  );
  return { agents: agents.rows, tasks: tasks.rows };
}

async function logAction(pool, agentId, taskId, action, result, detail) {
  await pool.query(
    `INSERT INTO agents.action_log (agent_id, task_id, action, result, detail)
     VALUES ($1, $2, $3, $4, $5::jsonb)`,
    [agentId || null, taskId || null, action, result, JSON.stringify(detail || {})]
  );
}

async function createTask(pool, session, body) {
  const agentId = String(body.agentId || '').trim();
  const type = String(body.type || '').trim();
  const idempotencyKey = String(body.idempotencyKey || '').trim();
  const payload = body.payload && typeof body.payload === 'object' ? body.payload : {};
  if (!agentId || !type || !idempotencyKey) {
    const error = new Error('agentId, type et idempotencyKey sont requis.');
    error.status = 400;
    error.code = 'invalid_task';
    throw error;
  }
  const agent = await pool.query('SELECT id FROM agents.registry WHERE id = $1', [agentId]);
  if (!agent.rowCount) {
    const error = new Error('Agent inconnu.');
    error.status = 404;
    error.code = 'agent_not_found';
    throw error;
  }

  const existing = await pool.query(
    `SELECT id, agent_id, type, idempotency_key, status, attempts, approval_id, result, last_error, created_at
       FROM agents.tasks WHERE idempotency_key = $1`,
    [idempotencyKey]
  );
  if (existing.rowCount) return { created: false, task: existing.rows[0] };

  const control = await getControl(pool);
  const sensitive = isSensitive(type, payload);
  const status = sensitive ? 'awaiting_approval' : (control.emergency_stop ? 'stopped' : 'queued');
  const inserted = await pool.query(
    `INSERT INTO agents.tasks (agent_id, type, idempotency_key, payload, status)
     VALUES ($1, $2, $3, $4::jsonb, $5)
     RETURNING id, agent_id, type, idempotency_key, status, attempts, approval_id, created_at`,
    [agentId, type, idempotencyKey, JSON.stringify(payload), status]
  );
  const task = inserted.rows[0];
  let approval = null;
  if (sensitive) {
    const created = await pool.query(
      `INSERT INTO ops.approvals (action_type, summary, details, status, task_id, requested_by)
       VALUES ($1, $2, $3::jsonb, 'pending', $4, $5)
       RETURNING id, action_type, summary, details, status, task_id, created_at`,
      [
        type,
        String(body.summary || `Action sensible ${type}`).slice(0, 240),
        JSON.stringify({ agentId, type, payload, idempotencyKey }),
        task.id,
        session.id,
      ]
    );
    approval = created.rows[0];
    await pool.query('UPDATE agents.tasks SET approval_id = $2 WHERE id = $1', [task.id, approval.id]);
    task.approval_id = approval.id;
    await pool.query(
      `INSERT INTO ops.notifications (kind, message, detail)
       VALUES ('approval', $1, $2::jsonb)`,
      [`Approbation requise : ${approval.summary}`, JSON.stringify({ approvalId: approval.id, taskId: task.id })]
    );
  }
  await logAction(pool, agentId, task.id, 'task.create', status, { sensitive, idempotencyKey });
  return { created: true, task, approval };
}

async function retryTask(pool, taskId) {
  const control = await getControl(pool);
  if (control.emergency_stop) {
    const error = new Error('Arrêt d’urgence actif. Reprise refusée.');
    error.status = 409;
    error.code = 'emergency_stop';
    throw error;
  }
  const current = await pool.query('SELECT * FROM agents.tasks WHERE id = $1', [taskId]);
  const task = current.rows[0];
  if (!task) {
    const error = new Error('Tâche introuvable.');
    error.status = 404;
    error.code = 'task_not_found';
    throw error;
  }
  if (task.status !== 'failed' && task.status !== 'stopped') {
    const error = new Error('Seule une tâche échouée ou arrêtée peut être relancée.');
    error.status = 409;
    error.code = 'retry_refused';
    throw error;
  }
  if (task.attempts >= task.max_attempts) {
    const error = new Error('Nombre maximal de tentatives atteint.');
    error.status = 409;
    error.code = 'retry_exhausted';
    throw error;
  }
  const updated = await pool.query(
    `UPDATE agents.tasks
        SET status = 'queued', last_error = NULL, locked_by = NULL, locked_at = NULL, updated_at = now(), finished_at = NULL
      WHERE id = $1
      RETURNING id, agent_id, type, status, attempts, idempotency_key`,
    [taskId]
  );
  await logAction(pool, task.agent_id, task.id, 'task.retry', 'queued', { attempts: task.attempts });
  return updated.rows[0];
}

module.exports = { listAgents, createTask, retryTask, logAction };
