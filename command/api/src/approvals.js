'use strict';

const { getControl } = require('./control');
const { logAction } = require('./agents');

async function listApprovals(pool) {
  const result = await pool.query(
    `SELECT id, action_type, business_unit, summary, details, status, task_id, decision_note, created_at, decided_at
       FROM ops.approvals
      ORDER BY created_at DESC
      LIMIT 40`
  );
  return { approvals: result.rows };
}

async function createApproval(pool, session, body) {
  const { requireUnit } = require('./agents');
  const actionType = String(body.actionType || body.action_type || '').trim().slice(0, 80);
  const summary = String(body.summary || '').trim().slice(0, 500);
  const businessUnit = requireUnit(body.businessUnit || body.business_unit);
  const payload = body.payload && typeof body.payload === 'object'
    ? body.payload
    : (body.payload_json && typeof body.payload_json === 'object' ? body.payload_json : {});
  if (actionType.length < 2 || summary.length < 5) {
    const error = new Error('Type et résumé requis.');
    error.status = 400;
    error.code = 'invalid_approval';
    throw error;
  }
  const created = await pool.query(
    `INSERT INTO ops.approvals (action_type, business_unit, summary, details, status, requested_by)
     VALUES ($1, $2, $3, $4::jsonb, 'pending', $5)
     RETURNING id, action_type, business_unit, summary, details, status, task_id, created_at`,
    [actionType, businessUnit, summary, JSON.stringify(payload), session.id]
  );
  await pool.query(
    `INSERT INTO audit.events (actor, action, result, detail, entity_type, entity_id)
     VALUES ($1, 'approval.requested', 'ok', $2::jsonb, 'approval', $3)`,
    [session.username, JSON.stringify({ actionType, businessUnit }), created.rows[0].id]
  );
  await pool.query(
    `INSERT INTO ops.notifications (kind, message, detail)
     VALUES ('approval', $1, $2::jsonb)`,
    [`Approbation requise : ${summary}`, JSON.stringify({ approvalId: created.rows[0].id })]
  );
  return created.rows[0];
}

async function decide(pool, session, approvalId, decision, note) {
  if (decision !== 'approved' && decision !== 'rejected') {
    const error = new Error('Décision invalide.');
    error.status = 400;
    error.code = 'invalid_decision';
    throw error;
  }
  const control = await getControl(pool);
  if (decision === 'approved' && control.emergency_stop) {
    const error = new Error('Arrêt d’urgence actif. Approbation refusée.');
    error.status = 409;
    error.code = 'emergency_stop';
    throw error;
  }
  const current = await pool.query('SELECT * FROM ops.approvals WHERE id = $1', [approvalId]);
  const approval = current.rows[0];
  if (!approval) {
    const error = new Error('Approbation introuvable.');
    error.status = 404;
    error.code = 'approval_not_found';
    throw error;
  }
  if (approval.status !== 'pending') {
    const error = new Error('Cette approbation est déjà décidée.');
    error.status = 409;
    error.code = 'approval_closed';
    throw error;
  }
  const updated = await pool.query(
    `UPDATE ops.approvals
        SET status = $2, decided_by = $3, decision_note = $4, decided_at = now()
      WHERE id = $1 AND status = 'pending'
      RETURNING id, action_type, summary, details, status, task_id, decision_note, decided_at`,
    [approvalId, decision, session.id, note || null]
  );
  if (approval.task_id) {
    if (decision === 'approved') {
      await pool.query(
        `UPDATE agents.tasks
            SET status = 'queued', updated_at = now()
          WHERE id = $1 AND status = 'awaiting_approval'`,
        [approval.task_id]
      );
    } else {
      await pool.query(
        `UPDATE agents.tasks
            SET status = 'rejected', finished_at = now(), updated_at = now()
          WHERE id = $1 AND status = 'awaiting_approval'`,
        [approval.task_id]
      );
    }
    await logAction(pool, null, approval.task_id, `approval.${decision}`, decision, { approvalId });
  }
  await pool.query(
    `INSERT INTO audit.events (actor, action, result, detail)
     VALUES ($1, $2, 'ok', $3::jsonb)`,
    [session.username, `approval.${decision}`, JSON.stringify({ approvalId, taskId: approval.task_id })]
  );
  return updated.rows[0];
}

module.exports = { listApprovals, createApproval, decide };
