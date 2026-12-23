'use strict';

const { redisCmd } = require('./redis-cmd');

const QUEUE = 'command:jobs';

async function enqueueJob(pool, redis, { type, idempotencyKey, payload }) {
  const inserted = await pool.query(
    `INSERT INTO jobs.jobs (type, idempotency_key, payload, status)
     VALUES ($1, $2, $3::jsonb, 'queued')
     ON CONFLICT (idempotency_key) DO NOTHING
     RETURNING id, type, idempotency_key, status, attempts, created_at, finished_at`,
    [type, idempotencyKey, JSON.stringify(payload || {})]
  );
  if (inserted.rowCount) {
    await redisCmd(redis, ['LPUSH', QUEUE, inserted.rows[0].id]);
    return { created: true, job: inserted.rows[0] };
  }
  const existing = await pool.query(
    `SELECT id, type, idempotency_key, status, attempts, created_at, finished_at
       FROM jobs.jobs WHERE idempotency_key = $1`,
    [idempotencyKey]
  );
  return { created: false, job: existing.rows[0] };
}

async function listJobs(pool) {
  const jobs = await pool.query(
    `SELECT id, type, idempotency_key, status, attempts, last_error, created_at, finished_at
       FROM jobs.jobs
      ORDER BY created_at DESC
      LIMIT 30`
  );
  const effects = await pool.query('SELECT count(*)::int AS n FROM jobs.effects');
  return { jobs: jobs.rows, effects: effects.rows[0].n };
}

module.exports = { enqueueJob, listJobs };
