'use strict';

const http = require('http');
const os = require('os');
const { Pool } = require('pg');
const { readSecret } = require('./secrets');
const { redisCmd } = require('./redis');
const {
  QUEUE,
  enqueueJob,
  claimJob,
  reclaimableJobs,
  finishJob,
  failJob,
  recordEffect,
} = require('./queue');
const { runWorkforceTask } = require('./workforce');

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

const role = process.env.ROLE || 'worker';
const port = Number(process.env.PORT || (role === 'scheduler' ? 8082 : 8081));
const workerId = `${role}-${os.hostname()}-${process.pid}`;

const pool = new Pool({
  host: process.env.PGHOST || 'postgres',
  port: Number(process.env.PGPORT || 5432),
  user: process.env.PGUSER || 'command',
  database: process.env.PGDATABASE || 'command',
  password: readSecret('POSTGRES_PASSWORD'),
  max: 4,
});

const redisTarget = {
  host: process.env.REDIS_HOST || 'redis',
  port: Number(process.env.REDIS_PORT || 6379),
  password: readSecret('REDIS_PASSWORD'),
};

function redis(args, timeoutMs) {
  return redisCmd({ ...redisTarget, timeoutMs }, args);
}

let state = {
  status: 'idle',
  processed: 0,
  lastJobId: null,
  lastError: null,
};

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForSchema() {
  for (let attempt = 1; attempt <= 40; attempt += 1) {
    try {
      await pool.query('SELECT 1 FROM jobs.jobs LIMIT 1');
      return;
    } catch (_) {
      await sleep(500);
    }
  }
  throw new Error('jobs schema unavailable');
}

async function emergencyStopped() {
  try {
    const result = await pool.query('SELECT emergency_stop FROM ops.control WHERE id = 1');
    return !!(result.rows[0] && result.rows[0].emergency_stop);
  } catch (_) {
    return false;
  }
}

async function claimAgentTask() {
  const claimed = await pool.query(
    `UPDATE agents.tasks
        SET status = 'running',
            locked_by = $1,
            locked_at = now(),
            attempts = attempts + 1,
            updated_at = now()
      WHERE id = (
        SELECT id FROM agents.tasks
         WHERE status = 'queued'
            OR (status = 'running' AND locked_at < now() - interval '15 seconds')
         ORDER BY created_at
         LIMIT 1
         FOR UPDATE SKIP LOCKED
      )
      RETURNING *`,
    [workerId]
  );
  return claimed.rows[0] || null;
}

async function finishAgentTask(task, result) {
  await pool.query(
    `UPDATE agents.tasks
        SET status = 'done', result = $2::jsonb, finished_at = now(), updated_at = now(), last_error = NULL
      WHERE id = $1`,
    [task.id, JSON.stringify(result)]
  );
  await pool.query(
    `INSERT INTO agents.action_log (agent_id, task_id, action, result, detail)
     VALUES ($1, $2, 'task.done', 'ok', $3::jsonb)`,
    [task.agent_id, task.id, JSON.stringify(result)]
  );
}

async function failAgentTask(task, message) {
  const retry = task.attempts < task.max_attempts;
  await pool.query(
    `UPDATE agents.tasks
        SET status = $2,
            last_error = $3,
            locked_by = NULL,
            locked_at = NULL,
            updated_at = now(),
            finished_at = CASE WHEN $2 = 'failed' THEN now() ELSE NULL END
      WHERE id = $1`,
    [task.id, retry ? 'queued' : 'failed', String(message || 'task error').slice(0, 500)]
  );
  await pool.query(
    `INSERT INTO agents.action_log (agent_id, task_id, action, result, detail)
     VALUES ($1, $2, 'task.error', $3, $4::jsonb)`,
    [task.agent_id, task.id, retry ? 'retry' : 'failed', JSON.stringify({ message })]
  );
}

async function processAgentTask(task) {
  const payload = task.payload || {};
  if (SENSITIVE_TYPES.has(task.type) || task.approval_id) {
    await finishAgentTask(task, {
      ok: true,
      approved: !!task.approval_id,
      externalAction: false,
      executed: false,
      reason: 'Action sensible non exécutée. Aucune publication, commande, prix ou paiement n’est branché.',
    });
    return;
  }
  if (task.type === 'brief') {
    await finishAgentTask(task, {
      ok: true,
      type: 'brief',
      title: task.title || null,
      description: task.description || '',
      businessUnit: task.business_unit || 'shared',
      externalAction: false,
      executedAnalysis: false,
      reason: 'Brief enregistré. Aucune analyse inventée et aucune action externe.',
    });
    return;
  }
  if (task.type === 'echo' || task.type === 'record_note') {
    await finishAgentTask(task, {
      ok: true,
      type: task.type,
      note: payload.note || null,
      externalAction: false,
    });
    return;
  }
  const workforce = await runWorkforceTask(pool, task);
  if (workforce) {
    await finishAgentTask(task, workforce);
    return;
  }
  throw new Error(`unknown agent task type ${task.type}`);
}

async function runAgentTasks() {
  if (await emergencyStopped()) return;
  for (let i = 0; i < 5; i += 1) {
    const task = await claimAgentTask();
    if (!task) return;
    try {
      await processAgentTask(task);
    } catch (err) {
      await failAgentTask(task, err.message);
    }
  }
}

async function processJob(job) {
  const payload = job.payload || {};
  if (payload.sleepMs) await sleep(Number(payload.sleepMs) || 0);
  if (job.type === 'backup') {
    const backupUrl = (process.env.BACKUP_URL || 'http://backup:8084').replace(/\/$/, '');
    const res = await fetch(backupUrl + '/run', { method: 'POST' });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body.error || 'backup failed');
    const created = await recordEffect(pool, job, { type: 'backup', dir: body.dir });
    await finishJob(pool, job.id, { effectCreated: created, dir: body.dir });
    return;
  }
  if (job.type === 'record_effect' || job.type === 'heartbeat') {
    const created = await recordEffect(pool, job, {
      type: job.type,
      workerId,
      at: new Date().toISOString(),
    });
    await finishJob(pool, job.id, { effectCreated: created });
    return;
  }
  await failJob(pool, job.id, `unknown job type ${job.type}`);
}

async function runClaimed(jobId) {
  const job = await claimJob(pool, workerId, jobId);
  if (!job) return;
  state = { ...state, status: 'working', lastJobId: job.id };
  try {
    await processJob(job);
    state.processed += 1;
    state.lastError = null;
  } catch (err) {
    state.lastError = err.message;
    await pool.query(
      `UPDATE jobs.jobs
          SET status = 'queued',
              last_error = $2,
              locked_by = NULL,
              locked_at = NULL,
              updated_at = now()
        WHERE id = $1 AND status = 'running'`,
      [job.id, String(err.message || 'worker error').slice(0, 500)]
    );
    await redis(['LPUSH', QUEUE, job.id]).catch(() => {});
  } finally {
    state.status = 'idle';
  }
}

async function workerLoop() {
  await waitForSchema();
  process.stdout.write(`worker ${workerId} ready\n`);
  for (;;) {
    try {
      if (await emergencyStopped()) {
        state.status = 'stopped';
        await sleep(1000);
        continue;
      }
      await runAgentTasks();
      const popped = await redis(['BRPOP', QUEUE, '2'], 5000);
      if (popped && popped[1]) {
        await runClaimed(popped[1]);
        continue;
      }
      const pending = await reclaimableJobs(pool);
      for (const id of pending) await runClaimed(id);
    } catch (err) {
      state.lastError = err.message;
      await sleep(1000);
    }
  }
}

async function enqueueWorkforce(pool, day) {
  const weekday = new Date().getUTCDay();
  const tasks = [
    ['jarvis', 'daily_priorities', `jarvis:daily:${day}`],
  ];
  if (weekday === 1) {
    tasks.push(['clothing', 'weekly_report', `clothing:weekly:${day}`]);
    tasks.push(['jewelry', 'weekly_report', `jewelry:weekly:${day}`]);
    tasks.push(['strategy', 'weekly_report', `strategy:weekly:${day}`]);
  }
  for (const [agentId, type, key] of tasks) {
    await pool.query(
      `INSERT INTO agents.tasks (agent_id, type, idempotency_key, payload, status)
       VALUES ($1, $2, $3, '{"source":"scheduler"}'::jsonb, 'queued')
       ON CONFLICT (idempotency_key) DO NOTHING`,
      [agentId, type, key]
    );
  }
}

async function schedulerLoop() {
  await waitForSchema();
  process.stdout.write(`scheduler ${workerId} ready\n`);
  for (;;) {
    try {
      const stamp = new Date().toISOString().slice(0, 16);
      await enqueueJob(pool, redis, {
        type: 'heartbeat',
        idempotencyKey: `heartbeat:${stamp}`,
        payload: { source: 'scheduler' },
      });
      const day = new Date().toISOString().slice(0, 10);
      await enqueueJob(pool, redis, {
        type: 'backup',
        idempotencyKey: `backup:${day}`,
        payload: { source: 'scheduler' },
      });
      await enqueueWorkforce(pool, day);
      const pending = await reclaimableJobs(pool);
      for (const id of pending) {
        await redis(['LPUSH', QUEUE, id]).catch(() => {});
      }
      state.status = 'idle';
      state.lastError = null;
    } catch (err) {
      state.lastError = err.message;
    }
    await sleep(15000);
  }
}

const server = http.createServer(async (req, res) => {
  if (req.url.split('?')[0] === '/health') {
    let jobs = { queued: 0, running: 0, done: 0, failed: 0 };
    try {
      const counts = await pool.query(
        `SELECT status, count(*)::int AS n FROM jobs.jobs GROUP BY status`
      );
      for (const row of counts.rows) jobs[row.status] = row.n;
    } catch (_) {
      // Health still answers while migrations finish.
    }
    const body = {
      role,
      status: state.status,
      phase: 3,
      jobs,
      processed: state.processed,
      lastJobId: state.lastJobId,
      lastError: state.lastError,
    };
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify(body));
    return;
  }
  res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify({ error: 'not found' }));
});

server.listen(port, '0.0.0.0', () => {
  process.stdout.write(`${role} listening on ${port}\n`);
  if (role === 'scheduler') schedulerLoop().catch((err) => {
    process.stderr.write(`scheduler failed: ${err.stack || err.message}\n`);
    process.exit(1);
  });
  else workerLoop().catch((err) => {
    process.stderr.write(`worker failed: ${err.stack || err.message}\n`);
    process.exit(1);
  });
});
