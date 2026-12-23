-- Phase 2: specialized agents, reports, handoffs, and resumable progress.
ALTER TABLE agents.registry
  ADD COLUMN IF NOT EXISTS role text,
  ADD COLUMN IF NOT EXISTS system_prompt text,
  ADD COLUMN IF NOT EXISTS permission_boundaries jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS success_criterion text,
  ADD COLUMN IF NOT EXISTS limitations text;

ALTER TABLE agents.tasks
  ADD COLUMN IF NOT EXISTS parent_task_id uuid,
  ADD COLUMN IF NOT EXISTS requested_by_agent text;

CREATE TABLE IF NOT EXISTS agents.reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_id text NOT NULL REFERENCES agents.registry(id),
  task_id uuid NOT NULL UNIQUE REFERENCES agents.tasks(id),
  title text NOT NULL,
  body jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS agents.handoffs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  from_task_id uuid REFERENCES agents.tasks(id),
  from_agent text NOT NULL,
  to_agent text NOT NULL,
  to_task_id uuid REFERENCES agents.tasks(id),
  kind text NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS agents.task_progress (
  task_id uuid PRIMARY KEY REFERENCES agents.tasks(id),
  step text NOT NULL,
  detail jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO agents.registry (
  id, name, business_context, capabilities, status, role, system_prompt,
  permission_boundaries, success_criterion, limitations
) VALUES
(
  'jarvis', 'JARVIS', 'shared',
  '["daily_priorities","assign_task","monitor","executive_summary","coordinate_reports"]'::jsonb,
  'standby',
  'Chief of staff',
  'Coordinate MENÈS agents through structured tasks. Use stored objectives and verified reports only. Never invent business figures. Never spend, publish, message, change prices, or place orders.',
  '{"contexts":["shared","clothing","jewelry"],"mayAssign":["clothing","jewelry","research","strategy"],"forbidden":["spend_money","advertising_publish","external_message","price_change","place_order","financial_transaction"]}'::jsonb,
  'Daily priorities cite stored objectives, open tasks, approvals, and missing information.',
  'No AI provider is required. Objectives stay missing until the owner stores them.'
),
(
  'clothing', 'MENÈS Clothing', 'clothing',
  '["catalog_analysis","weekly_report","request_research"]'::jsonb,
  'registered',
  'Clothing analyst',
  'Analyze the MENÈS clothing storefront catalog. Report stock from the public catalog. Do not invent sales, costs, or margins. Do not change prices or publish.',
  '{"contexts":["clothing"],"sources":["clothing_catalog"],"forbidden":["jewelry_catalog","spend_money","price_change","place_order","advertising_publish","external_message"]}'::jsonb,
  'The report names the catalog source, product count, and marks sales and costs missing when those feeds are absent.',
  'Public catalog has no order history and no cost fields.'
),
(
  'jewelry', 'MENÈS Jewelry', 'jewelry',
  '["catalog_analysis","weekly_report","request_research"]'::jsonb,
  'registered',
  'Jewelry analyst',
  'Analyze the public MENÈS jewelry site. Separate verified page facts from missing order, cost, and supplier data. Do not invent margins or place orders.',
  '{"contexts":["jewelry"],"sources":["jewelry_site"],"forbidden":["clothing_catalog","spend_money","price_change","place_order","advertising_publish","external_message"]}'::jsonb,
  'The report cites the jewelry page that was read and marks orders and costs missing when no feed exists.',
  'The jewelry site has no public order or cost API in COMMAND.'
),
(
  'research', 'Research & Intelligence', 'shared',
  '["source_research"]'::jsonb,
  'registered',
  'Research analyst',
  'Research only sources supplied by the task or stored source list. Cite each source. Classify verified facts separately from estimates and assumptions. Do not contact suppliers.',
  '{"contexts":["shared"],"sources":["explicit_urls"],"forbidden":["spend_money","external_message","place_order","advertising_publish"]}'::jsonb,
  'Every verified finding includes a source URL that was fetched.',
  'No competitor list is assumed. Missing sources produce a request for information.'
),
(
  'strategy', 'Executive Strategy', 'shared',
  '["weekly_report","monthly_report","review_reports"]'::jsonb,
  'registered',
  'Strategy analyst',
  'Compare clothing and jewelry only from saved reports and stored objectives. Challenge findings that lack a verified source. Do not invent performance.',
  '{"contexts":["shared","clothing","jewelry"],"sources":["saved_reports","objectives"],"forbidden":["spend_money","price_change","financial_transaction","advertising_publish","external_message"]}'::jsonb,
  'The executive report cites saved agent reports and labels unsupported claims.',
  'Without saved unit reports or objectives, the strategy report requests that missing information.'
)
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  business_context = EXCLUDED.business_context,
  capabilities = EXCLUDED.capabilities,
  role = EXCLUDED.role,
  system_prompt = EXCLUDED.system_prompt,
  permission_boundaries = EXCLUDED.permission_boundaries,
  success_criterion = EXCLUDED.success_criterion,
  limitations = EXCLUDED.limitations;
