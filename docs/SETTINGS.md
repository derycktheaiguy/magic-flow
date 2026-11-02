# Settings

Magic Flow has a real, full Settings area, not scattered config screens. Clients run their own copy and configure it themselves, so Settings is where the product either feels finished or feels like a kit. Every section is role-gated, every change to a sensitive setting writes to `audit_log`, and no setting requires editing a config file.

## Layout

Left-rail navigation grouped into sections, a search box at the top ("tax", "SMS", "import"), and a right pane with the section. On a phone, the rail collapses into a list. Each section saves inline with a clear saved/failed state.

## Sections

### Company
- Company profile: name, address, phone, license numbers, logo.
- Branding and white-label: brand name, logo, primary and accent colors, custom domain, email sender name.
- Theme: organization default (blue, mint green, light purple, brown, red, gunmetal gray, dark). Users can override in their own profile.
- Menu position: each user picks a left side menu (default) or a top menu bar from the account menu. Phones always use the bottom tab bar.
- Business hours and time zone.
- Tax rates, default markup, payment terms.
- Numbering: prefixes and next numbers for jobs, estimates, invoices, change orders, work orders.

### Users and roles
- Invite, deactivate, reset access.
- Roles: owner, admin, manager, sales, field, viewer, plus custom roles with a permission matrix (view, create, edit, delete, export per entity).
- Crews and subcontractors: who can be assigned to work orders and see them on the calendar.

### Pipelines and workflows
- Sales pipeline stages, probabilities, lost reasons.
- Job workflows per job type (remodel, new build, deck, roof, light commercial, insurance roof). Each workflow is a board with its own statuses.
- Billing board statuses.

### Fields and records
- Custom fields per entity: text, number, money, date, picklist, multi-select, checkbox, user, file.
- Custom record types (Tier 1 extensions can also create these).
- Tags and picklists.

### Templates
- Email and SMS templates (stage-aware).
- Estimate and proposal layouts, contract and terms text.
- Forms: inspection checklists, intake forms.
- Document templates: work orders, material orders, invoices.

### Products and pricing
- Product and service catalog: materials, labor, units, cost, price, markup.
- Supplier list and price sheets (CSV import).

### Automations
- List, enable or disable, edit, and see run history for every automation.
- "Ask the agent" button to describe an automation in plain English.

### Lead capture
- Website chatbot widget: appearance, greeting, qualifying questions, embed code.
- Lead sources and the public intake key (rotate).
- Web forms with embed code.

### Integrations and providers (all BYOK)
- AI providers: base URL, key (write-only, masked after save), model, default chat and embedding, Test connection.
- Email, SMS, voice agent, payments, calendar sync, accounting sync. Each shows connected or not, test, and disconnect.

### AI
- Default chat and embedding models (also under Integrations and providers).
- Feedback capture on or off.
- Anonymized training-data sharing with the vendor: off by default; shows exactly what would be shared before the owner turns it on.

### Extensions
- Installed extensions: version, tier, permissions, status, last error, run log.
- Agent builder entry point.
- Roll back, disable, uninstall.
- Import and export `.mfx` extension files.

### Data
See "CSV import and export" below.
- Import CSV.
- Export CSV.
- Full backup export and restore.
- Duplicate finder and merge.
- Trash: restore soft-deleted records, permanent delete after a retention window (owner only, confirmed).

### Notifications
- Per user: in-app, email, SMS per event type (new lead, assigned, mention, payment received, task due).

### Security
- Active sessions, sign out everywhere.
- Two-factor authentication requirement.
- Audit log viewer with filters and CSV export.
- API keys for the client's own integrations (scoped, revocable).

### License and updates
- License status: licensed to, edition, update entitlement end date.
- Current version and what's new.
- Check for updates; update runs backup, migrate, extension tests, and automatic rollback on failure (see DEPLOYMENT).

### System (self-hosted installs)
- Health: database, storage, worker, queue depth, AI provider reachability.
- Storage usage.
- Backup schedule and destination.

## CSV import and export

Import is also the sales funnel's front door: a contractor switching from another CRM must be able to bring their book of business over in one sitting.

### Import
1. Pick the target: contacts, companies, opportunities, jobs, tasks, products, or a custom record type.
2. Upload a CSV (UTF-8 and common Excel encodings, up to a configurable size).
3. **Map columns.** Auto-match by header name and by saved mapping presets. Unmatched columns can be mapped to existing custom fields or create a new custom field on the spot. Presets for common competitor exports (JobNimbus and others) are built from real export files gathered from pilot clients, not guessed.
4. **Dedupe rules.** Match on email, phone, or name plus address. Choose: skip, update existing, or create new.
5. **Dry run.** Shows rows to create, rows to update, rows with errors, and a sample of the result. Nothing is written yet.
6. **Run.** Runs in the background worker for large files, with progress. Every row created is stamped with `import_batch_id`.
7. **Result.** Counts, plus a downloadable error CSV containing only the failed rows and the reason, ready to fix and re-import.
8. **Undo.** Owner or admin can roll back an entire import batch (created rows are removed, updated rows restored from the snapshot) within a retention window.

### Export
- Any list view exports to CSV with the current filters and columns, including custom fields.
- Per-entity full export.
- Full backup: a zip of every entity as CSV plus documents from storage, with a manifest. Restorable into a fresh install.
- Export permission is a role setting. Every export writes to `audit_log` (who, what, how many rows).
- Large exports run in the worker and notify when ready, with a signed download link that expires.

## Rules

- No setting lives only in an environment variable if a client might need to change it. Environment variables are for infrastructure (database URL, storage endpoint, master key).
- Provider keys are write-only in the UI and stored encrypted (see SCHEMA encryption note).
- Settings changes that affect security, money, or data (roles, providers, exports, deletes, license) write to `audit_log`.
