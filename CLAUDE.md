# Magic Flow: Build Constitution

This file is the source of truth for the build. Read it first and re-read it before any major change. Every other doc in `/docs` expands one part of this file.

## What we are building

Magic Flow is a CRM with project management for general contractors, with AI baked into the core. The near target is to be more functional than JobNimbus. The reach target is to approach Procore-grade depth on the project management side. It serves the general contractor who does remodels, new builds, decks, roofs, and light commercial work, not just storm restoration.

It is white-labeled and sold to clients as **single-tenant copies on a one-time license**. Every client gets their own install with their own database and storage, so no client's data ever sits next to another's. One codebase serves three delivery modes: a cloud deployment on the client's own hosting account, a self-hosted Docker install, and an installable mobile PWA on top of either.

The client pays their own hosting and brings their own provider keys (AI, email, SMS, voice, payments). The vendor (Horizon Hub Media) runs no servers for clients. The platform is the foot in the door: the license sale leads into setup, branding, custom extensions, and the yearly update plan.

AI is BYOK (bring your own key). Each organization enters its own provider API key and picks its own model. Any provider that speaks the OpenAI-compatible API is supported, plus local models through Ollama.

Magic Flow is also an **agent harness**. When an owner notices a missing feature, they ask the in-app agent, and the agent builds it as an extension (see `/docs/EXTENSIONS.md`).

## Long-term path

1. **v1, one-time license:** earns money and funding, builds the client base. (Phases 0 to 3.)
2. **Magic Flow assistant model:** fine-tune a contractor-specialized model on opt-in, anonymized feedback from v1 installs, shipped as another gateway provider. (Phase 4.)
3. **Hosted SaaS:** a multi-tenant edition next to the license, built on the RLS foundation that has been there since day one. (Phase 5.)

Decisions in v1 must not block steps 2 and 3: keep RLS and `organization_id` everywhere, keep every model behind the gateway, and capture AI feedback from Phase 2 on.

## Scope pillars

1. **CRM and contacts.** Leads, clients, past clients, companies, with full history.
2. **Project management.** Jobs, phases, tasks, scheduling, documents, change orders, reaching toward Procore-level structure over time.
3. **Lead capture.** One intake funnel fed by a website chatbot, an inbound voice AI agent, manual entry, and in-app voice-fill.
4. **Marketing and nurturing.** Touch sequences across the entire sales cycle, re-engagement campaigns for past clients, templated multi-step outreach.
5. **AI layer.** Scoring, document intelligence, stage-aware drafting, reporting, and ask-your-data chat, all provider-agnostic and BYOK.
6. **Document vault.** Per-contact and per-job uploads: blueprints, insurance paperwork, contracts, photos, and other documentation.
7. **White-label and theming.** Per-organization brand plus selectable color themes: blue (default), mint green, light purple, brown, red, gunmetal gray, and dark.
8. **Agent-built extensions.** Custom fields, record types, automations, views, and sandboxed code modules created by the in-app agent on request.
9. **Settings and data portability.** A full Settings area with CSV import and export, full backup, and every client-facing option configurable in the UI (see `/docs/SETTINGS.md`).
10. **JobNimbus parity or better.** The everyday contractor feature set in `/docs/PARITY.md` is the bar for the sellable version.

## Non-negotiable principles

1. **Security at the foundation, not bolted on.** Multi-tenant isolation is enforced at the database layer with Postgres Row-Level Security on every table. The application layer is the second line of defense, never the only one.
2. **One schema everywhere.** Cloud and local run the same PostgreSQL schema and the same queries. No per-environment data-layer forks.
3. **One storage interface everywhere.** Document uploads use an S3-compatible interface. Supabase Storage (or any S3 service) in the cloud, SeaweedFS in Docker. The upload and retrieval code is written once.
4. **Provider-agnostic everything, through adapters.** Every external capability (AI models, voice and telephony, email, SMS, calendar sync) sits behind its own adapter interface with a provider registry. No feature imports a vendor SDK directly. AI runs through one gateway that speaks the OpenAI-compatible spec. Adding a provider means writing one small adapter that satisfies the interface and registering it by name. Swapping DeepSeek for local Ollama, or ElevenLabs for Vapi, is a config change, never a code change. This is the future-proofing rule: maximize providers, lock in none.
5. **Every lead channel funnels to one intake.** Website chatbot, inbound voice agent, manual entry, and voice-fill all write to the same leads pipeline through one interface.
6. **Every outbound touch flows through one sequencing engine.** Nurture steps, re-engagement campaigns, and stage-based follow-ups share one engine, one template store, and one activity log.
7. **Ship in phases.** Do not build the whole feature list at once. Follow `/docs/ROADMAP.md` phase by phase. A phase is not done until it runs, is tested, and is secure.
8. **No secrets in code or logs.** BYOK keys are encrypted at rest and never written to logs, error output, or the client bundle.
9. **Extensions extend, never edit the core.** The agent builds extensions in the extension layer only. Core code and core tables are identical on every install so upgrades stay clean. Changes that truly need the core become reviewed change proposals for the vendor, not live edits.
10. **Every install upgrades cleanly.** Migrations are forward-only and tested against a populated database with extensions installed. The updater backs up first and rolls back on failure.
11. **RLS stays on.** Installs are single-tenant, but Row-Level Security and the `organization_id` column remain on every business table. They cover roles inside one company, multi-location contractors, and keep a hosted option open later.

## Stack (locked)

- **Language:** TypeScript end to end.
- **Framework:** Next.js 15, App Router. UI, API routes, and PWA from one codebase.
- **Database:** PostgreSQL 16 with the `pgvector` extension for retrieval.
- **Cloud data platform:** Supabase (Postgres, Auth, Storage, Realtime, Row-Level Security).
- **Local data platform:** Postgres + SeaweedFS (S3-compatible storage) + a self-hosted auth path, orchestrated by Docker Compose.
- **ORM / data access:** Drizzle ORM. Typed, migration-first, works cleanly against raw Postgres and Supabase.
- **UI:** React with Tailwind CSS and shadcn/ui as the component base. Theming through CSS variable tokens so the selectable themes and per-tenant brand swap without touching components.
- **AI gateway:** internal module speaking OpenAI-compatible chat/completions and embeddings.
- **Background jobs:** a Postgres-backed queue for async AI and sequencing work so the self-hosted version needs no extra service.
- **Email/SMS (Phase 2):** a pluggable messaging provider behind one interface (for example SendGrid or Resend for email, Twilio for SMS).
- **Telephony (Phase 3):** Twilio Voice or a turnkey voice layer (Vapi or Retell) behind the lead intake interface.

## Design standard

The UI must look like a top-tier product, not a bootstrapped template. No drab purple-on-dark default. Build a real design system driven by theme tokens, with all seven themes (blue, mint green, light purple, brown, red, gunmetal gray, dark) meeting WCAG AA contrast. Field crews use this on a phone in daylight, so legibility and large touch targets are first-class requirements. Match the polish bar to Procore and modern CRMs, not to a starter kit.

## How to work this build

1. Start at `/docs/ROADMAP.md`. Work the current phase only.
2. Before writing a table, read `/docs/SCHEMA.md`. Before writing an AI feature, read `/docs/AI_FEATURES.md`. Before touching extensions, automations, or custom fields, read `/docs/EXTENSIONS.md`. Before adding a setting, read `/docs/SETTINGS.md`. Before adding a setup step, read `/docs/ONBOARDING.md`. Before calling a phase done, walk `/docs/SCENARIOS.md`.
3. Write migrations first, then data access, then API, then UI.
4. Every new table ships with its RLS policy in the same migration. A table without an RLS policy is a bug.
5. Test tenant isolation. A user in org A must never read or write org B data, verified by a test, not by inspection.
6. Keep the AI gateway the only place that talks to a provider, and the sequencing engine the only place that sends an outbound touch.
7. **Enter it once.** Data typed at any step carries forward to every later step: lead → deal → estimate → job → invoice → payment → review request. Each step starts from the one before (client, address, contacts, scope, line items, amounts, files, notes) and links back to it. A feature that makes someone retype data from an earlier step is a bug.

## Repository layout (target)

```
magic-flow/
  CLAUDE.md                 this file
  docs/
    ARCHITECTURE.md
    SCHEMA.md
    AI_FEATURES.md
    DEPLOYMENT.md
    ROADMAP.md
    EXTENSIONS.md
    SETTINGS.md
    PARITY.md
    ONBOARDING.md
    SCENARIOS.md            real-world situations and how each is handled
  app/                      Next.js App Router (UI + API routes)
  lib/
    ai/                     provider gateway, feature modules
    db/                     Drizzle schema, migrations, queries
    storage/                S3-compatible document interface
    auth/                   session, roles, tenant resolution
    leads/                  one intake interface for all channels
    sequences/             nurture + re-engagement engine
    theme/                  theme tokens and per-tenant brand
    extensions/             manifest validation, installer, sandbox runtime, SDK
    automations/            trigger, condition, action engine
    data/                   CSV import/export, backup and restore
    license/                license file verification and update entitlement
  components/               shadcn/ui based design system
  workers/                  background job handlers
  docker/                   Dockerfile, docker-compose.yml, SeaweedFS, Postgres
  public/                   PWA manifest, brand assets
```
