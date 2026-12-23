-- Phase 7: local COMMAND ledger journal. Amounts are integer cents.
CREATE SCHEMA IF NOT EXISTS ledger;

CREATE TABLE IF NOT EXISTS ledger.accounts (
  id text PRIMARY KEY,
  name text NOT NULL,
  kind text NOT NULL,
  currency text NOT NULL DEFAULT 'CAD',
  created_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO ledger.accounts (id, name, kind, currency)
VALUES ('cash', 'Caisse', 'cash', 'CAD')
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS ledger.entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id text NOT NULL REFERENCES ledger.accounts(id),
  booked_on date NOT NULL,
  label text NOT NULL,
  cents integer NOT NULL,
  created_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS ledger_entries_booked_idx ON ledger.entries (booked_on DESC, created_at DESC);
