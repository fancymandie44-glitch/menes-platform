'use strict';

const fs = require('fs');
const path = require('path');
const { redisPing } = require('./redis-ping');

async function probeUrl(url, timeoutMs = 1200) {
  if (!url) return { status: 'unavailable', reason: 'not configured' };
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url.replace(/\/$/, '') + '/health', { signal: ctrl.signal });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { status: 'down', http: res.status, body };
    }
    return { status: 'up', body };
  } catch (err) {
    return { status: 'unavailable', reason: err.name === 'AbortError' ? 'timeout' : err.message };
  } finally {
    clearTimeout(timer);
  }
}

function checkDisk(fileRoot) {
  const probe = path.join(fileRoot, '.healthcheck');
  try {
    fs.mkdirSync(fileRoot, { recursive: true });
    fs.writeFileSync(probe, String(Date.now()));
    const read = fs.readFileSync(probe, 'utf8');
    fs.unlinkSync(probe);
    return { status: read ? 'ok' : 'down' };
  } catch (err) {
    return { status: 'down', reason: err.message };
  }
}

async function collectHealth({ pool, redis, fileRoot, urls }) {
  const application = {
    status: 'ok',
    api: 'ok',
    postgres: 'down',
    redis: 'down',
    disk: 'down',
  };

  try {
    const result = await pool.query('SELECT boot_count, first_boot_at, last_boot_at FROM ops.runtime_marker WHERE id = 1');
    application.postgres = result.rowCount ? 'ok' : 'down';
    application.runtime = result.rows[0] || null;
  } catch (err) {
    application.postgres = 'down';
    application.postgresError = err.message;
  }

  try {
    await redisPing(redis);
    application.redis = 'ok';
  } catch (err) {
    application.redis = 'down';
    application.redisError = err.message;
  }

  const disk = checkDisk(fileRoot);
  application.disk = disk.status;
  if (disk.reason) application.diskError = disk.reason;

  if (application.postgres !== 'ok' || application.redis !== 'ok' || application.disk !== 'ok') {
    application.status = 'down';
  }

  const ollama = await probeUrl(urls.ollama);
  const jarvis = await probeUrl(urls.jarvis);
  const worker = await probeUrl(urls.worker);
  const scheduler = await probeUrl(urls.scheduler);
  const monitor = await probeUrl(urls.monitor);

  const ai = {
    status: 'unavailable',
    provider: urls.ollama ? 'ollama' : null,
    monthlyUsdCap: Number(process.env.AI_MONTHLY_USD_CAP || 25),
    reason: 'Aucun fournisseur IA n’est configuré sur cet hôte',
  };
  if (urls.ollama) {
    if (ollama.status === 'up') {
      ai.status = 'ok';
      ai.reason = null;
    } else {
      ai.status = 'down';
      ai.reason = ollama.reason || 'Ollama n’a pas répondu';
    }
  }

  const jarvisBody = jarvis.body || {};
  const agents = {
    jarvis: jarvis.status === 'up' ? (jarvisBody.status || 'standby') : 'unavailable',
    ledger: (jarvisBody.agents && jarvisBody.agents.ledger) || 'unavailable',
    shop: (jarvisBody.agents && jarvisBody.agents.shop) || 'unavailable',
    ops: (jarvisBody.agents && jarvisBody.agents.ops) || 'unavailable',
    worker: worker.status === 'up' ? (worker.body && worker.body.status) || 'idle' : 'unavailable',
    scheduler: scheduler.status === 'up' ? (scheduler.body && scheduler.body.status) || 'idle' : 'unavailable',
    monitor: monitor.status === 'up' ? (monitor.body && monitor.body.status) || 'idle' : 'unavailable',
  };

  return {
    status: application.status,
    checkedAt: new Date().toISOString(),
    application,
    ai,
    agents,
    note: 'Application, fournisseur IA et agents sont indépendants. Une IA ou un agent arrêté ne met pas COMMAND hors ligne.',
  };
}

module.exports = { collectHealth };
