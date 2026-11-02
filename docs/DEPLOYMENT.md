# Deployment

One codebase, three delivery modes. The app does not change between them. Only configuration and the data platform behind it change.

Every client gets their own single-tenant install. The client owns and pays for the hosting account (cloud) or the hardware (self-hosted), and brings their own provider keys. The vendor runs no shared infrastructure. Setup can be sold as a service: the vendor provisions the install inside the client's own accounts.

## Mode 1: Cloud (client-owned account)

For clients who want a hosted product with nothing to run on site. All accounts below are in the client's name and on the client's card.

- App hosting: Vercel (Next.js native) or any Node host.
- Data: Supabase project (Postgres, Auth, Storage, Realtime, RLS).
- Documents: Supabase Storage bucket per environment.
- Worker: a background process (a small always-on container or a scheduled runner) pulling the Postgres queue.
- Secrets: Vercel or host secret manager holds the encryption master key and service keys.

Provisioning order:
1. Create the Supabase project, enable `pgvector`.
2. Run Drizzle migrations against it (schema plus RLS policies).
3. Configure Auth and storage buckets.
4. Deploy the Next.js app with env vars set.
5. Start the worker.

## Mode 2: Self-hosted (Docker, cross-platform)

For clients who want it on their own box, and for the air-gapped local goal. One `docker-compose.yml` brings up the whole stack. This is Linux-native and runs clean on the LMDE development machine.

Services:
- `app`: the Next.js server.
- `worker`: the background job runner.
- `db`: PostgreSQL 16 with `pgvector`.
- `storage`: SeaweedFS (S3-compatible) for documents. MinIO stopped publishing free images in October 2025.
- `ollama` (optional): local model serving for fully offline AI.

Compose sketch:
```yaml
services:
  db:
    image: pgvector/pgvector:pg16
    environment:
      POSTGRES_PASSWORD: ${DB_PASSWORD}
    volumes: ["dbdata:/var/lib/postgresql/data"]
  storage:
    image: minio/minio
    command: server /data --console-address ":9001"
    environment:
      MINIO_ROOT_USER: ${MINIO_USER}
      MINIO_ROOT_PASSWORD: ${MINIO_PASSWORD}
    volumes: ["minio:/data"]
  app:
    build: .
    env_file: .env
    depends_on: [db, storage]
    ports: ["3000:3000"]
  worker:
    build: .
    command: node workers/index.js
    env_file: .env
    depends_on: [db, storage]
  ollama:
    image: ollama/ollama
    profiles: ["local-ai"]
    volumes: ["ollama:/root/.ollama"]
volumes: { dbdata: {}, minio: {}, ollama: {} }
```

Self-hosted auth: use a self-hostable auth path so the app does not depend on Supabase's hosted Auth. Either run the Supabase stack locally, or use an auth library that issues the same session shape the app expects. The app reads one session interface either way.

Install flow for a client: run the one-command installer, which generates `.env` with strong random secrets, starts the stack, and runs migrations. Then open the app; the first-run wizard creates the organization and owner, loads the license file, takes the AI key, and sets the theme. No hand-editing config files.

## Licensing

- Each sale issues a signed license file (vendor private key signs, app verifies with the embedded public key). It names the licensee, edition, and update-entitlement end date.
- The app verifies the license at startup and in Settings > License and updates. An expired update entitlement never locks the client out of their data or the version they own. It only stops new updates.
- No phone-home is required to run. The updater checks the vendor's release feed only when the client checks for updates.
- Commercial terms: one-time license includes the current version and 12 months of updates; an optional yearly plan renews updates and support. Add-ons (setup, branding, voice agent setup, custom extensions) are sold separately.

## Updates

One command for Docker (`magic-flow update`) and one button in Settings for cloud installs. The updater:
1. Takes a full backup (database dump plus storage manifest).
2. Pulls the new release and verifies its signature.
3. Runs forward-only migrations.
4. Runs every installed extension's tests (see EXTENSIONS). Failing extensions are disabled and the owner is notified; the core update proceeds.
5. Runs a health check. If the core fails, it restores the backup and reports why.

## Backups

- Scheduled database and document backups, configured in Settings > System, to a local path or an S3-compatible destination the client controls.
- Full backup export (CSV plus documents) is available in Settings > Data for portability.

## Mode 3: Mobile (PWA)

No separate app to build or submit to stores for v1. The Next.js app ships a PWA manifest and a service worker. On a phone, the user taps "Add to Home Screen" and gets a full-screen installed experience with offline shell, push-capable later, camera access for job-site photos, and voice-fill through the browser speech engine. This covers the field-crew use case at a fraction of native cost. A true native wrapper can come later if a client demands app-store presence.

## Theme system and white-label

Theming is CSS variable tokens, not hard-coded colors. Define a token set (background, surface, foreground, primary, accent, border, and state colors) and provide seven theme maps: blue (default), mint green, light purple, brown, red, gunmetal gray, and dark. Gunmetal gray and dark are the dark-surface themes; the others are light-surface themes with that color as the primary. The active theme is chosen by `organizations.default_theme` and can be overridden per user by `profiles.theme_override`. White-label brand (name, logo, primary and accent hex) comes from the organization row and layers on top of the chosen theme. Because every component reads tokens, switching a theme or rebranding a tenant never touches component code. All seven themes must meet contrast standards in both normal and daylight-on-phone conditions.

## Environment variables

```
# Core
DATABASE_URL=
APP_URL=

# Auth (cloud: Supabase; local: self-hosted equivalent)
AUTH_PROVIDER=supabase|local
SUPABASE_URL=
SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=

# Storage (S3-compatible)
STORAGE_ENDPOINT=
STORAGE_BUCKET=
STORAGE_ACCESS_KEY=
STORAGE_SECRET_KEY=

# Encryption (master key for BYOK and token encryption)
ENCRYPTION_MASTER_KEY=

# External provider keys (AI, voice/telephony, email, SMS) are BYOK:
# each organization enters its own in the app, stored encrypted in the database.
# They do not belong in environment variables.
# The only exception is a single-tenant self-host that wants a platform default;
# such a default may be set in env and is used only when an org has set none.
```

## Adding a new provider later

Every external capability is an adapter behind an interface (see AI_FEATURES, Provider strategy). To add a provider: write one adapter that satisfies the interface, register it by name, and expose its config fields in the provider settings UI. No migration unless the provider needs new stored fields, no feature-code change. This is how Magic Flow stays future-proof as new AI, voice, email, and SMS vendors appear.

## Security hardening checklist

Run this before any client install.
- RLS enabled and policy present on every business table, verified by test.
- Tenant isolation test passes: a user in org A cannot read or write org B rows.
- BYOK keys and OAuth tokens encrypted at rest, never logged, never sent to the client.
- Encryption master key sourced from a secret manager (cloud) or protected `.env` (local), never committed.
- All document access goes through signed URLs scoped to the tenant, never public buckets.
- Auth sessions use secure, http-only cookies.
- Input validation on every API route. Rate limiting on public endpoints (chatbot intake, auth).
- Audit log writes on sensitive actions (role changes, exports, deletes, provider config changes).
- Dependencies pinned and scanned. Secrets scanning in CI.
- HTTPS enforced. Security headers set (CSP, HSTS, no sniff, frame options).
- Extension sandbox limits enforced (memory, CPU time, no network, no filesystem); extension permission grants audited.
- Backups scheduled and one test restore performed before handover.
- License file installed and verified.
