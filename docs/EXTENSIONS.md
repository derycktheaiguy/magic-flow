# Extensions

Magic Flow is an agent harness as well as a CRM. When an owner notices a missing feature, they ask the in-app agent to build it, and the agent delivers it as an **extension**. The core platform stays identical across every client install, so core upgrades never break what the agent built for one client.

The rule that governs everything here: **the agent extends the platform, it never edits the core.**

## Why extensions instead of core edits

Every client runs their own copy (see DEPLOYMENT). Over time there will be dozens of installs, each with its own extensions, and every one must take core v1.1, v1.2 and onward cleanly. If extensions changed core tables or core code, each install would drift and upgrades would break. Keeping extensions in their own layer is what makes the one-time-license model maintainable.

## Three tiers

The agent always picks the lowest tier that satisfies the request.

### Tier 1: Configuration (declarative, no code)

A JSON manifest the platform interprets. Covers most real requests.

- **Custom fields** on contacts, companies, opportunities, jobs, tasks, estimates (stored in `custom_fields jsonb`, defined in `custom_field_defs`).
- **Custom record types** ("Permit", "Warranty", "Dumpster rental") with their own fields, list and detail views, and links to contacts or jobs (`custom_object_defs`, `custom_records`).
- **Saved views**: filters, columns, sort, board grouping (`saved_views`).
- **Forms**: inspection checklists and intake forms (`forms`).
- **Automations**: trigger, conditions, actions. Example: "when a job enters Final Walkthrough, create a punch-list task and enroll the contact in the review-request sequence" (`automations`).
- **Dashboard widgets and reports** built from SQL aggregations over allowed entities.
- **Picklists, tags, pipeline stages, job workflows.**

### Tier 2: Sandboxed code extensions

When configuration cannot express it: a calculator (roof pitch to squares, deck board count), a custom report, a supplier price-sheet importer, a custom document generator.

- Written in TypeScript against the **Extension SDK**.
- Runs in an isolated sandbox (V8 isolate or a WebAssembly JS runtime; pick in the Phase 2 spike) with memory, CPU-time, and wall-clock limits.
- No direct database access, no filesystem, no network, no environment variables, no secrets.
- Everything goes through SDK calls, each gated by a declared permission.

### Tier 3: Core change proposals

If a request genuinely needs the core (a new provider adapter, a new core table), the agent writes a change proposal: a patch or pull request against the Magic Flow source for the vendor (you) to review. Nothing installs live. Good proposals become core features shipped to every client in the next release.

## Extension SDK (v1 surface)

Versioned with semver. A major version is supported for at least two core release cycles after its successor ships.

```
records.query(entity, filter, opts)     read, permission: records:read:<entity>
records.get(entity, id)
records.create(entity, data)            write, permission: records:write:<entity>
records.update(entity, id, patch)
custom.query / custom.create / custom.update   for the extension's own custom record types
ai.chat(request) / ai.embed(input)      through the AI gateway on the org's key, permission: ai
intake.submit(payload)                  through the lead intake interface, permission: intake
sequences.enroll(sequenceId, contactId) through the sequencing engine, permission: sequences
documents.get(id) / documents.put(...)  through lib/storage, permission: documents:read|write
kv.get / kv.set                         extension-private storage (extension_kv)
ui.panel / ui.action / ui.widget        register UI in declared slots
notify(profileId, message)
```

Deletes are not in the v1 SDK. Sends (email, SMS) happen only by enrolling in a sequence or creating a draft that a human approves, consistent with the guardrails in AI_FEATURES.

## Manifest

```json
{
  "id": "permit-tracker",
  "name": "Permit Tracker",
  "version": "1.2.0",
  "sdk": "^1.0.0",
  "tier": 1,
  "description": "Tracks permits per job with expiry reminders.",
  "permissions": ["records:read:jobs", "custom:permit", "notify"],
  "custom_objects": [ ... ],
  "custom_fields": [ ... ],
  "automations": [ ... ],
  "views": [ ... ],
  "ui": [{ "slot": "job.tabs", "label": "Permits", "view": "permit-list" }],
  "code": null,
  "tests": [ ... ]
}
```

Tier 2 extensions add `"code": "index.ts"` and ship the compiled bundle in the extension version.

## UI slots

Extensions render only into declared slots: `contact.tabs`, `job.tabs`, `opportunity.tabs`, `record.actions`, `dashboard.widgets`, `nav.items`, `settings.sections`, `board.card_badges`. The core owns layout, theming, and navigation, so extensions inherit the active theme and white-label brand automatically.

## Lifecycle

1. **Request.** The owner or an admin describes the need in the agent panel ("Add a permit tracker to jobs with expiry reminders").
2. **Plan.** The agent states the tier, the records it touches, and the permissions it needs, in plain English.
3. **Draft.** The agent writes the manifest, any code, and tests.
4. **Validate.** The harness checks the manifest schema, the SDK version, the permission list, and naming collisions, then runs the tests in the sandbox against a disposable copy of sample data.
5. **Preview.** The user sees the result in a preview: new fields, screens, automations, and a permission prompt.
6. **Approve and install.** Only owner or admin roles can approve. The install is recorded in `extension_versions` and `audit_log`.
7. **Run.** Every Tier 2 invocation and automation execution logs to `extension_runs` / `automation_runs`, with errors visible in Settings > Extensions.
8. **Change or roll back.** Edits create a new version. One click rolls back to any prior version. Uninstall disables the extension but keeps its data until the owner deletes it.

## Upgrade safety

- The core updater (DEPLOYMENT) runs every installed extension's tests after migrating. A failing extension is disabled, not the whole app, and the owner is notified.
- Extensions are exportable as a single `.mfx` file (manifest + code + tests). They can be imported into another install, which is how one client's good extension becomes a product for all clients.

## Model quality

The agent runs on whatever model the client configures through the gateway, including local models. Strong local models handle manifest and small-module generation well. Strict manifest validation plus required tests catch weak output before anything installs. Tier 1 output is also inherently safer than code, which is one reason the agent prefers it.

## Security rules

- Sandboxed code reaches data only through the SDK, which goes through the normal data layer, so RLS and role permissions still apply.
- Extensions never see decrypted keys. The SDK calls the gateway, the gateway decrypts.
- Extension installs, upgrades, permission grants, and rollbacks write to `audit_log`.
- An extension test is required for every Tier 2 extension and every automation that writes data.
