'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

function objectsDir(fileRoot) {
  const dir = path.join(fileRoot, 'objects');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

async function saveFile(pool, fileRoot, userId, { name, contentBase64 }) {
  const safeName = String(name || '').trim().slice(0, 180);
  if (!safeName) {
    const error = new Error('Nom de fichier requis.');
    error.status = 400;
    throw error;
  }
  const buf = Buffer.from(String(contentBase64 || ''), 'base64');
  if (!buf.length) {
    const error = new Error('Fichier vide.');
    error.status = 400;
    throw error;
  }
  if (buf.length > 2 * 1024 * 1024) {
    const error = new Error('Fichier trop volumineux (max 2 Mo).');
    error.status = 413;
    throw error;
  }
  const sha256 = crypto.createHash('sha256').update(buf).digest('hex');
  const inserted = await pool.query(
    `INSERT INTO files.objects (name, sha256, size_bytes, stored_path, created_by)
     VALUES ($1, $2, $3, '', $4)
     RETURNING id`,
    [safeName, sha256, buf.length, userId]
  );
  const id = inserted.rows[0].id;
  const storedPath = path.join(objectsDir(fileRoot), id);
  fs.writeFileSync(storedPath, buf);
  await pool.query('UPDATE files.objects SET stored_path = $2 WHERE id = $1', [id, storedPath]);
  return { id, name: safeName, sha256, sizeBytes: buf.length };
}

async function listFiles(pool) {
  const result = await pool.query(
    `SELECT id, name, sha256, size_bytes, created_at
       FROM files.objects
      ORDER BY created_at DESC
      LIMIT 50`
  );
  return result.rows;
}

async function readFile(pool, id) {
  const result = await pool.query(
    'SELECT id, name, sha256, size_bytes, stored_path FROM files.objects WHERE id = $1',
    [id]
  );
  const row = result.rows[0];
  if (!row || !fs.existsSync(row.stored_path)) {
    const error = new Error('Fichier introuvable.');
    error.status = 404;
    throw error;
  }
  return { ...row, bytes: fs.readFileSync(row.stored_path) };
}

async function listBackups(pool) {
  const result = await pool.query(
    `SELECT id, kind, path, sha256, size_bytes, status, detail, created_at, finished_at
       FROM files.backups
      ORDER BY created_at DESC
      LIMIT 20`
  );
  return result.rows;
}

module.exports = { saveFile, listFiles, readFile, listBackups };
