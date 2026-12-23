'use strict';

const crypto = require('crypto');
const fs = require('fs');
const http = require('http');
const path = require('path');
const { spawnSync } = require('child_process');
const { Pool } = require('pg');

function readSecret(envName) {
  const file = process.env[`${envName}_FILE`];
  if (file) return fs.readFileSync(file, 'utf8').trim();
  const value = process.env[envName];
  if (value) return value.trim();
  throw new Error(`Missing secret ${envName}`);
}

const port = Number(process.env.PORT || 8084);
const fileRoot = process.env.FILE_ROOT || '/data/files';
const backupRoot = process.env.BACKUP_ROOT || '/data/backups';
const pg = {
  host: process.env.PGHOST || 'postgres',
  port: process.env.PGPORT || '5432',
  user: process.env.PGUSER || 'command',
  database: process.env.PGDATABASE || 'command',
  password: readSecret('POSTGRES_PASSWORD'),
};

const pool = new Pool({
  host: pg.host,
  port: Number(pg.port),
  user: pg.user,
  database: pg.database,
  password: pg.password,
  max: 3,
});

function pgEnv() {
  return { ...process.env, PGPASSWORD: pg.password };
}

function run(cmd, args) {
  const result = spawnSync(cmd, args, { env: pgEnv(), encoding: 'utf8' });
  const stderr = result.stderr || '';
  const warningOnly = cmd === 'pg_restore' && result.status === 1 && !/error:/i.test(stderr);
  if (result.status !== 0 && !warningOnly) {
    throw new Error((stderr || result.stdout || `${cmd} failed`).slice(0, 800));
  }
  return result.stdout;
}

function sha256File(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

async function recordBackup(kind, file, detail) {
  const stat = fs.statSync(file);
  const inserted = await pool.query(
    `INSERT INTO files.backups (kind, path, sha256, size_bytes, status, detail, finished_at)
     VALUES ($1, $2, $3, $4, 'ok', $5::jsonb, now())
     RETURNING id, kind, path, sha256, size_bytes, status, created_at, finished_at`,
    [kind, file, sha256File(file), stat.size, JSON.stringify(detail || {})]
  );
  return inserted.rows[0];
}

async function runBackup() {
  fs.mkdirSync(backupRoot, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const dir = path.join(backupRoot, stamp);
  fs.mkdirSync(dir, { recursive: true });
  const dumpPath = path.join(dir, 'command.dump');
  const filesTar = path.join(dir, 'files.tar');
  run('pg_dump', ['-h', pg.host, '-p', String(pg.port), '-U', pg.user, '-d', pg.database, '-Fc', '-f', dumpPath]);
  run('tar', ['-cf', filesTar, '-C', fileRoot, '.']);
  const manifest = {
    createdAt: new Date().toISOString(),
    dump: path.basename(dumpPath),
    files: path.basename(filesTar),
    dumpSha256: sha256File(dumpPath),
    filesSha256: sha256File(filesTar),
  };
  fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify(manifest, null, 2));
  const dumpRow = await recordBackup('pg_dump', dumpPath, manifest);
  const filesRow = await recordBackup('files', filesTar, manifest);
  return { dir, dump: dumpRow, files: filesRow, manifest };
}

function latestBackupDir() {
  if (!fs.existsSync(backupRoot)) return null;
  const dirs = fs.readdirSync(backupRoot).filter((name) => fs.existsSync(path.join(backupRoot, name, 'command.dump'))).sort();
  return dirs.length ? path.join(backupRoot, dirs[dirs.length - 1]) : null;
}

function dropDrillDb() {
  run('psql', ['-h', pg.host, '-p', String(pg.port), '-U', pg.user, '-d', 'postgres', '-c', 'DROP DATABASE IF EXISTS command_drill']);
}

async function restoreDrill() {
  const started = Date.now();
  const backup = await runBackup();
  const dir = backup.dir;
  const drillDb = 'command_drill';
  dropDrillDb();
  run('psql', ['-h', pg.host, '-p', String(pg.port), '-U', pg.user, '-d', 'postgres', '-c', `CREATE DATABASE ${drillDb}`]);
  try {
    run('pg_restore', ['-h', pg.host, '-p', String(pg.port), '-U', pg.user, '-d', drillDb, '--no-owner', path.join(dir, 'command.dump')]);

    const liveUsers = await pool.query('SELECT count(*)::int AS n FROM auth.users');
    const drillPool = new Pool({ ...pg, port: Number(pg.port), database: drillDb, max: 1 });
    let drillUsers;
    let drillFiles;
    try {
      drillUsers = await drillPool.query('SELECT count(*)::int AS n FROM auth.users');
      drillFiles = await drillPool.query('SELECT count(*)::int AS n FROM files.objects');
    } finally {
      await drillPool.end();
    }
    const liveFiles = await pool.query('SELECT count(*)::int AS n FROM files.objects');

    const restoreDir = path.join(backupRoot, 'restore-drill-files');
    fs.rmSync(restoreDir, { recursive: true, force: true });
    fs.mkdirSync(restoreDir, { recursive: true });
    run('tar', ['-xf', path.join(dir, 'files.tar'), '-C', restoreDir]);

    const usersMatch = liveUsers.rows[0].n === drillUsers.rows[0].n;
    const filesMatch = liveFiles.rows[0].n === drillFiles.rows[0].n;
    const elapsedMs = Date.now() - started;
    const ok = usersMatch && filesMatch;
    const detail = {
      elapsedMs,
      usersMatch,
      filesMatch,
      liveUsers: liveUsers.rows[0].n,
      drillUsers: drillUsers.rows[0].n,
      liveFiles: liveFiles.rows[0].n,
      drillFiles: drillFiles.rows[0].n,
      backupDir: dir,
    };
    await pool.query(
      `INSERT INTO files.backups (kind, path, status, detail, finished_at)
       VALUES ('restore_drill', $1, $2, $3::jsonb, now())`,
      [dir, ok ? 'ok' : 'failed', JSON.stringify(detail)]
    );
    if (!ok) {
      const error = new Error('Restore drill mismatch');
      error.detail = detail;
      throw error;
    }
    return detail;
  } finally {
    dropDrillDb();
  }
}

function send(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

const server = http.createServer(async (req, res) => {
  const url = req.url.split('?')[0];
  try {
    if (req.method === 'GET' && url === '/health') {
      send(res, 200, { role: 'backup', status: 'idle', phase: 4, latest: latestBackupDir() });
      return;
    }
    if (req.method === 'POST' && url === '/run') {
      send(res, 200, await runBackup());
      return;
    }
    if (req.method === 'POST' && url === '/restore-drill') {
      send(res, 200, await restoreDrill());
      return;
    }
    send(res, 404, { error: 'not found' });
  } catch (err) {
    send(res, 500, { error: err.message, detail: err.detail || null });
  }
});

server.listen(port, '0.0.0.0', () => {
  process.stdout.write(`backup listening on ${port}\n`);
});
