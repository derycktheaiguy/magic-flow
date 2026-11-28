# Magic Flow

CRM and project management for general contractors. Start with `CLAUDE.md`, then `docs/ROADMAP.md`.

## Local development

Needs Node 22+ and Docker.

```bash
npm install
cp .env.example .env        # then set the passwords and ENCRYPTION_MASTER_KEY
npm run db:up               # Postgres 16 + pgvector on 127.0.0.1:5433
npm run db:migrate
npm run dev                 # http://localhost:3210, first visit runs setup
npm test                    # tenant isolation, theme contrast, license, manifest
```

The app connects as `magicflow_app`, a role that cannot bypass Row-Level Security. Migrations and tests use the owner URL (`DATABASE_ADMIN_URL`).

## Quality gate

Every push and pull request runs the same checks, and `main` requires them to pass:

- `npm run typecheck`
- `npm run lint`
- `npm test` against a throwaway Postgres database
- `npm run build`
- a tracked-file secret scan, `npm audit --omit=dev --audit-level=high`, and Semgrep

The pre-push hook runs typecheck, lint and tests locally (`SKIP_QUALITY_GATE=1` bypasses it for an emergency). The agent's full gate adds the build, audit, secret and dangerous-pattern scan before a change is called production ready.

## Licenses (vendor only)

```bash
npm run license:keygen      # once; private key goes to ~/.config/magic-flow-vendor/
npm run license:issue -- --licensee "Acme Roofing LLC" --edition standard --months 12 > acme.license.json
```

Back up the private key. Losing it means you cannot issue licenses that existing installs accept.
