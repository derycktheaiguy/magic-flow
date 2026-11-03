# Roadmap

Build in order. Do not jump ahead. A phase is done when it runs, is tested, is secure, and a real user could use it. The rules that override eagerness: the lead intake interface, the AI gateway, and the extension points get built early and everything routes through them, so later channels, features, and agent-built extensions drop in without rework.

The bar for the sellable version is the JobNimbus parity checklist in PARITY.md.

## Phase 0: Foundation

Goal: a running, secure shell with the design system, Settings shell, and extension points in place.

- [x] Scaffold Next.js 15 (App Router, TypeScript), Tailwind, shadcn/ui.
- [x] Set up Drizzle, connect to Postgres with `pgvector` enabled.
- [x] Build `lib/theme`: token set plus the seven themes (blue default, mint green, light purple, brown, red, gunmetal gray, dark). Theme switcher in the UI.
- [x] Migrations for `organizations`, `profiles`, `audit_log`, `app_settings` with RLS policies.
- [x] Auth with tenant resolution: session resolves user, attaches `organization_id`, sets the DB session var `app.current_org()`.
- [x] Tenant isolation test: user in org A cannot read org B rows. This test must pass before Phase 1.
- [x] App shell: nav, user menu, responsive layout, PWA manifest and service worker. (Org switcher dropped: installs are single-tenant.)
- [x] Settings shell: left-rail sections, search, role gating, inline save (SETTINGS.md). Company, Users and roles, and Theme sections working.
- [x] Extension points designed in: `custom_fields jsonb` convention, `custom_field_defs`, UI slot registry (`contact.tabs`, `job.tabs`, `dashboard.widgets`, and the rest in EXTENSIONS.md), manifest JSON schema v1.
- [x] License verification (`lib/license`): signed license file, verify at startup, show status in Settings.

Done when: two orgs exist and each sees only its own data, themes switch cleanly, Settings opens and saves, a hand-written manifest adds a custom field that appears on a record, and the isolation test is green.

## Phase 1: MVP core

Goal: a contractor can move their whole book of business in and run it day to day. Internal-use and first-pilot build.

- [x] CRM: `companies`, `contacts`, `activities` (with @mentions), `tags`. List, detail, create, edit, timeline. RLS on all. (Mentions are stored; telling the mentioned person arrives with Notifications.)
- [x] Notes and alternate contacts: pinned notes on every record, up to six alternate contact people per client, searchable.

Order for the rest of Phase 1: the usable core first (boards, jobs and tasks, calendar, documents, import), then the AI layer, then the Salesforce-grade controls. The owner runs TCF on it as soon as the usable core lands.
- [x] Sales boards: `pipelines`, `pipeline_stages`, `opportunities`. Default sales board, drag between stages (stage picker on phones), days in stage, lost reasons, open value and weighted forecast, deals on the contact record, won deals turn the lead into a customer.
- [x] Projects: `jobs`, `job_phases`, `tasks`. Jobs list (search, status filters, days in stage, list/board toggle), production board with drag and drop, job page with phases and progress, tasks, files and notes. Won deals turn into jobs in one click with the client, value and address; phases start from a template for the job type. Tasks on clients, deals and jobs, and a My Tasks page grouped overdue, today, next 7 days and later.
- [ ] Board settings: rename, add and reorder stages, a billing board, and one production workflow per job type (Settings > Boards).
- [x] Native calendar: `calendar_events`, `event_attendees`. Month, week, team (a lane per person) and agenda views; phones get a compact month that opens each day. Events link to clients, deals and jobs, prefill the address, and show under Upcoming on the record. Open task due dates and job start and finish dates show beside events. Times are stored in UTC and shown in the business time zone (APP_TIMEZONE until the Company setting lands).
- [ ] Calendar follow-ups: drag to reschedule, recurring events, reminders (with messaging), Google and Outlook sync (Phase 3).
- [x] Document vault: `documents` plus `lib/storage` (S3 adapter and provider registry). Files and photos on contacts, companies and deals (the deal page also shows the client's files), camera capture, drag and drop, photo viewer, PDFs in the browser, `doc_type`, trash. Downloads stream through an organization check instead of public links. Local storage is SeaweedFS in Docker (MinIO stopped publishing free images in October 2025).
- [ ] Vault follow-ups: files on jobs (with Projects), version history, trash purge job, thumbnails for large photos, HEIC preview.
- [ ] Tier 1 customization by hand: custom fields, custom record types, saved views, tags and picklists, all configurable in Settings > Fields and records.
- [x] CSV import and export (`lib/data`), Settings > Data: contacts import with automatic column matching (common CRM and JobNimbus-style headers, custom fields), status read into stage and type, owner matched to users, company created from a column, notes and tags, duplicate rules (email, phone, name and street; skip, fill in, or add), a preview before anything saves, one-transaction run stamped with `import_batch_id`, an error CSV of rows with problems, and undo by batch. CSV export of contacts, companies, deals and jobs, audited, safe to open in spreadsheets.
- [ ] Import follow-ups: jobs and deals import on the same engine, saved mapping presets, a verified JobNimbus preset built from a real export file, background run in the worker for very large files, full backup export.
- [x] Repeat-business marketing groundwork: client standing (good, be careful, do not serve, with a private reason and a warning on the record), email and text marketing permission with history, more trade job types (siding, gutters, windows and doors, painting, fence, concrete, kitchen or bath, flooring), and saved audiences in Marketing: filter by work done and not done, months since the last job, type, stage, source, tags, city and ZIP, and channel (email, consented texts, mailing address). Live count and preview, starter ideas, CSV download for an email tool or flyer mail merge. "Do not serve" clients are never included; unsubscribed people never get email.
- [x] Properties: one client (landlord, investor, property manager, business) owns many properties, each with address, neighborhood, type, year built, access notes, its jobs, files and notes. Jobs pick a property or create one from the site address; existing jobs were backfilled. Marketing lists filter by neighborhood and property type, and place filters match where clients live or own property.
- [x] Insurance claims on jobs: how it's paid (cash, financed, insurance); insurance jobs carry the carrier, claim and policy numbers, date of loss, deductible, ACV or RCV, and field adjuster, desk adjuster and supervisor. Adjusters are their own records (not client contacts), reused across claims, and picked or typed on the job form. A tap-to-open Insurance card on the job and the client page dials adjusters with their extension. The job form also takes the neighborhood (saved on the property, offered from neighborhoods already in use) for marketing lists. Contact page splits jobs into active and completed, and "Owner" reads "Sales Rep".
- [ ] Contact preferences: preferred language, preferred channel (call, text, email) and best time to reach, used by the assistant and the sequencing engine (SCENARIOS).
- [ ] Basic automations engine (`lib/automations`): record and stage triggers, create-task and change-stage actions, run history.
- [ ] Notifications: in-app, plus email once messaging lands.
- [ ] Lead intake interface `lib/leads/intake`: `intake_events` plus manual entry and CSV import posting through it.
- [x] AI gateway `lib/ai/gateway`: OpenAI-compatible chat and embed, Settings › AI with presets (Ollama local and Cloud, OpenAI, DeepSeek, OpenRouter, custom), Test connection, one default per kind, keys AES-256-GCM encrypted and never shown, model calls outside database transactions. Verified in the browser against local Ollama (gemma4:e2b chat, nomic-embed-text embeddings); a hosted provider is still to try.
- [ ] Voice-fill: speak to populate lead and job fields through the gateway, user confirms before save.
- [x] Minimal AI assistant: Assistant page and "Ask AI" on clients, deals, jobs, properties and companies; reads pinned and recent notes, tasks, jobs, deals, properties and appointments; chats private to each user (RLS). Checked in the browser against local Ollama.
- [x] Agent memory v1 (AI_FEATURES 12): `ai_memories`, `embeddings` and a `note_extractions` queue. Saving a note queues it in the same transaction and the gateway reads it right after the reply, pulling out facts, preferences and warnings that cite the note (deal and property notes land on the client). Known facts gain support instead of repeating; facts marked wrong are never relearned; deleting a note drops facts that rested only on it. The assistant gets the record's memories plus the nearest ones to the question by vector search (same embedding model only). Settings › AI › Memory lists everything with Right, Fix, Wrong and delete, plus Read notes now for older notes; an "AI knows" card on the client does the same. Still to come: the nightly upkeep job (merge duplicates, supersede contradicted facts) and memory panels on jobs and companies.
- [x] Assistant side panel: a Sparkles button in the header (both nav layouts) or Ctrl/Cmd+J opens the assistant on the right, and it stays open with its conversation while moving between pages. On a client, deal, job, property or company it offers "Ask about <name>", and "Ask AI" on those pages opens it scoped to that record; moving to another record asks before starting a new chat, never switching on its own. Docked beside the page from 1280px, laid over it below that, full-screen on phones. Open or closed is remembered per user (desktop only). The Assistant page stays for past chats. Checked in the browser at 1206px, 1440px and phone width against local Ollama.
- [ ] Command palette and quick add: Ctrl K search across every record, + menu for contact, job, task.
- [ ] KPI tiles on the home screen: leads, sold, close rate, estimating conversion by week, month, quarter, year.
- [ ] Salesforce-grade controls (PARITY): basic forecast, lead assignment rules, duplicate matching and merge, stage validation rules, field history, saved list views, mass update (including reassigning everything a departing user owned), record visibility by role.
- [ ] Easy install: one-command installer that generates `.env` with strong secrets and runs migrations, plus onboarding mode (ONBOARDING.md): resumable setup checklist with a step registry, steps 1 to 7 (company, brand, license, AI with test, trade templates, data import or sample data, team), and sample data with one-click removal.

Done when: a contractor can import their contacts and jobs from a CSV export of their old CRM, run sales and production boards, schedule work, store job documents, add their own custom fields, capture leads manually or by voice, chat with an assistant on their own key, and stand it all up with one command and a wizard.

## Phase 2: Sellable v1 (JobNimbus parity)

Goal: the product you charge for. Money trail, communication, the agent builder, and the website chatbot.

- [ ] Products catalog, estimates from catalog, proposals with e-signature (`products`, `estimates`, `proposals`, `signatures`). An estimate starts from the deal or client (name, address, contacts, photos already there). Accepting it sets the deal value, wins the deal, and creates the job with the estimate's line items as its scope and budget, and its client, address and files linked.
- [ ] Invoices from estimates or jobs in one click (client, address and line items carried over; change orders added), partial payments, credit memos. Final payment marks the job paid and starts the thank-you and review request. Payments adapter (`lib/payments`, client's own processor account) with pay links by SMS and email.
- [ ] Work orders to crews and subcontractors on the calendar; material orders from estimates (`work_orders`, `material_orders`).
- [ ] Job costing basics: `expenses`, budget versus actual per job.
- [ ] Insurance claims on jobs (`insurance_claims`).
- [ ] Photo annotations and photo report PDF. Forms (inspection checklists) with submissions on the job.
- [ ] Job share link for customers and partners (`job_shares`).
- [ ] Messaging layer: `lib/messaging` email and SMS adapters behind one interface with a provider registry, `messages` log, two-way SMS shared inbox.
- [ ] Sequencing engine `lib/sequences`: templates, sequences, steps, enrollments. One engine for nurture, follow-up, re-engagement, and automation-triggered sends.
- [ ] Campaigns: newsletters, specials and drip sequences sent to saved audiences through the sequencing engine. Every marketing email carries an unsubscribe link and the business address, says it is an advertisement, and unsubscribes are honored right away (CAN-SPAM requires within 10 business days). Marketing texts only to clients who agreed to them; STOP replies opt them out. Printable flyers and postcards from templates, with the mailing list from the audience.
- [ ] Full automations: all triggers in SCHEMA, send actions through the sequencing engine.
- [ ] **Extension agent builder:** agent panel that plans, drafts, validates, previews, and installs Tier 1 extensions; versioning and one-click rollback; `.mfx` export and import.
- [ ] **Tier 2 sandbox:** runtime spike and choice, Extension SDK v1, permission prompts, `extension_runs` log, required tests.
- [ ] Lead scoring: `lead_scores`, `ai_runs` worker job, score and rank on the board.
- [ ] Gaps from SCENARIOS.md: separate owner and billing contact on a property; transfer a property to a new owner with its history; referred-by links and referral rewards; commission splits; warranty terms, expiry and callback jobs linked to the original; named crews (including sub crews that are not users) on events and work orders; offline queue for photos and notes; progress billing draws; two-party insurance checks and mortgage endorsement tracking; radius targeting around a job (geocoded addresses); maintenance reminders per job type on an interval (gutter cleaning, deck sealing).
- [ ] Outcome learning and red flags (AI_FEATURES 12 and 13): pattern memories from won and lost deals, `lead_flags` with reasons, behavior-only fairness rule tested in the eval suite.
- [ ] Approval processes, learned forecast win rates, visual flow builder, commissions.
- [ ] Document intelligence: `document_extractions`, extraction on upload, confirm-before-fill.
- [ ] Stage-aware drafting: AI drafts email and SMS by lifecycle stage, user approves before send.
- [ ] Reports: SQL aggregations plus AI summary. Numbers from SQL, never the model. Custom report widgets. A prebuilt set matching JobNimbus Analytics (sales performance, leads and close rates, pipeline and forecast, estimates, A/R aging, profit by job, production, rep leaderboard, commissions, tasks) plus ask-your-data questions.
- [ ] Ask your data (RAG): `embeddings`, embedding worker, retrieval with source links.
- [ ] Website chatbot widget: embeddable script, AI conversation on org provider, posts to intake.
- [ ] Assistant with tools: read pipeline, schedule, and records, with confirmation on any action.
- [ ] AI feedback capture (`ai_feedback`): thumbs up/down on AI output, record the user's final edit of every AI draft, record accepted or rejected suggestions and tool-call results. Stays inside the install. Opt-in anonymized export in Settings > AI. This is the Phase 4 training data, so it starts now.
- [ ] Assistant eval suite: a fixed set of contractor tasks (draft follow-up, find overdue jobs, build an estimate, schedule a crew) scored automatically, used to compare models through the gateway.
- [ ] PWA polish: offline shell, install prompts.
- [ ] Updater: backup, verify release signature, migrate, run extension tests, health check, automatic rollback.
- [ ] Onboarding steps 8 to 11 (email and SMS, payments, reviews, integrations) and assistant-guided setup (ONBOARDING.md).
- [ ] Integration surface: REST API with scoped, revocable keys, outbound webhooks on record and stage events, and an MCP server exposing the assistant's tools, so n8n, AionUI, and Claude connect through one path.

Done when: every Phase 1 and Phase 2 row in PARITY.md is checked, a pilot contractor runs their business on it for two weeks, the owner can ask the agent for a missing feature and get a working, rolled-back-able extension, and a v1.0 to v1.1 update succeeds on an install with extensions. This is the version you sell.

## Phase 3: Advanced and differentiation

Goal: integrations contractors expect, plus the features that push toward Procore depth.

- [ ] Inbound voice AI agent: `lib/voice` adapter interface plus registry. ElevenLabs adapter first, Vapi and Retell as further adapters. Posts to the intake interface. `voice_sessions` stores transcript and extracted fields. Caller lookup.
- [ ] Estimate assist: AI-suggested line items from scope, photos, and measurements.
- [ ] Measurements adapter (EagleView, HOVER, or others) importing reports onto the job.
- [ ] Supplier adapter for live pricing and material order submission.
- [ ] Accounting adapter, QuickBooks first.
- [ ] Financing adapter.
- [ ] Change orders: full flow with approvals and signatures.
- [ ] Calendar sync: two-way Google and Outlook via `external_calendar_tokens`.
- [ ] Next best action suggestions on contacts and deals.
- [ ] Canvassing map: pins, territories and door-knock results that feed the lead intake (storm restoration).
- [ ] Lien and notice deadline tracking per job (rules vary by state; configurable per install, reviewed by the client's counsel).
- [ ] Deeper project management toward Procore: phase budgets versus actuals, document version history views, crew scheduling views.
- [ ] Tier 3 change proposals: agent drafts a core patch for vendor review.
- [ ] Optional native mobile wrapper if a client needs app-store presence.

Done when: Magic Flow captures leads by phone, builds estimates from measurements, syncs the money trail to accounting, and manages projects at a depth JobNimbus does not reach for general contractors.

## Phase 4: Magic Flow assistant model (funded by v1 sales)

Goal: a fine-tuned model that acts as a real contractor assistant: knows the trade, calls Magic Flow tools reliably, and drafts in a contractor's voice. It ships as one more provider in the gateway, so no feature code changes.

- [ ] Gather training data from installs whose owners opted in (see `ai_feedback` in SCHEMA): approved drafts, user edits to AI output, accepted and rejected suggestions, successful tool-call traces. Anonymized on the client side before anything leaves the install.
- [ ] Add the vendor's own domain data: contractor scopes, insurance claim language, estimate structure, sales follow-up patterns.
- [ ] Fine-tune an open-weight base model; compare it against stock models on the eval suite.
- [ ] Ship it as a provider option: local through Ollama for self-hosted installs, or a hosted endpoint.
- [ ] Offer it to existing license holders as a paid upgrade.

Done when: the fine-tuned model beats the best stock model the clients use on the eval suite, and runs locally on reasonable hardware.

## Phase 5: Hosted SaaS

Goal: a hosted multi-tenant edition next to the one-time license.

- [ ] Shared hosting where RLS isolates tenants (already enforced on every table since Phase 0).
- [ ] Signup, subscription billing, plan limits, per-tenant usage metering for any vendor-supplied AI.
- [ ] Move an install into hosting by importing its full backup.
- [ ] Operations: monitoring, on-call, backups, status page, data processing terms.

Done when: a new contractor can sign up, pay, and run on the hosted edition, and an existing self-hosted client can move to it without losing data or extensions.

## Build discipline for every phase

1. Migration first, with its RLS policy in the same migration.
2. Data access layer, then API route, then UI.
3. A tenant-isolation test for every new table.
4. All AI through the gateway. All outbound touches through the sequencing engine. All lead capture through the intake interface. Every external provider (AI, voice, email, SMS, payments, accounting, calendar, measurements, suppliers) behind its adapter interface and registry, never called directly.
5. Nothing sends or deletes without confirmation in human-present flows.
6. Extensions never modify core tables or core code. New customization needs become extension features, not per-install schema changes.
7. Every migration is forward-only and tested on a populated database with extensions installed.
8. Run the security hardening checklist in DEPLOYMENT before any client install.
