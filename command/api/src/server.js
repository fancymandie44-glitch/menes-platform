'use strict';

const http = require('http');
const { Pool } = require('pg');
const { readSecret } = require('./secrets');
const { migrate, markBoot } = require('./migrate');
const { collectHealth } = require('./health');
const fs = require('fs');
const auth = require('./auth');
const jobs = require('./jobs');
const files = require('./files');
const ledger = require('./ledger');
const shop = require('./shop');
const { callJson, backupUrl, jarvisUrl, monitorUrl } = require('./adapters');
const { handleCore } = require('./core');
const { apiDocs } = require('./docs');
const { isSensitive, getControl } = require('./control');

function readOwnerPassword() {
  const dir = process.env.OWNER_SECRETS_DIR;
  if (dir) {
    const file = `${dir.replace(/\/$/, '')}/owner_password`;
    if (fs.existsSync(file)) return fs.readFileSync(file, 'utf8').trim();
  }
  return readSecret('OWNER_PASSWORD');
}

const port = Number(process.env.PORT || 8080);
const fileRoot = process.env.FILE_ROOT || '/data/files';
const migrationsDir = process.env.MIGRATIONS_DIR || '/app/migrations';
const ownerUsername = String(process.env.OWNER_USERNAME || 'mucci514').trim().toLowerCase();
const ownerEmail = String(process.env.OWNER_EMAIL || 'mymenes2022@gmail.com').trim().toLowerCase();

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

function readBody(req, limit = 8000) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(Object.assign(new Error('payload too large'), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (!chunks.length) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch (_) {
        reject(Object.assign(new Error('invalid json'), { status: 400 }));
      }
    });
    req.on('error', reject);
  });
}

async function requireSession(req) {
  const sessionSecret = readSecret('SESSION_SECRET');
  const session = await auth.loadSession(pool, req, sessionSecret);
  if (!session) {
    const error = new Error('Authentification requise.');
    error.status = 401;
    throw error;
  }
  return session;
}

const server = http.createServer(async (req, res) => {
  const url = req.url.split('?')[0];

  try {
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
        phase: 8,
        coreFoundation: true,
        auth: 'session',
        pcRequired: true,
      });
      return;
    }

    if (req.method === 'GET' && url === '/api/docs') {
      send(res, 200, apiDocs());
      return;
    }

    if (req.method === 'POST' && url === '/api/auth/login') {
      const body = await readBody(req);
      const sessionSecret = readSecret('SESSION_SECRET');
      const result = await auth.login(pool, redis, sessionSecret, req, body);
      send(res, 200, { user: result.user }, {
        'Set-Cookie': auth.cookieHeader(result.token, req, auth.SESSION_DAYS * 24 * 60 * 60),
      });
      return;
    }

    if (req.method === 'POST' && url === '/api/auth/forgot') {
      const body = await readBody(req);
      const sessionSecret = readSecret('SESSION_SECRET');
      send(res, 200, await auth.requestPasswordReset(pool, redis, sessionSecret, req, body));
      return;
    }

    if (req.method === 'POST' && url === '/api/auth/reset') {
      const body = await readBody(req);
      const sessionSecret = readSecret('SESSION_SECRET');
      send(res, 200, await auth.resetPassword(pool, redis, sessionSecret, req, body));
      return;
    }

    if (req.method === 'POST' && url === '/api/auth/logout') {
      const sessionSecret = readSecret('SESSION_SECRET');
      await auth.logout(pool, req, sessionSecret);
      send(res, 200, { ok: true }, { 'Set-Cookie': auth.clearCookieHeader(req) });
      return;
    }

    if (req.method === 'GET' && url === '/api/auth/session') {
      const session = await requireSession(req);
      send(res, 200, { user: auth.publicUser(session) });
      return;
    }

    if (req.method === 'GET' && url === '/api/auth/sessions') {
      const session = await requireSession(req);
      const sessions = await auth.listSessions(pool, session.id);
      send(res, 200, {
        sessions: sessions.map((row) => ({
          id: row.id,
          current: row.id === session.session_id,
          ip: row.ip,
          userAgent: row.user_agent,
          createdAt: row.created_at,
          lastSeenAt: row.last_seen_at,
          expiresAt: row.expires_at,
          revoked: !!row.revoked_at,
        })),
      });
      return;
    }

    const revokeMatch = url.match(/^\/api\/auth\/sessions\/([0-9a-f-]{36})\/revoke$/i);
    if (req.method === 'POST' && revokeMatch) {
      const session = await requireSession(req);
      await auth.revokeSession(pool, session, revokeMatch[1]);
      send(res, 200, { ok: true });
      return;
    }

    if (req.method === 'GET' && url === '/api/auth/audit') {
      const session = await requireSession(req);
      if (session.role !== 'owner') {
        send(res, 403, { error: 'Réservé au propriétaire.' });
        return;
      }
      send(res, 200, { events: await auth.recentAudit(pool) });
      return;
    }

    if (req.method === 'POST' && url === '/api/auth/totp/setup') {
      const session = await requireSession(req);
      send(res, 200, await auth.startTotp(pool, session));
      return;
    }

    if (req.method === 'POST' && url === '/api/auth/totp/enable') {
      const session = await requireSession(req);
      const body = await readBody(req);
      await auth.enableTotp(pool, session, body.code);
      send(res, 200, { ok: true, totpEnabled: true });
      return;
    }

    if (req.method === 'GET' && url === '/api/jobs') {
      await requireSession(req);
      send(res, 200, await jobs.listJobs(pool));
      return;
    }

    if (req.method === 'POST' && url === '/api/jobs') {
      const session = await requireSession(req);
      if (session.role !== 'owner' && session.role !== 'operator') {
        send(res, 403, { error: 'Réservé au propriétaire ou à un opérateur.' });
        return;
      }
      const body = await readBody(req);
      const type = String(body.type || 'record_effect');
      const idempotencyKey = String(body.idempotencyKey || '').trim();
      if (!idempotencyKey) {
        send(res, 400, { error: 'idempotencyKey requis.', code: 'invalid_job' });
        return;
      }
      if (isSensitive(type, body.payload)) {
        send(res, 409, {
          error: 'Action sensible. Créez une tâche agent ; elle attendra une approbation.',
          code: 'approval_required',
        });
        return;
      }
      const control = await getControl(pool);
      if (control.emergency_stop) {
        send(res, 409, { error: 'Arrêt d’urgence actif.', code: 'emergency_stop' });
        return;
      }
      send(res, 200, await jobs.enqueueJob(pool, redis, {
        type,
        idempotencyKey,
        payload: body.payload || {},
      }));
      return;
    }

    if (req.method === 'GET' && url === '/api/files') {
      await requireSession(req);
      send(res, 200, { files: await files.listFiles(pool) });
      return;
    }

    if (req.method === 'POST' && url === '/api/files') {
      const session = await requireSession(req);
      const body = await readBody(req, 3_000_000);
      send(res, 200, { file: await files.saveFile(pool, fileRoot, session.id, body) });
      return;
    }

    const fileMatch = url.match(/^\/api\/files\/([0-9a-f-]{36})$/i);
    if (req.method === 'GET' && fileMatch) {
      await requireSession(req);
      const file = await files.readFile(pool, fileMatch[1]);
      res.writeHead(200, {
        'Content-Type': 'application/octet-stream',
        'Content-Disposition': `attachment; filename="${file.name.replace(/"/g, '')}"`,
        'Cache-Control': 'no-store',
      });
      res.end(file.bytes);
      return;
    }

    if (req.method === 'GET' && url === '/api/backups') {
      await requireSession(req);
      send(res, 200, { backups: await files.listBackups(pool) });
      return;
    }

    if (req.method === 'POST' && url === '/api/backups') {
      const session = await requireSession(req);
      if (session.role !== 'owner') {
        send(res, 403, { error: 'Réservé au propriétaire.' });
        return;
      }
      send(res, 200, await callJson(backupUrl() + '/run', { method: 'POST', timeoutMs: 60000 }));
      return;
    }

    if (req.method === 'POST' && url === '/api/backups/restore-drill') {
      const session = await requireSession(req);
      if (session.role !== 'owner') {
        send(res, 403, { error: 'Réservé au propriétaire.' });
        return;
      }
      send(res, 200, await callJson(backupUrl() + '/restore-drill', { method: 'POST', timeoutMs: 120000 }));
      return;
    }

    if (req.method === 'GET' && url === '/api/ai') {
      await requireSession(req);
      send(res, 200, await callJson(jarvisUrl() + '/ai'));
      return;
    }

    if (req.method === 'POST' && url === '/api/jarvis/ask') {
      await requireSession(req);
      const body = await readBody(req);
      send(res, 200, await callJson(jarvisUrl() + '/ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      }));
      return;
    }

    if (req.method === 'POST' && url === '/api/ai/settings') {
      const session = await requireSession(req);
      if (session.role !== 'owner') {
        send(res, 403, { error: 'Réservé au propriétaire.' });
        return;
      }
      const body = await readBody(req);
      send(res, 200, await callJson(jarvisUrl() + '/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      }));
      return;
    }

    if (req.method === 'POST' && url === '/api/costs/limit') {
      const session = await requireSession(req);
      if (session.role !== 'owner') {
        send(res, 403, { error: 'Réservé au propriétaire.' });
        return;
      }
      const body = await readBody(req);
      const cap = Number(body.monthlyUsdCap);
      if (!(cap >= 0)) {
        send(res, 400, { error: 'Plafond invalide.' });
        return;
      }
      await pool.query(
        'UPDATE cost.limits SET monthly_usd_cap = $1, updated_at = now() WHERE id = 1',
        [cap]
      );
      send(res, 200, { monthlyUsdCap: cap });
      return;
    }

    if (req.method === 'GET' && url === '/api/alerts') {
      await requireSession(req);
      await callJson(monitorUrl() + '/sample', { method: 'POST' }).catch(() => {});
      send(res, 200, await callJson(monitorUrl() + '/alerts'));
      return;
    }

    if (req.method === 'GET' && url === '/api/ledger') {
      await requireSession(req);
      send(res, 200, await ledger.listLedger(pool));
      return;
    }

    if (req.method === 'POST' && url === '/api/ledger/entries') {
      const session = await requireSession(req);
      if (session.role !== 'owner' && session.role !== 'operator') {
        send(res, 403, { error: 'Écriture refusée.' });
        return;
      }
      const body = await readBody(req);
      send(res, 200, { entry: await ledger.addEntry(pool, session.id, body) });
      return;
    }

    if (req.method === 'GET' && url === '/api/shop') {
      await requireSession(req);
      send(res, 200, await shop.readShop());
      return;
    }

    if (req.method === 'GET' && url === '/api/dashboard') {
      const session = await requireSession(req);
      const health = await collectHealth({ pool, redis, fileRoot, urls });
      send(res, 200, { user: auth.publicUser(session), health });
      return;
    }

    if (url.startsWith('/api/')) {
      const session = await requireSession(req);
      const handled = await handleCore(req, res, {
        pool,
        redis,
        fileRoot,
        urls,
        session,
        url,
        send,
        readBody,
      });
      if (handled) return;
    }

    send(res, 404, { error: 'not found', code: 'not_found' });
  } catch (err) {
    const status = err.status || 500;
    send(res, status, {
      error: err.message || 'erreur',
      code: err.code || (status === 401 ? 'auth_required' : status === 500 ? 'internal_error' : 'request_failed'),
      totpRequired: !!err.totpRequired,
    });
  }
});

async function start() {
  readSecret('SESSION_SECRET');
  const ownerPassword = readOwnerPassword();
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
  const seeded = await auth.seedOwner(pool, ownerUsername, ownerEmail, ownerPassword);
  process.stdout.write(`migrations applied: ${result.applied.join(', ') || '(already current)'}\n`);
  if (seeded) process.stdout.write(`owner account created: ${ownerUsername}\n`);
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
