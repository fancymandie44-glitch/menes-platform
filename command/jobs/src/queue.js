'use strict';

const QUEUE = 'command:jobs';

async function enqueueJob(pool, redis, { type, idempotencyKey, payload }) {
  const inserted = await pool.query(
    `INSERT INTO jobs.jobs (type, idempotency_key, payload, status)
     VALUES ($1, $2, $3::jsonb, 'queued')
     ON CONFLICT (idempotency_key) DO NOTHING
     RETURNING id, status, idempotency_key`,
    [type, idempotencyKey, JSON.stringify(payload || {})]
  );
  if (inserted.rowCount) {
    await redis(['LPUSH', QUEUE, inserted.rows[0].id]);
    return { created: true, job: inserted.rows[0] };
  }
  const existing = await pool.query(
    'SELECT id, status, idempotency_key FROM jobs.jobs WHERE idempotency_key = $1',
    [idempotencyKey]
  );
  return { created: false, job: existing.rows[0] };
}

async function claimJob(pool, workerId, jobId) {
  const claimed = await pool.query(
    `UPDATE jobs.jobs
        SET status = 'running',
            locked_by = $2,
            locked_at = now(),
            attempts = attempts + 1,
            updated_at = now()
      WHERE id = $1
        AND (
          status = 'queued'
          OR (status = 'running' AND locked_at < now() - interval '15 seconds')
        )
      RETURNING *`,
    [jobId, workerId]
  );
  return claimed.rows[0] || null;
}

async function reclaimableJobs(pool) {
  const result = await pool.query(
    `SELECT id
       FROM jobs.jobs
      WHERE status = 'queued'
         OR (status = 'running' AND locked_at < now() - interval '15 seconds')
      ORDER BY created_at ASC
      LIMIT 20`
  );
  return result.rows.map((row) => row.id);
}

async function finishJob(pool, jobId, result) {
  await pool.query(
    `UPDATE jobs.jobs
        SET status = 'done',
            result = $2::jsonb,
            last_error = NULL,
            finished_at = now(),
            updated_at = now()
      WHERE id = $1`,
    [jobId, JSON.stringify(result || {})]
  );
}

async function failJob(pool, jobId, message) {
  await pool.query(
    `UPDATE jobs.jobs
        SET status = 'failed',
            last_error = $2,
            finished_at = now(),
            updated_at = now()
      WHERE id = $1`,
    [jobId, String(message || 'job failed').slice(0, 500)]
  );
}

async function recordEffect(pool, job, detail) {
  const inserted = await pool.query(
    `INSERT INTO jobs.effects (idempotency_key, job_id, detail)
     VALUES ($1, $2, $3::jsonb)
     ON CONFLICT (idempotency_key) DO NOTHING
     RETURNING idempotency_key`,
    [job.idempotency_key, job.id, JSON.stringify(detail || {})]
  );
  return inserted.rowCount > 0;
}

module.exports = {
  QUEUE,
  enqueueJob,
  claimJob,
  reclaimableJobs,
  finishJob,
  failJob,
  recordEffect,
};
