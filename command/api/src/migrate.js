'use strict';

const fs = require('fs');
const path = require('path');

async function migrate(pool, dir) {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS public.schema_migrations (
      id text PRIMARY KEY,
      applied_at timestamptz NOT NULL DEFAULT now()
    )
  `);

  const files = fs
    .readdirSync(dir)
    .filter((name) => name.endsWith('.sql'))
    .sort();

  const applied = [];
  for (const file of files) {
    const done = await pool.query('SELECT 1 FROM public.schema_migrations WHERE id = $1', [file]);
    if (done.rowCount) continue;
    const sql = fs.readFileSync(path.join(dir, file), 'utf8');
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(sql);
      await client.query('INSERT INTO public.schema_migrations (id) VALUES ($1)', [file]);
      await client.query('COMMIT');
      applied.push(file);
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }
  return { files, applied };
}

async function markBoot(pool) {
  await pool.query(`
    INSERT INTO ops.runtime_marker (id, boot_count)
    VALUES (1, 1)
    ON CONFLICT (id) DO UPDATE
      SET last_boot_at = now(),
          boot_count = ops.runtime_marker.boot_count + 1
  `);
}

module.exports = { migrate, markBoot };
