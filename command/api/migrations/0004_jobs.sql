-- Phase 3: durable jobs with unique idempotency keys.
CREATE TABLE IF NOT EXISTS jobs.jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  type text NOT NULL,
  idempotency_key text UNIQUE NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL CHECK (status IN ('queued', 'running', 'done', 'failed')),
  attempts integer NOT NULL DEFAULT 0,
  locked_by text,
  locked_at timestamptz,
  result jsonb,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz
);

CREATE INDEX IF NOT EXISTS jobs_status_idx ON jobs.jobs (status, created_at);
CREATE INDEX IF NOT EXISTS jobs_locked_idx ON jobs.jobs (locked_at);

CREATE TABLE IF NOT EXISTS jobs.effects (
  idempotency_key text PRIMARY KEY,
  job_id uuid NOT NULL REFERENCES jobs.jobs(id),
  detail jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
