'use strict';

const fs = require('fs');
const http = require('http');
const { Pool } = require('pg');

function readSecret(envName) {
  const file = process.env[`${envName}_FILE`];
  if (file) return fs.readFileSync(file, 'utf8').trim();
  return (process.env[envName] || '').trim();
}

const port = Number(process.env.PORT || 9090);
const pool = new Pool({
  host: process.env.PGHOST || 'postgres',
  port: Number(process.env.PGPORT || 5432),
  user: process.env.PGUSER || 'command',
  database: process.env.PGDATABASE || 'command',
  password: readSecret('POSTGRES_PASSWORD'),
  max: 3,
});

function diskRatio(target) {
  try {
    const stat = fs.statfsSync(target);
    const total = Number(stat.blocks) * Number(stat.bsize);
    const free = Number(stat.bavail) * Number(stat.bsize);
    if (!total) return null;
    return (total - free) / total;
  } catch (_) {
    return null;
  }
}

async function sample() {
  const limits = await pool.query('SELECT monthly_usd_cap::float AS cap, alert_ratio::float AS ratio FROM cost.limits WHERE id = 1');
  const cap = Number((limits.rows[0] && limits.rows[0].cap) || 25);
  const ratio = Number((limits.rows[0] && limits.rows[0].ratio) || 0.8);
  const spend = await pool.query(
    `SELECT COALESCE(SUM(usd), 0)::float AS usd
       FROM jarvis.usage
      WHERE blocked = false AND at >= date_trunc('month', now())`
  );
  const aiUsd = Number(spend.rows[0].usd || 0);
  const disk = diskRatio('/data');
  await pool.query(
    `INSERT INTO cost.samples (disk_used_ratio, ai_month_usd, hosting_month_usd, detail)
     VALUES ($1, $2, 0, $3::jsonb)`,
    [disk, aiUsd, JSON.stringify({ cap, localHostingUsd: 0 })]
  );

  const alerts = [];
  if (cap > 0 && aiUsd >= cap * ratio) {
    alerts.push({
      kind: 'ai_cap',
      level: aiUsd >= cap ? 'critical' : 'warning',
      message: `IA à ${Math.round((aiUsd / cap) * 100)} % du plafond mensuel.`,
      detail: { aiUsd, cap, ratio },
    });
  }
  if (disk != null && disk >= 0.8) {
    alerts.push({
      kind: 'disk',
      level: disk >= 0.9 ? 'critical' : 'warning',
      message: `Disque à ${Math.round(disk * 100)} %.`,
      detail: { disk },
    });
  }
  for (const alert of alerts) {
    const recent = await pool.query(
      `SELECT 1 FROM ops.alerts
        WHERE kind = $1 AND acknowledged_at IS NULL AND at > now() - interval '1 hour'
        LIMIT 1`,
      [alert.kind]
    );
    if (!recent.rowCount) {
      await pool.query(
        `INSERT INTO ops.alerts (kind, level, message, detail) VALUES ($1, $2, $3, $4::jsonb)`,
        [alert.kind, alert.level, alert.message, JSON.stringify(alert.detail)]
      );
    }
  }
  return { aiUsd, cap, disk, alerts: alerts.length };
}

async function listAlerts() {
  const result = await pool.query(
    `SELECT id, at, kind, level, message, detail, acknowledged_at
       FROM ops.alerts
      ORDER BY at DESC
      LIMIT 30`
  );
  return result.rows;
}

function send(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

const server = http.createServer(async (req, res) => {
  const url = req.url.split('?')[0];
  try {
    if (req.method === 'GET' && url === '/health') {
      send(res, 200, { role: 'monitor', status: 'idle', phase: 6 });
      return;
    }
    if (req.method === 'GET' && url === '/alerts') {
      send(res, 200, { alerts: await listAlerts() });
      return;
    }
    if (req.method === 'POST' && url === '/sample') {
      send(res, 200, await sample());
      return;
    }
    send(res, 404, { error: 'not found' });
  } catch (err) {
    send(res, 500, { error: err.message });
  }
});

setInterval(() => {
  sample().catch((err) => process.stderr.write(`monitor sample failed: ${err.message}\n`));
}, 30000);

server.listen(port, '0.0.0.0', () => {
  process.stdout.write(`monitor listening on ${port}\n`);
  sample().catch(() => {});
});
