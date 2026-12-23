'use strict';

const crypto = require('crypto');
const { redisCmd } = require('./redis-cmd');
const { randomSecret, verifyTotp, otpauthUrl } = require('./totp');

const COOKIE = 'command_session';
const SESSION_DAYS = 14;
const LOGIN_WINDOW_SEC = 15 * 60;
const LOGIN_MAX_FAILS = 8;

let argonPromise;
function argon() {
  if (!argonPromise) argonPromise = import('hash-wasm');
  return argonPromise;
}

async function hashPassword(password) {
  const { argon2id } = await argon();
  return argon2id({
    password,
    salt: crypto.randomBytes(16),
    parallelism: 1,
    iterations: 2,
    memorySize: 19456,
    hashLength: 32,
    outputType: 'encoded',
  });
}

async function verifyPassword(password, hash) {
  const { argon2Verify } = await argon();
  try {
    return await argon2Verify({ password, hash });
  } catch (_) {
    return false;
  }
}

function hashToken(token, sessionSecret) {
  return crypto.createHmac('sha256', sessionSecret).update(token).digest('hex');
}

function parseCookies(header) {
  const out = {};
  String(header || '').split(';').forEach((part) => {
    const idx = part.indexOf('=');
    if (idx < 0) return;
    const key = part.slice(0, idx).trim();
    const value = part.slice(idx + 1).trim();
    if (key) out[key] = decodeURIComponent(value);
  });
  return out;
}

function clientIp(req) {
  const forwarded = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return forwarded || req.socket.remoteAddress || '';
}

function isHttps(req) {
  const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim();
  return proto === 'https';
}

function cookieHeader(token, req, maxAgeSec) {
  const parts = [
    `${COOKIE}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAgeSec}`,
  ];
  if (isHttps(req)) parts.push('Secure');
  return parts.join('; ');
}

function clearCookieHeader(req) {
  return cookieHeader('', req, 0);
}

async function audit(pool, actor, action, result, detail) {
  await pool.query(
    'INSERT INTO audit.events (actor, action, result, detail) VALUES ($1, $2, $3, $4::jsonb)',
    [actor || null, action, result, JSON.stringify(detail || {})]
  );
}

async function seedOwner(pool, username, password) {
  const existing = await pool.query('SELECT 1 FROM auth.users LIMIT 1');
  if (existing.rowCount) return false;
  const passwordHash = await hashPassword(password);
  await pool.query(
    'INSERT INTO auth.users (username, password_hash, role) VALUES ($1, $2, $3)',
    [username, passwordHash, 'owner']
  );
  await audit(pool, username, 'owner.seed', 'ok', { role: 'owner' });
  return true;
}

async function rateLimit(redis, key) {
  const count = await redisCmd(redis, ['INCR', key]);
  if (count === 1) await redisCmd(redis, ['EXPIRE', key, String(LOGIN_WINDOW_SEC)]);
  return count;
}

async function createSession(pool, user, req, sessionSecret) {
  const token = crypto.randomBytes(32).toString('base64url');
  const tokenHash = hashToken(token, sessionSecret);
  const expires = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000);
  const inserted = await pool.query(
    `INSERT INTO auth.sessions (user_id, token_hash, user_agent, ip, expires_at)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING id, expires_at`,
    [user.id, tokenHash, String(req.headers['user-agent'] || '').slice(0, 300), clientIp(req), expires]
  );
  return { token, session: inserted.rows[0] };
}

async function loadSession(pool, req, sessionSecret) {
  const token = parseCookies(req.headers.cookie)[COOKIE];
  if (!token) return null;
  const tokenHash = hashToken(token, sessionSecret);
  const result = await pool.query(
    `SELECT s.id AS session_id, s.expires_at, s.revoked_at,
            u.id, u.username, u.role, u.totp_enabled, u.disabled_at
       FROM auth.sessions s
       JOIN auth.users u ON u.id = s.user_id
      WHERE s.token_hash = $1`,
    [tokenHash]
  );
  const row = result.rows[0];
  if (!row || row.revoked_at || row.disabled_at || new Date(row.expires_at) <= new Date()) {
    return null;
  }
  await pool.query('UPDATE auth.sessions SET last_seen_at = now() WHERE id = $1', [row.session_id]);
  return row;
}

function publicUser(row) {
  return {
    id: row.id,
    username: row.username,
    role: row.role,
    totpEnabled: !!row.totp_enabled,
    sessionId: row.session_id,
  };
}

async function login(pool, redis, sessionSecret, req, body) {
  const username = String(body.username || '').trim().toLowerCase();
  const password = String(body.password || '');
  const totp = String(body.totp || '').trim();
  const ip = clientIp(req);
  const limitKey = `command:login:${ip}:${username || '-'}`;

  let fails = 0;
  try {
    fails = Number(await redisCmd(redis, ['GET', limitKey])) || 0;
  } catch (err) {
    const error = new Error('rate limiter unavailable');
    error.status = 503;
    throw error;
  }
  if (fails >= LOGIN_MAX_FAILS) {
    await audit(pool, username, 'login', 'rate_limited', { ip });
    const error = new Error('Trop de tentatives. Réessayez plus tard.');
    error.status = 429;
    throw error;
  }

  const found = await pool.query(
    'SELECT id, username, password_hash, role, totp_secret, totp_enabled, disabled_at FROM auth.users WHERE username = $1',
    [username]
  );
  const user = found.rows[0];
  const passwordOk = user ? await verifyPassword(password, user.password_hash) : false;
  if (!user || user.disabled_at || !passwordOk) {
    await rateLimit(redis, limitKey);
    await audit(pool, username, 'login', 'denied', { ip, reason: 'credentials' });
    const error = new Error('Identifiant ou mot de passe incorrect.');
    error.status = 401;
    throw error;
  }
  if (user.totp_enabled) {
    if (!verifyTotp(user.totp_secret, totp)) {
      await rateLimit(redis, limitKey);
      await audit(pool, username, 'login', 'denied', { ip, reason: 'totp' });
      const error = new Error('Code de double authentification requis ou invalide.');
      error.status = 401;
      error.totpRequired = true;
      throw error;
    }
  }

  await redisCmd(redis, ['DEL', limitKey]).catch(() => {});
  const created = await createSession(pool, user, req, sessionSecret);
  await audit(pool, user.username, 'login', 'ok', { ip, sessionId: created.session.id, role: user.role });
  return {
    token: created.token,
    user: {
      id: user.id,
      username: user.username,
      role: user.role,
      totpEnabled: !!user.totp_enabled,
      sessionId: created.session.id,
    },
  };
}

async function logout(pool, req, sessionSecret) {
  const session = await loadSession(pool, req, sessionSecret);
  if (session) {
    await pool.query('UPDATE auth.sessions SET revoked_at = now() WHERE id = $1', [session.session_id]);
    await audit(pool, session.username, 'logout', 'ok', { sessionId: session.session_id, ip: clientIp(req) });
  }
}

async function listSessions(pool, userId) {
  const result = await pool.query(
    `SELECT id, user_agent, ip, created_at, last_seen_at, expires_at, revoked_at
       FROM auth.sessions
      WHERE user_id = $1
      ORDER BY last_seen_at DESC
      LIMIT 50`,
    [userId]
  );
  return result.rows;
}

async function revokeSession(pool, actor, sessionId) {
  const result = await pool.query(
    `UPDATE auth.sessions
        SET revoked_at = now()
      WHERE id = $1 AND user_id = $2 AND revoked_at IS NULL
      RETURNING id`,
    [sessionId, actor.id]
  );
  if (!result.rowCount) {
    const error = new Error('Session introuvable.');
    error.status = 404;
    throw error;
  }
  await audit(pool, actor.username, 'session.revoke', 'ok', { sessionId });
}

async function startTotp(pool, user) {
  if (user.role !== 'owner') {
    const error = new Error('Seul le propriétaire peut activer la double authentification.');
    error.status = 403;
    throw error;
  }
  const secret = randomSecret();
  await pool.query('UPDATE auth.users SET totp_secret = $1, totp_enabled = false WHERE id = $2', [secret, user.id]);
  await audit(pool, user.username, 'totp.setup', 'ok', {});
  return { secret, otpauth: otpauthUrl(user.username, secret) };
}

async function enableTotp(pool, user, code) {
  const found = await pool.query('SELECT totp_secret FROM auth.users WHERE id = $1', [user.id]);
  const secret = found.rows[0] && found.rows[0].totp_secret;
  if (!verifyTotp(secret, code)) {
    await audit(pool, user.username, 'totp.enable', 'denied', {});
    const error = new Error('Code de double authentification invalide.');
    error.status = 401;
    throw error;
  }
  await pool.query('UPDATE auth.users SET totp_enabled = true WHERE id = $1', [user.id]);
  await audit(pool, user.username, 'totp.enable', 'ok', {});
}

async function recentAudit(pool) {
  const result = await pool.query(
    `SELECT at, actor, action, result, detail
       FROM audit.events
      WHERE action IN ('login', 'logout', 'session.revoke', 'totp.setup', 'totp.enable', 'owner.seed')
      ORDER BY at DESC
      LIMIT 30`
  );
  return result.rows;
}

module.exports = {
  COOKIE,
  SESSION_DAYS,
  seedOwner,
  login,
  logout,
  loadSession,
  publicUser,
  listSessions,
  revokeSession,
  startTotp,
  enableTotp,
  recentAudit,
  cookieHeader,
  clearCookieHeader,
};
