-- Phase 1: schemas, migration ledger, runtime marker, append-only audit stub.
CREATE SCHEMA IF NOT EXISTS ops;
CREATE SCHEMA IF NOT EXISTS audit;
CREATE SCHEMA IF NOT EXISTS auth;
CREATE SCHEMA IF NOT EXISTS jobs;
CREATE SCHEMA IF NOT EXISTS jarvis;
CREATE SCHEMA IF NOT EXISTS files;
CREATE SCHEMA IF NOT EXISTS cost;

CREATE TABLE IF NOT EXISTS public.schema_migrations (
  id text PRIMARY KEY,
  applied_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS ops.runtime_marker (
  id smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  first_boot_at timestamptz NOT NULL DEFAULT now(),
  last_boot_at timestamptz NOT NULL DEFAULT now(),
  boot_count integer NOT NULL DEFAULT 1
);

INSERT INTO ops.runtime_marker (id, boot_count)
VALUES (1, 0)
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS ops.health_sample (
  id bigserial PRIMARY KEY,
  sampled_at timestamptz NOT NULL DEFAULT now(),
  application text NOT NULL,
  ai text NOT NULL,
  agents jsonb NOT NULL
);

CREATE TABLE IF NOT EXISTS audit.events (
  id bigserial PRIMARY KEY,
  at timestamptz NOT NULL DEFAULT now(),
  actor text,
  action text NOT NULL,
  result text NOT NULL,
  detail jsonb
);

COMMENT ON SCHEMA auth IS 'Phase 2: users, roles, sessions';
COMMENT ON SCHEMA jobs IS 'Phase 3: persistent jobs with idempotency keys';
COMMENT ON SCHEMA jarvis IS 'Phase 5: conversations and model choice';
COMMENT ON SCHEMA files IS 'Phase 4: file metadata';
COMMENT ON SCHEMA cost IS 'Phase 6: hosting and AI cost counters';
