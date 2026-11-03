# Data Schema

PostgreSQL 16 with the `pgvector` extension. Written with Drizzle ORM, migration first. This doc is the contract. When a table here conflicts with code, fix the code.

## Conventions

- Every table uses a `uuid` primary key defaulting to `gen_random_uuid()`.
- Every business table carries `organization_id uuid not null references organizations(id)`.
- Every table carries `created_at timestamptz not null default now()` and `updated_at timestamptz not null default now()`.
- Soft delete where history matters: `deleted_at timestamptz`. Hard delete only where a record is truly disposable.
- Money is stored as `numeric(14,2)`. Never floats for money.
- Enumerated values use Postgres `enum` types or a `text` column with a check constraint. Pick one per field and stay consistent.
- Extensible core tables (`companies`, `contacts`, `opportunities`, `jobs`, `tasks`, `estimates`) carry `custom_fields jsonb not null default '{}'`, validated against `custom_field_defs`. Extensions never add columns to core tables.
- Importable tables carry `import_batch_id uuid null references import_jobs(id)` so an import can be undone.
- Installs are single-tenant, but `organization_id` and RLS stay on every business table (roles, multi-location, future hosting).
- References between org-scoped tables use a composite key `(organization_id, <ref>_id)` against a `unique (organization_id, id)` on the target, so a row can never point at another organization's row. Postgres checks foreign keys without RLS, so a plain `<ref>_id` key would let a caller link to, and probe for, another organization's ids.

## Row-Level Security (applies to every business table)

Enable RLS on the table, then add this policy pattern, where `app.current_org()` returns the caller's organization id from the session context set at request time:

```sql
alter table <t> enable row level security;

create policy <t>_tenant_isolation on <t>
  using (organization_id = app.current_org())
  with check (organization_id = app.current_org());
```

A table shipped without this policy is a defect. Tenant isolation lives here, in the database, not only in the application.

## A. Tenancy and identity

### organizations
The tenant and the white-label unit.
```
id, name, slug (unique), plan,
brand_name, brand_logo_url, brand_primary_hex, brand_accent_hex,
default_theme (enum: blue, mint_green, light_purple, brown, red, gunmetal_gray, dark) default 'blue',
custom_domain, settings jsonb,
created_at, updated_at
```

### profiles
Application user, linked to the auth provider's user id.
```
id (= auth user id), organization_id, email, full_name, phone, avatar_url,
role (enum: owner, admin, manager, sales, field, viewer),
theme_override (nullable enum, same values as default_theme),
is_active boolean, last_seen_at, created_at, updated_at
```

### audit_log
Security and change trail.
```
id, organization_id, actor_id (profile), action, entity_type, entity_id,
metadata jsonb, ip inet, created_at
```

## B. CRM

### companies
```
id, organization_id, name, website, phone, address jsonb,
type (enum: customer, subcontractor, supplier, insurance_carrier, other),
industry, notes, custom_fields jsonb, import_batch_id,
created_at, updated_at, deleted_at
```

### contacts
A person. A lead, an active client, or a past client.
```
id, organization_id, company_id (nullable),
first_name, last_name, email, phone, secondary_phone,
alternate_contacts jsonb (array of {name, relationship, phone, email}, up to 6: spouse, tenant, property manager, adjuster; searchable),
address jsonb,
type (enum: lead, customer, past_client),
lifecycle_stage (enum: new, contacted, qualified, estimating, proposal, won, lost, dormant),
source (enum: website_chatbot, voice_agent, manual, referral, import, other),
owner_id (profile, assigned rep),
standing (enum: good, watch, do_not_service), standing_reason (private; do_not_service is never in an audience),
email_consent (enum: unknown, subscribed, unsubscribed), sms_consent (enum: unknown, consented, opted_out), consent_updated_at,
ai_score numeric(5,2) (nullable, 0 to 100),
custom_fields jsonb, import_batch_id,
last_activity_at, created_at, updated_at, deleted_at
```

### activities
Polymorphic timeline for contacts, jobs, and opportunities.
```
id, organization_id, actor_id (profile),
subject_type (enum: contact, company, job, opportunity),
subject_id, type (enum: note, call, email, sms, meeting, status_change, system),
body text, mentions uuid[] (profiles @mentioned), pinned boolean (note types only; shown first on the record),
metadata jsonb, occurred_at, created_at, updated_at
```

### tags and taggables
```
tags: id, organization_id, name, color
taggables: id, organization_id, tag_id, subject_type (same enum as activities), subject_id
tag names are unique per organization, case-insensitively
```

## C. Sales pipeline

### pipelines and pipeline_stages
Customizable per organization. Pipelines are the boards: sales boards hold opportunities, production and billing boards hold jobs. Each job type can have its own production workflow.
```
pipelines: id, organization_id, name, is_default (one per kind), position, archived_at,
           kind (enum: sales, production, billing),
           job_type (nullable, same enum as jobs.type, production boards only)
pipeline_stages: id, organization_id, pipeline_id, name, position int,
                 probability_default numeric(5,2), is_won, is_lost
```

### opportunities
A deal moving through a pipeline.
```
id, organization_id, contact_id, company_id (nullable),
pipeline_id, stage_id, title,
value numeric(14,2), probability numeric(5,2),
ai_score numeric(5,2), expected_close_date,
owner_id (profile), status (enum: open, won, lost), lost_reason,
stage_entered_at (drives days in stage), closed_at,
custom_fields jsonb, import_batch_id,
created_at, updated_at, deleted_at
```

### lead_scores
Score history so changes over time are visible.
```
id, organization_id, contact_id, opportunity_id (nullable),
score numeric(5,2), model_used, rationale text, created_at
```

## D. Projects and project management

### jobs
A construction project. This is the Procore-facing side and grows over time.
```
id, organization_id, contact_id, company_id (nullable),
opportunity_id (nullable, the won deal; one job per deal), description,
name, job_number (unique per org, shown as J-1001),
pipeline_id, stage_id (production board position), billing_stage_id (nullable),
status (enum: planning, scheduled, in_progress, on_hold, complete, cancelled),
type (enum: remodel, new_build, deck, roof, insurance_roof, light_commercial, other),
custom_fields jsonb, import_batch_id,
site_address jsonb, contract_value numeric(14,2), budget numeric(14,2),
start_date, target_end_date, actual_end_date, stage_entered_at,
payment_method (enum: cash, financed, insurance; nullable),
carrier_id (company of type insurance_carrier), claim_number, policy_number,
date_of_loss, deductible numeric(14,2), settlement_basis (enum: acv, rcv),
field_adjuster_id, desk_adjuster_id, supervisor_adjuster_id (adjusters),
owner_id (profile), created_at, updated_at, deleted_at
```

### adjusters
Insurance adjusters, kept apart from client contacts and shared across jobs, so
one corrected phone number shows on every claim they handle.
```
id, organization_id, carrier_id (company, nullable), name, phone, phone_ext,
email, created_at, updated_at, deleted_at
```

### properties
The places work happens. One client can own many; every job belongs to one.
```
id, organization_id, contact_id (owner or client), company_id (nullable),
name (nickname), address jsonb, neighborhood,
type (enum: single_family, multi_family, rental, condo_townhome, commercial, church_nonprofit, land, other),
year_built, access_notes, notes, custom_fields jsonb, import_batch_id,
created_at, updated_at, deleted_at
```
Jobs carry `property_id` (same-organization key). Typing a site address on a job reuses the client's property at that street and ZIP, or creates it.

### job_phases
```
id, organization_id, job_id, name, position int,
status (enum: not_started, in_progress, done), start_date, end_date, budget numeric(14,2)
```

### tasks
```
id, organization_id,
subject_type (enum: job, opportunity, contact), subject_id,
phase_id (nullable; deleting a phase clears it, the task stays), title, description, created_by,
assignee_id (profile), status (enum: todo, in_progress, blocked, done),
priority (enum: low, normal, high, urgent),
due_date, completed_at (set exactly when status is done), custom_fields jsonb, import_batch_id,
created_at, updated_at, deleted_at
```

### change_orders
```
id, organization_id, job_id, number, description,
amount numeric(14,2), status (enum: draft, sent, approved, rejected),
created_by (profile), approved_at, created_at, updated_at
```

### estimates and estimate_line_items
```
estimates: id, organization_id, contact_id, job_id (nullable), number,
           status (enum: draft, sent, accepted, declined, expired),
           subtotal, tax, total, cost_total (all numeric(14,2)), valid_until,
           custom_fields jsonb, created_by, created_at, updated_at
estimate_line_items: id, organization_id, estimate_id, product_id (nullable), description,
           unit_cost numeric(14,2),
           quantity numeric(12,2), unit, unit_price numeric(14,2),
           line_total numeric(14,2), position int
```

### invoices and invoice_line_items
Same shape as estimates, plus `estimate_id (nullable)`, `due_date`, `paid_at`, `balance numeric(14,2)`, `status (enum: draft, sent, partial, paid, overdue, void)`. Credit memos are invoices with `kind (enum: invoice, credit_memo)`.

### products
Catalog for estimates, material orders, and work orders.
```
id, organization_id, sku, name, description,
kind (enum: material, labor, service, fee),
unit, unit_cost numeric(14,2), unit_price numeric(14,2), markup_pct numeric(6,2),
supplier_id (company, nullable), is_active, import_batch_id, created_at, updated_at
```

### proposals and signatures
A customer-facing package built from one or more estimates, with photos, terms, and signature.
```
proposals: id, organization_id, contact_id, job_id (nullable), number,
           estimate_ids uuid[], terms text, status (enum: draft, sent, viewed, signed, declined),
           public_token (unique, for the customer link), sent_at, viewed_at, signed_at,
           created_by, created_at, updated_at
signatures: id, organization_id, subject_type (enum: proposal, change_order, work_order),
           subject_id, signer_name, signer_email, signature_image_key (storage),
           ip inet, user_agent, signed_at, document_hash text
```

### payments
Recorded through the client's own payment processor via the payments adapter.
```
id, organization_id, invoice_id, contact_id, amount numeric(14,2),
method (enum: card, ach, check, cash, financing, other),
provider, provider_payment_id, status (enum: pending, succeeded, failed, refunded),
pay_link_token (nullable), received_at, created_at
```

### work_orders and work_order_line_items
```
work_orders: id, organization_id, job_id, number, assignee_profile_id (nullable),
             subcontractor_id (company, nullable), status (enum: draft, sent, accepted, in_progress, done),
             scheduled_start, scheduled_end, instructions text, created_by, created_at, updated_at
work_order_line_items: id, organization_id, work_order_id, product_id (nullable),
             description, quantity numeric(12,2), unit, position int
```

### material_orders and material_order_line_items
```
material_orders: id, organization_id, job_id, supplier_id (company), number,
                 status (enum: draft, sent, confirmed, delivered, cancelled),
                 delivery_date, delivery_address jsonb, tax, delivery_fee, total (numeric(14,2)),
                 created_by, created_at, updated_at
material_order_line_items: id, organization_id, material_order_id, product_id (nullable),
                 description, quantity numeric(12,2), unit, unit_cost numeric(14,2), position int
```

### expenses
Bills and expenses for job costing (budget versus actual).
```
id, organization_id, job_id, phase_id (nullable), vendor_id (company, nullable),
category (enum: material, labor, subcontractor, permit, equipment, other),
amount numeric(14,2), incurred_on date, receipt_document_id (nullable), notes, created_at
```

### insurance_claims
Insurance restoration workflow on a job.
```
id, organization_id, job_id, carrier_id (company), claim_number, policy_number,
date_of_loss date, adjuster_name, adjuster_phone, adjuster_email,
deductible numeric(14,2), rcv numeric(14,2), acv numeric(14,2), depreciation numeric(14,2),
supplement_total numeric(14,2), status (enum: filed, inspected, approved, supplementing, paid, closed, denied),
notes, created_at, updated_at
```

### job_shares
Tokenized read-only live link to a job for customers and partners.
```
id, organization_id, job_id, token (unique), audience (enum: customer, partner),
visible_sections text[], expires_at, revoked_at, created_by, created_at
```

## E. Scheduling

### calendar_events
Native calendar so the AI can read and write the schedule with no external dependency.
```
id, organization_id, title, description,
type (enum: appointment, site_visit, inspection, install, crew, delivery, follow_up, meeting, other),
subject_type (nullable enum: contact, job, opportunity), subject_id (nullable; set together with subject_type),
starts_at timestamptz, ends_at timestamptz (>= starts_at), all_day boolean (whole local days, ends at the next local midnight),
location text, created_by (profile),
created_at, updated_at, deleted_at
```

### event_attendees
```
id, organization_id, event_id, profile_id (nullable, one row per person per event), external_name, external_email,
response (enum: pending, accepted, declined), created_at, updated_at
```

### external_calendar_tokens (Phase 3)
Two-way sync with Google Calendar and Outlook.
```
id, organization_id, profile_id, provider (enum: google, outlook),
access_token_enc, refresh_token_enc, expires_at, sync_cursor, created_at, updated_at
```
Tokens are encrypted at rest. See the encryption note at the end.

## F. Documents

### documents
Per-contact and per-job vault.
```
id, organization_id,
subject_type (enum: contact, company, job, opportunity), subject_id,
storage_key (S3-compatible object key), file_name, mime_type, size_bytes,
doc_type (enum: blueprint, insurance, contract, photo, permit, estimate, invoice, other), title,
version int default 1, parent_document_id (nullable, previous version),
annotations jsonb (photo markup), taken_at, geo jsonb,
uploaded_by (profile), created_at, updated_at, deleted_at
```
storage_key always starts with `<organization_id>/` (check constraint), so a row can never point at another tenant's file. File types come from an allowlist by extension; anything a browser could run (HTML, SVG, scripts) is refused.

### document_extractions (Phase 2)
AI-extracted fields from uploaded documents.
```
id, organization_id, document_id, extracted jsonb,
model_used, confidence numeric(5,2), created_at
```

## G. Lead capture

### lead_sources
```
id, organization_id, channel (enum: website_chatbot, voice_agent, manual, referral, import, api),
label, config jsonb, is_active
```

### intake_events
Raw inbound from any channel. The one funnel. This table exists from Phase 1 so new channels drop in with no rework.
```
id, organization_id, channel (same enum as lead_sources.channel),
raw_payload jsonb, transcript text,
contact_id (nullable, set after resolution),
processed boolean default false, error text, created_at
```

### chatbot_sessions and chatbot_messages
Website widget conversations.
```
chatbot_sessions: id, organization_id, visitor_fingerprint, page_url,
                  contact_id (nullable), status, started_at, ended_at
chatbot_messages: id, organization_id, session_id, role (enum: visitor, assistant),
                  content text, created_at
```

### voice_sessions (Phase 3)
Inbound voice AI agent calls.
```
id, organization_id, from_number, to_number, recording_url,
transcript text, extracted jsonb, contact_id (nullable),
duration_seconds int, created_at
```

## H. Marketing, nurturing, and sequencing

### message_templates
Stage-aware, reusable, with variable interpolation.
```
id, organization_id, name, channel (enum: email, sms, task),
subject (nullable, email only), body text, variables jsonb,
stage (nullable, maps to contacts.lifecycle_stage), created_by, created_at, updated_at
```

### sequences
A nurture track or a re-engagement campaign.
```
id, organization_id, name, kind (enum: nurture, re_engagement, follow_up),
trigger (enum: manual, stage_enter, lead_created, job_complete, dormant_days),
trigger_config jsonb, is_active, created_by, created_at, updated_at
```

### sequence_steps
```
id, organization_id, sequence_id, position int,
delay_hours int, channel (enum: email, sms, task),
template_id (nullable), action_config jsonb
```

### sequence_enrollments
A contact moving through a sequence.
```
id, organization_id, sequence_id, contact_id,
current_step int, status (enum: active, paused, completed, cancelled),
next_run_at timestamptz, enrolled_by (profile nullable), created_at, updated_at
```

### campaigns
Audience-targeted re-engagement for past clients.
```
id, organization_id, name, audience_filter jsonb,
sequence_id (nullable), status (enum: draft, scheduled, running, done),
scheduled_at, created_by, created_at, updated_at
```

### messages
Outbound send log across channels.
```
id, organization_id, contact_id, channel (enum: email, sms),
template_id (nullable), sequence_enrollment_id (nullable),
subject, body text, status (enum: queued, sent, delivered, failed, opened, clicked, replied),
provider_message_id, error text, sent_at, created_at
```

## I. AI

### ai_provider_configs
BYOK. One row per configured provider per organization.
```
id, organization_id, label, provider (enum: openai, deepseek, openrouter, ollama, ollama_cloud, custom),
base_url, api_key_enc (encrypted, never plaintext), model,
kind (enum: chat, embedding), is_default boolean, created_by, created_at, updated_at
```

### ai_conversations and ai_messages
In-app assistant chat history, tenant scoped.
```
ai_conversations: id, organization_id, profile_id, title, created_at, updated_at
ai_messages: id, organization_id, conversation_id, role (enum: system, user, assistant, tool),
             content text, tokens int, model_used, created_at
```

### ai_feedback
Signal for evaluation and future fine-tuning. Stays inside the install. Nothing leaves without the owner turning on the anonymized export in Settings > AI.
```
id, organization_id, profile_id, feature (enum: chat, draft_email, draft_sms, lead_score, doc_extract, report, next_best_action, extension_builder, estimate_assist),
ai_message_id (nullable), ai_run_id (nullable),
model_used, prompt_ref jsonb (pointer, not raw customer data),
output text, final_text text (what the user actually kept or sent),
rating (enum: up, down, none), accepted boolean, tool_calls jsonb,
export_opt_in boolean default false, exported_at (nullable), created_at
```

### ai_runs
Async AI work handled by the worker.
```
id, organization_id, type (enum: lead_score, doc_extract, report, draft_email, embed, summarize),
input_ref jsonb, output jsonb, status (enum: queued, running, done, failed),
model_used, error text, created_at, started_at, finished_at
```

### embeddings
pgvector store for retrieval over the tenant's own data.
```
id, organization_id,
owner_type (enum: contact, job, document, activity, note, ai_memory),
owner_id, chunk text, embedding vector, model text, dims int, metadata jsonb, created_at
```
The vector has no fixed size because each install picks its own embedding model (nomic-embed-text is 768 numbers, OpenAI's small model 1536). `model` and `dims` record which one made the row, search compares only rows from the current model, and one row per owner per model (`embeddings_owner_model`). Search is an exact scan for now, which is fast at one company's size; an `hnsw` index per model can come later. All retrieval runs under RLS, so one tenant's AI never sees another's rows.

### ai_memories
The assistant's long-term memory (AI_FEATURES, feature 12). Every memory cites where it came from, and people can correct or delete it.
```
id, organization_id,
scope (enum: org, contact, company, job, profile), subject_id (nullable for org scope),
kind (enum: fact, preference, pattern, warning),
body text, evidence jsonb (activity, opportunity and outcome ids it rests on),
support int (times the pattern held), contradict int (times it did not),
confidence numeric(3,2), source (enum: note, outcome, conversation, user),
status (enum: active, rejected, superseded), superseded_by (nullable),
confirmed_by (profile, nullable), last_used_at, use_count, created_at, updated_at
```
Embedded through `embeddings` with owner_type `ai_memory`. A rejected memory is kept (so it is not re-learned) but never retrieved. `evidence` holds `{ activityIds: [...] }` in v1; scope is contact, company or job (deal and property notes land on the client).

### note_extractions
The Postgres-backed queue of notes waiting for the assistant to read them for memory. Written in the same transaction as the note, so a restart never loses one.
```
id, organization_id, activity_id (same-org FK to activities, cascade),
status (enum: pending, running, done, failed), attempts, memory_count, error, created_at, updated_at
```
A run marks rows `running` with `for update skip locked`; a `running` row older than ten minutes is picked up again, and a note is tried at most three times.

### lead_flags
Why a lead looks like a poor use of time, from behavior only (AI_FEATURES, feature 13).
```
id, organization_id, contact_id, level (enum: watch, red),
reasons jsonb (each: signal, detail, evidence ids), score numeric(5,2),
status (enum: open, dismissed, confirmed), reviewed_by (nullable), review_note, created_at, updated_at
```

### audiences
Saved marketing lists: a filter over contacts, re-evaluated on every use.
```
id, organization_id, name, description,
filters jsonb (types, stages, sources, tagsAny, jobTypesDone, jobTypesNotDone, lastJobMonthsMin/Max, cities, zips, channel, includeWatch),
created_by, created_at, updated_at, deleted_at
```

## J. Extensions and customization
See EXTENSIONS. All of these carry RLS like every business table.

### custom_field_defs
```
id, organization_id, entity (enum: company, contact, opportunity, job, task, estimate, custom_object),
custom_object_def_id (nullable), key, label,
type (enum: text, long_text, number, money, date, datetime, picklist, multi_select, checkbox, user, file, url, phone, email),
options jsonb, required boolean, position int, extension_id (nullable), created_at, updated_at
```

### custom_object_defs and custom_records
```
custom_object_defs: id, organization_id, key, label, plural_label, icon,
                    link_to (enum[]: contact, job, opportunity, company), extension_id (nullable)
custom_records: id, organization_id, custom_object_def_id, data jsonb,
                linked_type, linked_id, import_batch_id, created_by, created_at, updated_at, deleted_at
```

### saved_views
```
id, organization_id, entity, name, filter jsonb, columns jsonb, sort jsonb,
group_by, visibility (enum: private, team), owner_id, extension_id (nullable)
```

### forms and form_submissions
```
forms: id, organization_id, name, schema jsonb, attach_to (enum: job, contact), extension_id (nullable)
form_submissions: id, organization_id, form_id, subject_type, subject_id, data jsonb,
                  submitted_by, created_at
```

### automations and automation_runs
```
automations: id, organization_id, name, trigger (enum: record_created, record_updated, stage_changed,
             task_completed, proposal_signed, payment_received, form_submitted, schedule),
             trigger_config jsonb, conditions jsonb, actions jsonb, is_active,
             extension_id (nullable), created_by, created_at, updated_at
automation_runs: id, organization_id, automation_id, subject_type, subject_id,
             status (enum: success, failed, skipped), error text, started_at, finished_at
```
Actions that send messages go through the sequencing engine; nothing sends directly.

### extensions, extension_versions, extension_kv, extension_runs
```
extensions: id, organization_id, slug, name, tier int, current_version_id,
            status (enum: draft, active, disabled, failed), created_by, created_at, updated_at
extension_versions: id, organization_id, extension_id, version, sdk_range,
            manifest jsonb, code_bundle_key (storage, nullable), tests jsonb,
            permissions text[], validation_report jsonb, approved_by, approved_at, created_at
extension_kv: id, organization_id, extension_id, key, value jsonb, updated_at
extension_runs: id, organization_id, extension_id, version_id, entrypoint,
            status (enum: success, failed, timeout), duration_ms int, error text, created_at
```

## K. Data import and export

### import_jobs
```
id, organization_id, entity, file_name, file_key (storage, always under <organization_id>/), headers jsonb, mapping jsonb, dedupe_rule jsonb,
status (enum: uploaded, mapped, running, done, failed, rolled_back),
rows_total, rows_created, rows_updated, rows_skipped, rows_failed int,
error_report_key (storage, nullable), snapshot_key (storage, for undo of updates),
created_by, created_at, updated_at, finished_at, rolled_back_at
```
Rows an import creates carry `import_batch_id`, a same-organization key to this table.

### import_mapping_presets
```
id, organization_id (nullable for built-in presets), name, entity, source_system, mapping jsonb
```

### export_jobs
```
id, organization_id, kind (enum: list, entity, full_backup), entity (nullable),
filter jsonb, status (enum: queued, running, done, failed), file_key (storage),
row_count int, expires_at, created_by, created_at
```

## L. System

### notifications
```
id, organization_id, profile_id, type, title, body, link, read_at, created_at
```

### app_settings
One row per install for install-level state (not per organization).
```
id, license jsonb (licensee, edition, update_until, signature), core_version,
sdk_version, last_update_at, backup_config jsonb, updated_at
```
Readable only by owner role and server code. No `organization_id`; protected by a policy restricting it to the owner role and the service role.

### job_queue
Postgres-backed async queue for AI runs and sequence sends.
```
id, organization_id (nullable for system jobs), kind, payload jsonb,
run_after timestamptz, attempts int, max_attempts int,
status (enum: pending, processing, done, failed), locked_at, error text, created_at
```

## Encryption note

`api_key_enc`, `access_token_enc`, and `refresh_token_enc` are encrypted with app-layer envelope encryption (AES-256-GCM). The master key comes from the environment: a secret manager in the cloud, a `.env` secret for self-hosted. The master key is never stored in the database. Decryption happens only in server code, only when a provider call is about to be made, and decrypted values are never logged or returned to the client.
