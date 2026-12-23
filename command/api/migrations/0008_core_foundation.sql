-- Central core foundation: permissions, agents, memory, approvals, emergency stop.
CREATE SCHEMA IF NOT EXISTS agents;

CREATE TABLE IF NOT EXISTS auth.role_permissions (
  role text NOT NULL,
  permission text NOT NULL,
  PRIMARY KEY (role, permission)
);

INSERT INTO auth.role_permissions (role, permission) VALUES
  ('owner', 'command.read'),
  ('owner', 'agents.task'),
  ('owner', 'approvals.decide'),
  ('owner', 'control.stop'),
  ('owner', 'memory.write'),
  ('operator', 'command.read'),
  ('operator', 'agents.task'),
  ('operator', 'memory.write'),
  ('readonly', 'command.read'),
  ('agent', 'command.read')
ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS agents.registry (
  id text PRIMARY KEY,
  name text NOT NULL,
  business_context text NOT NULL CHECK (business_context IN ('shared', 'clothing', 'jewelry')),
  capabilities jsonb NOT NULL DEFAULT '[]'::jsonb,
  status text NOT NULL DEFAULT 'registered',
  created_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO agents.registry (id, name, business_context, capabilities, status) VALUES
  ('jarvis', 'JARVIS', 'shared', '["conversation","memory.read"]'::jsonb, 'standby'),
  ('shop-reader', 'Boutique lecture', 'clothing', '["shop.read"]'::jsonb, 'registered'),
  ('ops-monitor', 'Ops', 'shared', '["health.read","alerts.read"]'::jsonb, 'registered'),
  ('ledger-journal', 'Journal COMMAND', 'shared', '["ledger.read","ledger.write"]'::jsonb, 'registered')
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS agents.tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_id text NOT NULL REFERENCES agents.registry(id),
  type text NOT NULL,
  idempotency_key text UNIQUE NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL CHECK (status IN ('queued', 'running', 'done', 'failed', 'awaiting_approval', 'rejected', 'stopped')),
  attempts integer NOT NULL DEFAULT 0,
  max_attempts integer NOT NULL DEFAULT 3,
  approval_id uuid,
  result jsonb,
  last_error text,
  locked_by text,
  locked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz
);

CREATE INDEX IF NOT EXISTS agents_tasks_status_idx ON agents.tasks (status, created_at);

CREATE TABLE IF NOT EXISTS agents.action_log (
  id bigserial PRIMARY KEY,
  at timestamptz NOT NULL DEFAULT now(),
  agent_id text,
  task_id uuid,
  action text NOT NULL,
  result text NOT NULL,
  detail jsonb NOT NULL DEFAULT '{}'::jsonb
);

CREATE TABLE IF NOT EXISTS ops.approvals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  action_type text NOT NULL,
  summary text NOT NULL,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL CHECK (status IN ('pending', 'approved', 'rejected', 'cancelled')),
  task_id uuid,
  requested_by uuid REFERENCES auth.users(id),
  decided_by uuid REFERENCES auth.users(id),
  decision_note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  decided_at timestamptz
);

CREATE INDEX IF NOT EXISTS ops_approvals_status_idx ON ops.approvals (status, created_at DESC);

CREATE TABLE IF NOT EXISTS ops.control (
  id smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  emergency_stop boolean NOT NULL DEFAULT false,
  reason text,
  stopped_by uuid REFERENCES auth.users(id),
  stopped_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO ops.control (id, emergency_stop)
VALUES (1, false)
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS ops.notifications (
  id bigserial PRIMARY KEY,
  at timestamptz NOT NULL DEFAULT now(),
  kind text NOT NULL,
  message text NOT NULL,
  detail jsonb NOT NULL DEFAULT '{}'::jsonb,
  read_at timestamptz
);

CREATE TABLE IF NOT EXISTS jarvis.conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_context text NOT NULL CHECK (business_context IN ('shared', 'clothing', 'jewelry')),
  title text NOT NULL,
  created_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS jarvis.messages (
  id bigserial PRIMARY KEY,
  conversation_id uuid NOT NULL REFERENCES jarvis.conversations(id),
  role text NOT NULL CHECK (role IN ('user', 'assistant', 'system')),
  content text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS jarvis.memory (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_context text NOT NULL CHECK (business_context IN ('shared', 'clothing', 'jewelry')),
  memory_key text NOT NULL,
  content text NOT NULL,
  demo boolean NOT NULL DEFAULT false,
  created_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (business_context, memory_key)
);
