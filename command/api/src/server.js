'use strict';

const http = require('http');
const { Pool } = require('pg');
const { readSecret } = require('./secrets');
const { migrate, markBoot } = require('./migrate');
const { collectHealth } = require('./health');

const port = Number(process.env.PORT || 8080);
const fileRoot = process.env.FILE_ROOT || '/data/files';
const migrationsDir = process.env.MIGRATIONS_DIR || '/app/migrations';

const pool = new Pool({
  host: process.env.PGHOST || 'postgres',
  port: Number(process.env.PGPORT || 5432),
  user: process.env.PGUSER || 'command',
  database: process.env.PGDATABASE || 'command',
  password: readSecret('POSTGRES_PASSWORD'),
  max: 8,
  connectionTimeoutMillis: 3000,
});

const redis = {
  host: process.env.REDIS_HOST || 'redis',
  port: Number(process.env.REDIS_PORT || 6379),
  password: readSecret('REDIS_PASSWORD'),
};

const urls = {
  jarvis: process.env.JARVIS_URL || '',
  worker: process.env.WORKER_URL || '',
  scheduler: process.env.SCHEDULER_URL || '',
  monitor: process.env.MONITOR_URL || '',
  ollama: process.env.OLLAMA_URL || '',
};

async function recordSample(health) {
  try {
    await pool.query(
      'INSERT INTO ops.health_sample (application, ai, agents) VALUES ($1, $2, $3::jsonb)',
      [health.application.status, health.ai.status, JSON.stringify(health.agents)]
    );
    await pool.query(`
      DELETE FROM ops.health_sample
       WHERE id < (SELECT COALESCE(MAX(id), 0) - 500 FROM ops.health_sample)
    `);
  } catch (_) {
    // Health must still answer if the sample table is unavailable.
  }
}

function send(res, status, body, headers = {}) {
  const json = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...headers,
  });
  res.end(json);
}

const server = http.createServer(async (req, res) => {
  const url = req.url.split('?')[0];

  if (req.method === 'GET' && (url === '/health' || url === '/api/health')) {
    try {
      const health = await collectHealth({ pool, redis, fileRoot, urls });
      await recordSample(health);
      send(res, health.application.status === 'ok' ? 200 : 503, health);
    } catch (err) {
      send(res, 503, {
        status: 'down',
        application: { status: 'down', api: 'down', reason: err.message },
        ai: { status: 'unavailable' },
        agents: {},
      });
    }
    return;
  }

  if (req.method === 'GET' && url === '/api/meta') {
    send(res, 200, {
      name: 'MENÈS COMMAND',
      phase: 1,
      auth: 'phase-2',
      pcRequired: false,
    });
    return;
  }

  send(res, 404, { error: 'not found' });
});

async function start() {
  readSecret('SESSION_SECRET');
  for (let attempt = 1; attempt <= 20; attempt += 1) {
    try {
      await pool.query('SELECT 1');
      break;
    } catch (err) {
      if (attempt === 20) throw err;
      await new Promise((r) => setTimeout(r, 500));
    }
  }
  const result = await migrate(pool, migrationsDir);
  await markBoot(pool);
  process.stdout.write(`migrations applied: ${result.applied.join(', ') || '(already current)'}\n`);
  server.listen(port, '0.0.0.0', () => {
    process.stdout.write(`command api listening on ${port}\n`);
  });
}

process.on('uncaughtException', (err) => {
  process.stderr.write(`uncaught: ${err.stack || err.message}\n`);
});
process.on('unhandledRejection', (err) => {
  process.stderr.write(`unhandled: ${err && err.stack ? err.stack : err}\n`);
});

async function startLogged() {
  try {
    await start();
  } catch (err) {
    process.stderr.write(`api failed to start: ${err.stack || err.message}\n`);
    process.exit(1);
  }
}

startLogged();
