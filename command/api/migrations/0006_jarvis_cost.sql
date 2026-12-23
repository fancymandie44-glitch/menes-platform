-- Phases 5-6: AI choice, usage, cost counters, alerts.
CREATE SCHEMA IF NOT EXISTS jarvis;
CREATE SCHEMA IF NOT EXISTS cost;
CREATE SCHEMA IF NOT EXISTS ops;

CREATE TABLE IF NOT EXISTS jarvis.settings (
  id smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  provider text NOT NULL DEFAULT 'none',
  model text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO jarvis.settings (id, provider)
VALUES (1, 'none')
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS jarvis.usage (
  id bigserial PRIMARY KEY,
  at timestamptz NOT NULL DEFAULT now(),
  provider text NOT NULL,
  model text,
  prompt_chars integer NOT NULL DEFAULT 0,
  usd numeric(12, 4) NOT NULL DEFAULT 0,
  blocked boolean NOT NULL DEFAULT false,
  detail jsonb NOT NULL DEFAULT '{}'::jsonb
);

CREATE TABLE IF NOT EXISTS cost.limits (
  id smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  monthly_usd_cap numeric(12, 2) NOT NULL DEFAULT 25,
  alert_ratio numeric(4, 2) NOT NULL DEFAULT 0.80,
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO cost.limits (id, monthly_usd_cap, alert_ratio)
VALUES (1, 25, 0.80)
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS cost.samples (
  id bigserial PRIMARY KEY,
  at timestamptz NOT NULL DEFAULT now(),
  disk_used_ratio numeric(6, 4),
  ai_month_usd numeric(12, 4) NOT NULL DEFAULT 0,
  hosting_month_usd numeric(12, 4) NOT NULL DEFAULT 0,
  detail jsonb NOT NULL DEFAULT '{}'::jsonb
);

CREATE TABLE IF NOT EXISTS ops.alerts (
  id bigserial PRIMARY KEY,
  at timestamptz NOT NULL DEFAULT now(),
  kind text NOT NULL,
  level text NOT NULL,
  message text NOT NULL,
  detail jsonb NOT NULL DEFAULT '{}'::jsonb,
  acknowledged_at timestamptz
);

CREATE INDEX IF NOT EXISTS ops_alerts_at_idx ON ops.alerts (at DESC);
