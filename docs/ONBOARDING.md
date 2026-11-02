# Onboarding mode

Goal: a contractor goes from a fresh install to running their business without reading a manual, editing a config file, or calling the vendor. Setup is where a self-installed product feels finished or feels like a kit, so it gets the same polish bar as the rest of the app.

Onboarding has two parts: the install (one command, see DEPLOYMENT.md) and onboarding mode inside the app.

## How it works

1. **Install.** The one-command installer generates `.env`, starts the stack, and runs migrations. For a cloud install, the deploy button does the same.
2. **Create the company.** The existing `/setup` page creates the organization and the owner. It only runs on an empty install.
3. **Onboarding mode.** After the first login the app opens in onboarding mode: a setup checklist panel beside the normal app. The owner can work through it in order, jump around, skip steps, or close it and come back later. Progress is saved, so it survives a logout or a different device.
4. **Finish.** When every required step is done, the owner clicks Finish setup and onboarding mode turns off. The checklist stays under Settings > Setup checklist for later.

Onboarding mode is visible to owner and admin roles only.

## Rules

- **A step is done when it works, not when it is ticked.** "AI connected" means Test connection passed. "Email connected" means a test email was delivered to the owner. Each step has a `check()` that the checklist re-runs.
- **Every step has a sensible default and a Skip.** Only company, owner, and (for the licensed edition) the license are required.
- **No config files.** Everything is a form in the app. Secrets typed in are encrypted at rest and never echoed back, the same as Settings.
- **Edition-aware.** The owner edition skips the license step. The hosted edition replaces it with the plan and billing step.
- **Step registry, not a hard-coded wizard.** Each module registers its own step (`lib/onboarding/steps`), the same way modules register Settings sections. Steps for modules that are not built yet do not appear. A later phase adds its step without touching the wizard.
- **Audited.** Every completed or skipped step writes to `audit_log`.
- **State.** Stored per organization in `app_settings` under the `onboarding` key: step id, status (`todo`, `done`, `skipped`), completed by, completed at.

## Steps

| # | Step | What the owner does | Done when | Phase |
|---|---|---|---|---|
| 1 | Company and owner | Name, owner account (existing `/setup`) | Organization and owner exist | 0 |
| 2 | Brand | Upload logo, pick a theme; colors suggested from the logo; live preview | Logo saved or default kept | 1 |
| 3 | License | Drop in the license file (licensed edition only) | License verifies | 1 |
| 4 | AI | Pick a preset (local Ollama if one is detected, OpenAI, DeepSeek, OpenRouter, other OpenAI-compatible), paste key, pick chat and embedding models | Test connection passes for both | 1 |
| 5 | Your trade | Pick the job types you run (roofing, remodel, deck, new build, light commercial, insurance roof) | Pipelines, stages, and job workflows created from templates | 1 |
| 6 | Bring your data | CSV import with presets for JobNimbus, HubSpot, and generic spreadsheets; or load sample data | An import batch succeeded, or sample data loaded | 1 |
| 7 | Team | Invite users and set roles (skip if working solo) | Invites sent, or skipped | 1 |
| 8 | Email and SMS | Pick providers, paste keys | Test email and test SMS reach the owner | 2 |
| 9 | Payments | Connect the company's own Stripe account (test mode first) | A test payment succeeds in test mode | 2 |
| 10 | Reviews | Paste the review links (Google and others) | Link saved; the thank-you-and-review automation is switched on | 2 |
| 11 | Integrations | Create a scoped API key and MCP token; copy-paste snippets for n8n, AionUI, and Claude | Token created and a test call succeeds | 2 |
| 12 | Plan and billing | Pick a plan, pay through Stripe Checkout (hosted edition only) | Subscription active | 5 |

## Sample data

"Load sample data" fills the install with a demo company: contacts, a few jobs at different stages, estimates, and invoices, so the owner can click around before importing real data. Sample records are tagged, and Settings > Data has a one-click "Remove sample data" that deletes only tagged records.

## Assistant-guided setup

Once step 4 passes, the owner can type "help me set up" in the assistant. The assistant runs the same steps through tools: it asks the questions, fills the forms, and asks for confirmation before saving each step. It never sees secrets typed into key fields; those fields stay as normal forms. Before AI is connected, onboarding is plain forms only.
