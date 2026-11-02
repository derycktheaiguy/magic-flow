# Architecture

## System overview

Magic Flow is a single Next.js application. The browser loads a React front end that also installs as a PWA. The same Next.js process serves API routes. Those routes read and write PostgreSQL through Drizzle, store documents through an S3-compatible interface, and reach AI providers only through the internal AI gateway. Long-running AI work is handed to a background worker through a Postgres-backed queue.

```
                         Browser / PWA (desktop, tablet, phone)
                                      |
                                      v
                          Next.js App (UI + API routes)
          +---------------------------+---------------------------+
          |              |            |             |             |
          v              v            v             v             v
   PostgreSQL        S3 storage   AI Gateway   Auth / RLS    Job Queue
   (pgvector)        (docs)       (OpenAI      (tenant        (async AI)
                                   compatible)  isolation)        |
                                      |                           v
                                      |                     Background Worker
                                      v                     (scoring, extraction,
                           Any OpenAI-compatible              reports, embeddings)
                           provider or local Ollama
                                      ^
                                      |
                        Lead Intake Interface (one funnel)
          +---------------+----------------+------------------+
          |               |                |                  |
     Website         Inbound Voice      Manual          Voice-fill
     Chatbot Widget  AI Agent (Ph.3)    Entry           (in-app STT)
```

## Core components

### 1. Next.js application
UI and API in one deployable unit. API routes are thin: they authenticate, resolve the tenant, validate input, call a `lib` function, and return. Business logic lives in `lib`, not in route handlers.

### 2. Multi-tenant model
The top-level entity is the **organization** (the contractor company, which is also the white-label unit). Every row in every business table carries an `organization_id`. Row-Level Security policies scope every read and write to the caller's organization. Users belong to one organization and hold a role that governs what they can do inside it.

Tenant resolution order on each request:
1. Authenticated session resolves the user.
2. The user's `organization_id` is attached to the database session.
3. RLS policies read that value and filter every query automatically.

This means a missing or wrong `WHERE organization_id` clause cannot leak data, because the database itself refuses to return other tenants' rows.

### 3. AI Gateway
One module, `lib/ai/gateway`, is the only code that makes an outbound call to a model provider. It accepts a normalized request (messages, model, provider config) and returns a normalized response. It handles streaming, retries, timeouts, and error normalization. Feature modules (lead scoring, email drafting, document extraction, chat, reports) call the gateway, never a vendor SDK directly.

Provider config is per organization, BYOK: base URL, encrypted API key, selected model. Because the interface is the OpenAI-compatible spec, OpenAI, DeepSeek, OpenRouter, Ollama Cloud, and local Ollama all work through the same path.

### 4. Storage interface
`lib/storage` exposes put, get, delete and ensureReady against an S3-compatible backend through a provider registry. Cloud uses Supabase Storage (or R2, AWS S3). Local uses SeaweedFS. Downloads stream through an app route that checks the organization, so files never get public links. Documents (blueprints, insurance paperwork, contracts, photos) are stored by key, with metadata rows in Postgres linking each file to a contact or job and tagging its type.

### 5. Lead Intake Interface
A single server-side entry point, `lib/leads/intake`, accepts a normalized lead payload (name, contact info, source channel, raw message or transcript, optional structured fields) and creates or updates the lead, logs the source, and triggers AI enrichment (scoring, field extraction). Every capture channel calls this one function:
- Website chatbot widget posts to it.
- Inbound voice agent posts to it after a call.
- Manual entry forms post to it.
- Voice-fill posts transcribed fields to it.

Building this interface in Phase 1, even before the voice agent exists, is what makes the phone agent a drop-in later.

### 6. Background worker
A worker process pulls jobs from a Postgres-backed queue and runs async AI work: scoring a new lead, extracting fields from an uploaded document, generating a pipeline report, and building embeddings for retrieval. Keeping the queue in Postgres means the self-hosted Docker stack needs no extra broker. If cloud scale demands it later, the queue can move to a dedicated service behind the same interface.

### 7. Retrieval (RAG)
`pgvector` stores embeddings of CRM records and document text. The "ask your data" and report features retrieve relevant context from the tenant's own rows (scoped by RLS) and pass it to the gateway. Retrieval is always tenant-scoped, so one contractor's AI can never surface another's data.

### 8. Extension layer
`lib/extensions` validates manifests, installs and versions extensions, registers their UI into core slots, and runs Tier 2 code in an isolated sandbox that reaches data only through the Extension SDK. `lib/automations` executes trigger, condition, action rules from core settings and from extensions. The core never changes per install; everything client-specific lives here. See EXTENSIONS.md.

### 9. Data and licensing
`lib/data` handles CSV import and export, full backup, and restore. `lib/license` verifies the signed license file and update entitlement. The updater (DEPLOYMENT) backs up, migrates, runs extension tests, and rolls back on failure.

## Request lifecycle example: new website lead

1. Visitor chats with the embedded widget on a contractor's marketing site.
2. Widget posts the conversation to the public intake endpoint with the organization's public key.
3. Intake interface creates a lead row, logs source as `website_chatbot`, stores the transcript.
4. Intake enqueues an enrichment job.
5. Worker calls the AI gateway to extract structured fields (project type, address, budget signal) and to score the lead.
6. Lead appears in the pipeline, scored and ranked, with the transcript attached.
7. Optional rule drafts a stage-appropriate first-response email for the rep to approve.

## Why this architecture

- **One codebase, three delivery modes** keeps a solo founder shipping instead of maintaining parallel apps.
- **Single-tenant installs on a one-time license** mean each client owns their data and their hosting bill, and the vendor runs no servers.
- **Extensions instead of forks** let every client get custom features while every install stays on the same upgradable core.
- **RLS-first** makes the security story real and demonstrable to clients, which matters when you resell.
- **Gateway isolation** means you can advertise "use any model, including fully local and air-gapped" without touching feature code.
- **One intake funnel** lets you sell lead capture as a headline feature and add channels over time without reworking the pipeline.
