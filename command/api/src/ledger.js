'use strict';

async function listLedger(pool) {
  const accounts = await pool.query('SELECT id, name, kind, currency FROM ledger.accounts ORDER BY name');
  const entries = await pool.query(
    `SELECT id, account_id, to_char(booked_on, 'YYYY-MM-DD') AS booked_on, label, cents, created_at
       FROM ledger.entries
      ORDER BY booked_on DESC, created_at DESC
      LIMIT 50`
  );
  const total = await pool.query('SELECT COALESCE(SUM(cents), 0)::int AS cents FROM ledger.entries');
  return {
    accounts: accounts.rows,
    entries: entries.rows,
    totalCents: total.rows[0].cents,
    source: 'command-postgres',
    windowsLedgerUntouched: true,
  };
}

async function addEntry(pool, userId, body) {
  const label = String(body.label || '').trim().slice(0, 180);
  const accountId = String(body.accountId || 'cash');
  const bookedOn = String(body.bookedOn || '').trim();
  const cents = Number(body.cents);
  if (!label || !/^\d{4}-\d{2}-\d{2}$/.test(bookedOn) || !Number.isInteger(cents)) {
    const error = new Error('Écriture invalide. Montant en cents entiers, date AAAA-MM-JJ.');
    error.status = 400;
    throw error;
  }
  const inserted = await pool.query(
    `INSERT INTO ledger.entries (account_id, booked_on, label, cents, created_by)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING id, account_id, to_char(booked_on, 'YYYY-MM-DD') AS booked_on, label, cents, created_at`,
    [accountId, bookedOn, label, cents, userId]
  );
  return inserted.rows[0];
}

module.exports = { listLedger, addEntry };
