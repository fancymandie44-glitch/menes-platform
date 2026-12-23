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

function normalizeLogin(value) {
  return String(value || '').trim().toLowerCase();
}

async function findUserByLogin(pool, login) {
  const key = normalizeLogin(login);
  if (!key) return null;
  const found = await pool.query(
    `SELECT id, username, email, password_hash, role, totp_secret, totp_enabled, disabled_at
       FROM auth.users
      WHERE username = $1 OR lower(email) = $1
      LIMIT 1`,
    [key]
  );
  return found.rows[0] || null;
}

async function seedOwner(pool, username, email, password) {
  const ownerName = normalizeLogin(username);
  const ownerEmail = normalizeLogin(email);
  const existing = await pool.query(
    `SELECT id, username, email, password_hash
       FROM auth.users
      WHERE role = 'owner' OR username = $1 OR lower(email) = $2
      ORDER BY created_at ASC
      LIMIT 1`,
    [ownerName, ownerEmail]
  );
  if (!existing.rowCount) {
    const passwordHash = await hashPassword(password);
    await pool.query(
      'INSERT INTO auth.users (username, email, password_hash, role) VALUES ($1, $2, $3, $4)',
      [ownerName, ownerEmail || null, passwordHash, 'owner']
    );
    await audit(pool, ownerName, 'owner.seed', 'ok', { role: 'owner' });
    return true;
  }

  const row = existing.rows[0];
  const passwordMatches = await verifyPassword(password, row.password_hash);
  const passwordHash = passwordMatches ? row.password_hash : await hashPassword(password);
  await pool.query(
    `UPDATE auth.users
        SET username = $1,
            email = $2,
            password_hash = $3,
            role = 'owner',
            disabled_at = NULL
      WHERE id = $4`,
    [ownerName, ownerEmail || null, passwordHash, row.id]
  );
  if (row.username !== ownerName || row.email !== ownerEmail || !passwordMatches) {
    await audit(pool, ownerName, 'owner.sync', 'ok', { renamedFrom: row.username });
  }
  return false;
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
            u.id, u.username, u.email, u.role, u.totp_enabled, u.disabled_at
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
    email: row.email || null,
    role: row.role,
    totpEnabled: !!row.totp_enabled,
    sessionId: row.session_id,
  };
}

async function login(pool, redis, sessionSecret, req, body) {
  const username = normalizeLogin(body.username);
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

  const user = await findUserByLogin(pool, username);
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
      email: user.email || null,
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

function resetFilePath() {
  return process.env.OWNER_SECRETS_DIR
    ? `${process.env.OWNER_SECRETS_DIR.replace(/\/$/, '')}/password_reset.txt`
    : '';
}

function ownerPasswordPath() {
  return process.env.OWNER_SECRETS_DIR
    ? `${process.env.OWNER_SECRETS_DIR.replace(/\/$/, '')}/owner_password`
    : '';
}

function writeOwnerSecret(file, contents) {
  const fs = require('fs');
  const path = require('path');
  if (!file) {
    const error = new Error('Le dossier secrets du propriétaire est indisponible.');
    error.status = 503;
    throw error;
  }
  fs.writeFileSync(file, `${contents}\n`, { mode: 0o600 });
  try {
    const dir = fs.statSync(path.dirname(file));
    fs.chownSync(file, dir.uid, dir.gid);
    fs.chmodSync(file, 0o600);
  } catch (_) {
    // The reset already succeeded if the file was written.
  }
}

async function requestPasswordReset(pool, redis, sessionSecret, req, body) {
  const login = normalizeLogin(body.username);
  const ip = clientIp(req);
  const limitKey = `command:reset:${ip}:${login || '-'}`;
  let fails = 0;
  try {
    fails = Number(await redisCmd(redis, ['GET', limitKey])) || 0;
  } catch (err) {
    const error = new Error('rate limiter unavailable');
    error.status = 503;
    throw error;
  }
  if (fails >= LOGIN_MAX_FAILS) {
    const error = new Error('Trop de tentatives. Réessayez plus tard.');
    error.status = 429;
    throw error;
  }
  await rateLimit(redis, limitKey);

  const generic = {
    ok: true,
    message:
      'Si le compte existe, un code de réinitialisation a été écrit sur le PC dans command/secrets/password_reset.txt. Il expire dans 30 minutes.',
  };

  const user = await findUserByLogin(pool, login);
  if (!user || user.disabled_at) {
    await audit(pool, login || null, 'password.forgot', 'ignored', { ip });
    return generic;
  }

  const code = String(crypto.randomInt(0, 100000000)).padStart(8, '0');
  const tokenHash = hashToken(code, sessionSecret);
  const expires = new Date(Date.now() + 30 * 60 * 1000);
  await pool.query(
    'UPDATE auth.password_resets SET used_at = now() WHERE user_id = $1 AND used_at IS NULL',
    [user.id]
  );
  await pool.query(
    `INSERT INTO auth.password_resets (user_id, token_hash, expires_at)
     VALUES ($1, $2, $3)`,
    [user.id, tokenHash, expires]
  );
  writeOwnerSecret(
    resetFilePath(),
    [
      'MENES COMMAND password reset',
      `username=${user.username}`,
      `code=${code}`,
      `expires=${expires.toISOString()}`,
    ].join('\n')
  );
  await audit(pool, user.username, 'password.forgot', 'ok', { ip });
  return generic;
}

async function resetPassword(pool, redis, sessionSecret, req, body) {
  const login = normalizeLogin(body.username);
  const code = String(body.code || '').trim();
  const password = String(body.password || '');
  const ip = clientIp(req);
  const limitKey = `command:reset-apply:${ip}:${login || '-'}`;

  if (password.length < 8) {
    const error = new Error('Le nouveau mot de passe doit contenir au moins 8 caractères.');
    error.status = 400;
    throw error;
  }

  let fails = 0;
  try {
    fails = Number(await redisCmd(redis, ['GET', limitKey])) || 0;
  } catch (err) {
    const error = new Error('rate limiter unavailable');
    error.status = 503;
    throw error;
  }
  if (fails >= LOGIN_MAX_FAILS) {
    const error = new Error('Trop de tentatives. Réessayez plus tard.');
    error.status = 429;
    throw error;
  }

  const user = await findUserByLogin(pool, login);
  const tokenHash = hashToken(code, sessionSecret);
  const found = user
    ? await pool.query(
        `SELECT id FROM auth.password_resets
          WHERE user_id = $1 AND token_hash = $2 AND used_at IS NULL AND expires_at > now()
          ORDER BY created_at DESC
          LIMIT 1`,
        [user.id, tokenHash]
      )
    : { rowCount: 0, rows: [] };

  if (!user || user.disabled_at || !found.rowCount) {
    await rateLimit(redis, limitKey);
    await audit(pool, login || null, 'password.reset', 'denied', { ip });
    const error = new Error('Code de réinitialisation invalide ou expiré.');
    error.status = 401;
    throw error;
  }

  const passwordHash = await hashPassword(password);
  await pool.query('UPDATE auth.users SET password_hash = $1 WHERE id = $2', [passwordHash, user.id]);
  await pool.query('UPDATE auth.password_resets SET used_at = now() WHERE id = $1', [found.rows[0].id]);
  await pool.query(
    'UPDATE auth.sessions SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL',
    [user.id]
  );
  writeOwnerSecret(ownerPasswordPath(), password);
  try {
    const fs = require('fs');
    const resetFile = resetFilePath();
    if (resetFile && fs.existsSync(resetFile)) fs.unlinkSync(resetFile);
  } catch (_) {
    // Reset already succeeded in the database.
  }
  await redisCmd(redis, ['DEL', limitKey]).catch(() => {});
  await audit(pool, user.username, 'password.reset', 'ok', { ip });
  return { ok: true };
}

async function recentAudit(pool) {
  const result = await pool.query(
    `SELECT at, actor, action, result, detail
       FROM audit.events
      WHERE action IN (
        'login', 'logout', 'session.revoke', 'totp.setup', 'totp.enable',
        'owner.seed', 'owner.sync', 'password.forgot', 'password.reset'
      )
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
  requestPasswordReset,
  resetPassword,
  recentAudit,
  cookieHeader,
  clearCookieHeader,
};
