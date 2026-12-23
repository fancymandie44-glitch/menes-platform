-- V1 starter records on the existing COMMAND schema: titled tasks, business units, agent registration.
ALTER TABLE agents.tasks
  ADD COLUMN IF NOT EXISTS title text,
  ADD COLUMN IF NOT EXISTS description text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS business_unit text NOT NULL DEFAULT 'shared';

ALTER TABLE ops.approvals
  ADD COLUMN IF NOT EXISTS business_unit text NOT NULL DEFAULT 'shared';

ALTER TABLE audit.events
  ADD COLUMN IF NOT EXISTS entity_type text,
  ADD COLUMN IF NOT EXISTS entity_id text;

INSERT INTO auth.role_permissions (role, permission) VALUES
  ('owner', 'agents.register')
ON CONFLICT DO NOTHING;
