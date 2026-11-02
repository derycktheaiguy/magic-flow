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

## Licenses (vendor only)

```bash
npm run license:keygen      # once; private key goes to ~/.config/magic-flow-vendor/
npm run license:issue -- --licensee "Acme Roofing LLC" --edition standard --months 12 > acme.license.json
```

Back up the private key. Losing it means you cannot issue licenses that existing installs accept.
