# AI Workforce — Phase 2

The five agents run through the Phase 1 task queue. They save a structured report, keep progress, and retry recoverable source failures. They do not call a paid model. No AI provider is configured, so the work is source-backed analysis rather than generated claims.

## Agents

| Agent | Role | Authorized context | Success criterion |
| --- | --- | --- | --- |
| `jarvis` | Chief of staff | Shared objectives, task state, saved reports | Priorities cite objectives, open work, approvals, and missing information |
| `clothing` | Clothing analyst | Public clothing catalog only | Report names the catalog source and marks sales and costs missing when absent |
| `jewelry` | Jewelry analyst | Public jewelry page only | Report cites the page read and marks orders and costs missing |
| `research` | Research analyst | URLs supplied by the task or `shared/research_sources` | Every verified finding has a fetched source |
| `strategy` | Strategy analyst | Saved reports and stored objectives | Executive report cites saved reports and flags unsupported claims |

## Limits

- The public clothing catalog has products, prices, and stock. It does not expose orders or costs.
- The jewelry custom domain may be unreachable. The worker then reads the published Netlify site and records that fallback.
- Research does not invent competitors or trends.
- Sensitive actions (`price_change`, `place_order`, `spend_money`, `advertising_publish`, `external_message`, `financial_transaction`, `irreversible_change`) wait for owner approval and are still not executed.
- Compta+ is not duplicated. No music module is included.

## Collaboration

JARVIS assigns child tasks with an idempotency key. Clothing and jewelry may hand a research request to the research agent. Strategy reviews saved reports. Agents do not hold free-form conversations.

## Schedule

The scheduler queues JARVIS daily priorities once per UTC day. On Monday it also queues the weekly clothing, jewelry, and strategy reports. Duplicate keys are ignored.
