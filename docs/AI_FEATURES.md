# AI Features

Every feature here calls the internal AI gateway. No feature imports a vendor SDK. This keeps Magic Flow provider-agnostic and lets a contractor run everything on a local air-gapped model if they choose.

## Provider strategy (future-proofing)

Magic Flow supports as many providers as possible and locks in none. Every external capability sits behind its own adapter interface with a provider registry:

- **AI models:** the AI gateway (OpenAI-compatible). OpenAI, DeepSeek, OpenRouter, Ollama local, Ollama Cloud, any compatible endpoint.
- **Voice and telephony:** `lib/voice` adapters. ElevenLabs Agents (recommended default), Vapi, Retell, and a self-hosted local option later.
- **Email:** `lib/messaging/email` adapters. For example SendGrid, Resend, SMTP.
- **SMS:** `lib/messaging/sms` adapters. For example Twilio, others.
- **Calendar sync:** `lib/calendar/sync` adapters. Google, Outlook.

The contract is the same everywhere. An interface defines the capability. Each provider is one adapter that satisfies it. A registry maps a provider name to its adapter. Feature code calls the interface and never knows which provider answered. Adding a provider is a new adapter file plus a registry entry, not a rewrite. Keys are BYOK: each organization enters its own, stored encrypted in the database.

## The AI Gateway

`lib/ai/gateway` is the single outbound path to any model. It accepts a normalized request and returns a normalized response, handling streaming, retries, timeouts, and error normalization.

### BYOK provider configuration
Each organization configures one or more providers (see `ai_provider_configs` in SCHEMA). A provider config is: a label, a provider type, a base URL, an encrypted API key, a model name, and a kind (chat or embedding). Because the gateway speaks the OpenAI-compatible spec, these all work through one code path:

- OpenAI: `https://api.openai.com/v1`
- DeepSeek: `https://api.deepseek.com/v1`
- OpenRouter: `https://openrouter.ai/api/v1`
- Ollama local: `http://localhost:11434/v1`
- Ollama Cloud: its OpenAI-compatible base URL
- Custom: any endpoint that implements the spec

### Settings UI
The provider settings screen lets the user paste a key, enter a base URL, and pick a model. Add a "Test connection" button that makes a tiny completion call and reports success or the exact error. Let the user mark one chat provider and one embedding provider as default. Keys are write-only in the UI: once saved, show a masked value, never the plaintext.

### Gateway contract
```
chat(request): { messages, model?, stream?, temperature?, tools? } -> normalized response
embed(request): { input[], model? } -> vectors[]
```
The gateway resolves the org's default provider when `model`/provider is not specified, decrypts the key in memory, makes the call, and normalizes errors into a stable shape the features can handle.

## Voice layer

Two different capabilities. Do not confuse them.

### Voice-fill (in-app, Phase 1)
The user speaks and the app fills fields on a lead or job. Default engine is the browser Web Speech API, which needs no key and works in the PWA. For higher accuracy, allow an optional transcription provider (for example a Whisper endpoint, local or hosted) behind one `lib/ai/transcribe` interface. Flow: capture audio or interim transcript, send text to the gateway with a structured-extraction prompt, map the returned JSON onto form fields, let the user confirm before save.

### Inbound voice AI agent (telephony, Phase 3)
A caller reaches a number, talks to an AI agent, and a lead is created. This runs through a voice adapter (`lib/voice`), not hard-wired to one vendor. The recommended default is ElevenLabs Agents, which handles the realtime speech to LLM to speech loop, connects telephony through Twilio or SIP, supports bringing your own LLM, and fires a post-call webhook with the transcript and extracted fields. Vapi and Retell are alternate adapters, and a self-hosted local stack (local speech to text plus a local voice such as Piper) can be added later for the air-gapped case.

Flow regardless of provider: the adapter receives the call result (caller info, transcript, extracted fields) and posts a normalized payload to the lead intake interface. Because intake exists from Phase 1 and the provider sits behind an adapter, swapping or adding a voice vendor changes no feature code.

One item to confirm before committing to ElevenLabs as default: whether its custom-LLM setting accepts a generic OpenAI-compatible URL (the org's gateway) rather than only its named model partners. Verify on the ElevenLabs Custom LLM docs page. If it does, the voice channel stays on the same BYOK model as the rest of the app.

## Lead capture channels

All channels write through `lib/leads/intake`. One funnel.

### Website chatbot widget (Phase 2)
An embeddable script tag the contractor drops on their marketing site. It renders a chat bubble, runs an AI conversation using the org's provider, and on qualification posts the transcript and extracted fields to the public intake endpoint authenticated with the org's public key. Creates or updates a contact, logs source `website_chatbot`, enqueues scoring and extraction.

### Manual entry and voice-fill
Both post the same normalized payload to intake. Manual is a form. Voice-fill is the transcribed structured output described above.

## Feature catalog

Each feature lists its trigger, its model-call pattern, and its output.

### 1. Lead scoring and ranking (Phase 2)
- Trigger: a new or updated lead, or on demand.
- Pattern: build a compact profile from the contact, their source, and recent activity. Send to the gateway with a scoring rubric prompt that returns a JSON score 0 to 100 plus a short rationale.
- Output: writes `contacts.ai_score` and a `lead_scores` history row. The pipeline sorts and color-codes by score.

### 2. Document intelligence (Phase 2)
- Trigger: a document uploaded to a contact or job.
- Pattern: extract text (OCR for scans and photos, direct parse for PDFs). For blueprints and photos, use a vision-capable model when the org's provider supports it. Send extracted content to the gateway with an extraction prompt keyed to `doc_type` (insurance policy numbers and dates, contract parties and amounts, permit numbers, and so on).
- Output: a `document_extractions` row and optional auto-fill of related fields, always shown for user confirmation. Flags missing expected fields.

### 3. Stage-aware email and SMS drafting (Phase 2)
- Trigger: user asks for a draft, or a sequence step of kind draft.
- Pattern: pull the contact's `lifecycle_stage`, recent activity, and the chosen `message_template` if any. Send to the gateway with a drafting prompt that adapts tone and content to the stage (a cold lead reads differently than a proposal follow-up or a past-client re-engagement).
- Output: a draft the user edits and approves. Nothing sends without approval.

### 4. Pipeline snapshot and reports (Phase 2)
- Trigger: user asks "show me the whole pipeline" or opens a report, by text or voice.
- Pattern: run tenant-scoped SQL aggregations (counts by stage, value, win rate, cycle time, job margin), then send the numbers to the gateway for a plain-language summary. The numbers come from SQL, never from the model, so figures are always real. The model explains, it does not calculate.
- Output: a report view plus a written summary. Export to PDF later.

### 5. Ask your data (RAG, Phase 2)
- Trigger: user asks a question about their own clients, jobs, or documents.
- Pattern: embed the question, retrieve top matches from `embeddings` filtered by `organization_id`, pass retrieved context plus the question to the gateway. Retrieval is always tenant-scoped.
- Output: an answer grounded in the org's own records, with links to the source records.

### 6. Schedule lookups (Phase 2)
- Trigger: "what does my week look like", "when is the Johnson site visit".
- Pattern: query `calendar_events` for the tenant and relevant range, pass to the gateway for a natural summary, or answer directly for simple lookups. Because the calendar is native, the AI can also propose and, on approval, create events.
- Output: a schedule answer, with optional event creation after confirmation.

### 7. General assistant chat (Phase 1 minimal, Phase 2 full)
- Trigger: the assistant panel.
- Pattern: a normal chat through the gateway, with the org's provider, history stored in `ai_conversations` and `ai_messages`. Phase 2 adds tool calls so the assistant can read pipeline, schedule, and records (all tenant-scoped).
- Output: conversational help, and in Phase 2, actions the user confirms.

### 8. Nurture and re-engagement content (Phase 2)
- Trigger: building a sequence or campaign.
- Pattern: given the sequence kind and audience, the gateway drafts step content and subject lines, which become `message_templates`.
- Output: ready-to-edit sequence steps. Sending runs through the sequencing engine, never ad hoc.

### 9. Estimate assist (Phase 3)
- Trigger: building an estimate.
- Pattern: given a job description and scope, the gateway suggests line items and rough quantities for the user to price and adjust. This is the on-ramp to the separate contractor cost dataset idea later.
- Output: suggested `estimate_line_items`, always user-reviewed.

### 10. Next best action (Phase 3)
- Trigger: a contact or deal view.
- Pattern: the gateway reviews recent activity and stage and suggests the single most useful next step (call, send proposal, enroll in re-engagement).
- Output: a suggestion the user can act on in one click.

### 11. Extension builder agent (Phase 2)
- Trigger: an owner or admin describes a missing feature in the agent panel.
- Pattern: the agent picks the lowest tier (configuration, sandboxed code, or core change proposal), drafts the manifest, code, and tests, and runs them through validation and a preview before anything installs. Full spec in EXTENSIONS.md.
- Output: an installed, versioned extension the owner approved, or a change proposal for the vendor.
- Works on any model the org configures, including local models; validation and required tests are the quality gate.

### 12. Agent memory that sticks (Phase 1 v1, Phase 2 outcome learning)
- Goal: the assistant remembers what the team learned about each client and about the business, across conversations and users, and gets better as deals close.
- What it reads for a record: pinned notes first, then the latest notes, calls and stage changes, alternate contact people, and the memories retrieved for that client and for the organization.
- How memories form:
  - Note saved → background job asks the gateway to pull out durable facts ("decision maker is the wife", "budget about $12k", "wants work done before June", "already got two other bids"). Each becomes a `fact` memory on the contact, citing the note.
  - Deal won, lost or gone dormant (Phase 2, needs boards) → an outcome review compares what the notes said with how it ended and updates `pattern` memories for the organization ("leads who will not book an in-person inspection within 7 days closed 4% of the time", support 23, contradict 1). Patterns with thin evidence stay low-confidence and are not shown as fact.
  - A person corrects the assistant or edits a memory → the change wins and is kept as a `user` memory.
- Retrieval: tenant-scoped vector search over `embeddings` (owner_type `ai_memory` and `note`) plus exact SQL for the record, packed into the prompt with source links. Works with a hosted embedding model or a local one through Ollama.
- Upkeep: a nightly job merges duplicates, supersedes memories that later notes contradict, and lowers confidence on patterns the outcomes stop supporting.
- Transparency: Settings > AI > Memory lists every memory with its source. Each one can be confirmed, edited, rejected or deleted. A contact's memories show on the record behind an "AI knows" panel.
- Built in v1: note-to-fact extraction through the `note_extractions` queue, citing notes, support counts, rejected facts never relearned, facts dropped with their only note, record memories plus vector recall in the assistant, Settings > AI > Memory and the "AI knows" card on clients. Not yet: the nightly upkeep job, outcome patterns (Phase 2), and memory cards on jobs and companies.
- Small local models: extraction allows a long answer because thinking models spend tokens before the JSON, and a cut-off answer still keeps every whole fact it reached.
- "Self-improving" means it improves through memory, outcomes and feedback, with no model retraining in v1. The Phase 4 fine-tuned model is the step that changes the model itself.

### 13. Red flags for time-wasters (Phase 2)
- Trigger: new notes, missed appointments, unanswered follow-ups, and the nightly memory upkeep.
- Pattern: signals from SQL first (no-shows, reschedules, follow-ups ignored, outside the service area, never reached the decision maker, asked for a price by phone only), then the organization's learned patterns from feature 12, then the gateway writes the plain-language reason.
- Output: a `lead_flags` row shown as "Watch" or "Red flag" on the card and record, with every reason and its evidence. It never hides, drops or auto-loses a lead; a person decides. "Not fair" dismisses it and teaches the memory.
- Fairness rule: flags use behavior only. Never race, religion, national origin, sex, age, disability, family status, or a neighborhood or ZIP code used as a stand-in for them. Prompts and the signal list enforce this and the eval suite tests it.

## Guardrails

- Nothing that leaves the system (email, SMS, voice reply, calendar invite) sends without explicit user approval in the flows where a human is present.
- Every model call is tenant-scoped. Retrieval filters by `organization_id` before anything reaches a prompt.
- The gateway never logs decrypted keys or full prompts containing customer data in production logs.
- If an org's provider is unreachable, features degrade gracefully with a clear message, they do not crash the CRM.
- Agent-built extensions install only after owner or admin approval, and only through the extension layer.
