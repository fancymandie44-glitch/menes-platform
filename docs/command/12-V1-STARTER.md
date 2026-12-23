# V1 starter mapped onto COMMAND

The uploaded starter is a smaller foundation: FastAPI, Next.js, JWT login, agent registry, queued tasks, and approvals. COMMAND already had a stronger local runtime, so the starter was not copied in as a second application.

## Already stronger in COMMAND

- Argon2id login, HttpOnly sessions, rate limiting, TOTP, and password reset.
- Private Postgres, Redis worker, scheduler, backups, HTTPS-ready Caddy, and PWA.
- Real agent execution with sourced reports, retries, and emergency stop.
- Sensitive actions wait for approval and are not executed.

## Completed from the starter

- Owner can register an agent.
- Tasks can carry a title, description, and business unit (`clothing`, `jewelry`, `shared`).
- A titled task without a specialist type is stored as a brief. No result is invented.
- Approvals can be created directly with a business unit and payload, then approved or rejected.
- The Command Center shows agent count, task count, recent tasks, intelligence reports, the COMMAND ledger journal, the real scheduler calendar, and settings.

## Left unconnected on purpose

- Marketing Factory and Advertising stay closed. No campaign or publication is simulated.
- Financial Intelligence shows only the COMMAND journal. Compta+ and Ledger Maison are not duplicated.
- No external calendar is connected.
- The starter default admin password is not used. The owner login remains `mucci514`, with the password only in gitignored secrets.
