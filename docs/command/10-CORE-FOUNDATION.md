# Core foundation — Phase 1 COMMAND 2027

This layer extends the existing local COMMAND runtime. It does not replace login, jobs, files, backups, JARVIS, ledger journal, or the read-only shop adapter.

## Decisions

- Existing services stay. New tables arrive in migration `0008_core_foundation.sql`.
- Roles already exist. Permissions are now stored in `auth.role_permissions`.
- Agent registry, task status, retries, and action logs live in schema `agents`.
- Sensitive actions (`financial_transaction`, `payment`, `refund`, `advertising_publish`, `external_message`) create an approval with the exact payload. They do not run while pending.
- After approval, the worker records the decision. No payment, advertising, or messaging integration is connected, so nothing is sent externally.
- Emergency stop is stored in `ops.control`. While it is active, the worker pauses, new jobs are refused, and approvals cannot release work.
- JARVIS memory and conversations are separated by `shared`, `clothing`, and `jewelry`. Empty memory stays empty. No business figures are invented.
- Clothing opens `https://www.mymenes.com`. Jewelry opens `https://www.mymenesjewelry.com`. Both shops stay outside COMMAND.
- Compta+ accounting is not duplicated. Ledger Maison Windows stays separate. No music module is included.

## Always-on

The approved portable shape is Docker Compose, one writable Postgres, persistent volumes, HTTPS-ready Caddy, backup and restore. The owner previously refused a paid VPS. Until a host is chosen, COMMAND still runs on the PC and stops when the PC is off. The shop on Netlify stays independent of the PC.

## Tests

```bash
node command/tests/run.js
```

The runner expects the local stack on `http://127.0.0.1:8088` and reads the owner password from `command/secrets/owner_password`.
