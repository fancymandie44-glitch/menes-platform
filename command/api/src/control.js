'use strict';

const SENSITIVE_TYPES = new Set([
  'financial_transaction',
  'payment',
  'refund',
  'advertising_publish',
  'external_message',
  'price_change',
  'place_order',
  'spend_money',
  'irreversible_change',
]);

function isSensitive(type, payload) {
  return SENSITIVE_TYPES.has(String(type || '')) || !!(payload && payload.sensitive);
}

async function getControl(pool) {
  const result = await pool.query(
    'SELECT emergency_stop, reason, stopped_at, updated_at FROM ops.control WHERE id = 1'
  );
  return result.rows[0] || { emergency_stop: false };
}

async function setEmergencyStop(pool, session, stopped, reason) {
  const result = await pool.query(
    `UPDATE ops.control
        SET emergency_stop = $1,
            reason = $2,
            stopped_by = $3,
            stopped_at = CASE WHEN $1 THEN now() ELSE NULL END,
            updated_at = now()
      WHERE id = 1
      RETURNING emergency_stop, reason, stopped_at, updated_at`,
    [stopped, reason || null, session.id]
  );
  await pool.query(
    `INSERT INTO audit.events (actor, action, result, detail)
     VALUES ($1, $2, 'ok', $3::jsonb)`,
    [session.username, stopped ? 'control.emergency_stop' : 'control.resume', JSON.stringify({ reason: reason || null })]
  );
  await pool.query(
    `INSERT INTO ops.notifications (kind, message, detail)
     VALUES ($1, $2, $3::jsonb)`,
    [
      stopped ? 'emergency_stop' : 'resume',
      stopped ? 'Arrêt d’urgence activé. Les tâches sont suspendues.' : 'Arrêt d’urgence levé.',
      JSON.stringify({ reason: reason || null }),
    ]
  );
  return result.rows[0];
}

module.exports = { SENSITIVE_TYPES, isSensitive, getControl, setEmergencyStop };
