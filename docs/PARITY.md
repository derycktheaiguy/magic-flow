# JobNimbus Parity and Beyond

Target: match JobNimbus on the features contractors use every day, then beat it where Magic Flow is structurally different (AI on the client's own key, agent-built extensions, self-hosting, general-contractor project depth, one-time license).

JobNimbus feature list taken from its public product pages and app store listings, checked 2026-11-01. Re-check before a sales demo; their list changes.

## Parity checklist

| Area | JobNimbus has | Magic Flow answer | Phase |
|---|---|---|---|
| Leads | Lead tracking, lead sources | Contacts + one intake funnel (manual, CSV, chatbot, voice agent) | 1 |
| Boards | Sales, production, and billing boards | Pipelines with `kind` sales / production / billing, drag and drop | 1 |
| Workflows | Custom workflows per job type | Job workflows per job type in Settings | 1 |
| Automations | "When X, do Y" sales and production automations | Automations engine (Tier 1 extension format), agent can write them | 1 basic, 2 full |
| Contacts and jobs | Contact and job records, notes, @mentions | Contacts, companies, jobs, notes with @mentions and pinned notes, alternate contact people on every client | 1 |
| Tasks | Tasks that trigger automations | Tasks with automation triggers | 1 |
| Scheduling | Calendar, appointment reminders | Native calendar, reminders through sequencing engine | 1 |
| Photos | Photos with annotations, photo reports, per-job photo feed | Document vault + camera capture + annotation + photo report PDF + photo feed on the job | 1 vault, 2 annotations |
| Forms | Inspection forms | Forms (Tier 1) with submissions on the job | 2 |
| Custom fields | Customizable records | Custom fields and custom record types | 1 |
| Estimates | Smart estimating from measurements | Estimates from product catalog, AI-suggested line items | 2 |
| Proposals | Proposals with photos, brochures, own documents, branded templates, contract, signatures, payment options | Proposal builder with branded templates, attached documents and brochures, e-signature capture and audit trail | 2 |
| Proposal options | Good-better-best options, 1-click upgrades, live proposal updates, in-person presentation mode | Option tiers on one proposal, homeowner picks or upgrades a tier, edits republish to the same link, full-screen present mode | 2 |
| Measurements | EagleView, HOVER ordering | Measurement adapter interface, import report to job | 3 |
| Material orders | Material orders from estimates, supplier catalogs, live pricing, direct ordering, delivery tracking | Material orders from estimates; supplier adapter interface with catalog, live pricing and delivery status | 2 orders, 3 suppliers |
| Work orders | Work orders to crews and subs, on calendar | Work orders assigned to crews/subcontractors, on calendar | 2 |
| Invoicing | Invoices from estimates in one click, automated payment reminders | Invoices from estimates, partial payments, credit memos; reminders through the sequencing engine | 2 |
| Payments | Card and ACH in-app, text to pay, down payments, next-day funding | Payments adapter (client's own processor account), pay link by SMS/email, deposit collected at signing; funding speed is set by the client's processor | 2 |
| A/R and finance reports | A/R insights, account reconciliation, financial reporting | A/R aging, payments reconciled against the processor, financial report set | 2 basic, 3 with accounting sync |
| Financing | Customer financing, payment calculator | Financing adapter interface | 3 |
| Accounting | QuickBooks two-way sync | Accounting adapter interface, QuickBooks first | 3 |
| Job costing | Profit tracker with bills and expenses | Budget vs actual per job and phase, expenses and bills | 2 basic, 3 full |
| Texting | Shared texting inbox, multiple numbers, message templates, assigned conversations, away coverage | Two-way SMS through messaging adapter, shared inbox with templates, conversation assignment and reassignment when a user is away | 2 |
| Email | Send and receive with homeowners and adjusters, attachments, CC/BCC, automated emailing | Email adapter with attachments and CC/BCC, logged to timeline; automated emails through the sequencing engine | 2 |
| Reviews | Review requests | Review-request step in the sequencing engine after job completion, linking to the client's review profiles | 2 |
| Caller ID | Greets known callers | Caller lookup through voice adapter | 3 |
| Customer sharing | Live job link for customers and partners | Job share link (tokenized, read-only portal) | 2 |
| Reports | Reports and efficiency reports, KPI tiles, library of prebuilt dashboards | SQL reports + AI summary, custom report widgets, KPI tiles by week/month/quarter/year with filters, prebuilt dashboard set (sales, close rates, pipeline, estimates, A/R, profit, production, tasks) | 1 tiles, 2 full |
| Commissions | Commission tracking and payouts | Commission rules per rep or role, earned on paid invoices, payout report | 2 |
| Search and quick add | Global search (Ctrl K), + menu for contact, job, task, board | Command palette that searches every record and runs actions; same quick add | 1 |
| Tasks | My Tasks list, priority, assignees, related jobs and contacts | Today, overdue and upcoming groups, one-tap complete, snooze, AI suggests follow-up tasks from notes | 1 |
| Mobile | iOS and Android apps, offline | Installable PWA, offline shell, camera, voice-fill | 1 shell, 2 polish |
| Notifications | Notification center | In-app, email, SMS notifications per user | 1 |
| Data in/out | Import and export | CSV import with mapping, dedupe, dry run, undo; CSV export; full backup | 1 |

Not a parity item: JobNimbus Marketing (websites, SEO, paid ads) is an agency service, not software. Horizon Hub Media can offer the equivalent alongside the license.

## Salesforce-grade features

The functions that make a buyer comparing us with JobNimbus say "this is a real CRM". Every row is a planned yes.

| Salesforce feature | Magic Flow version | Phase |
|---|---|---|
| Forecasting | Deal value × stage win chance = expected revenue by month and quarter, per rep and company; win chances learned from the org's own history once there is enough of it | 1 basic, 2 learned |
| Lead assignment rules | New leads auto-assigned by area, job type, source or round-robin, with a fallback owner | 1 |
| Duplicate management | Matching rules on phone, email, address and name; warns on create, blocks or merges on import, merge screen that keeps all history | 1 |
| Validation rules | Rules per stage ("can't move to Won without a signed contract"), set in Settings, enforced in the data layer | 1 |
| Approval processes | Discounts over a set percent, change orders and refunds route to an approver with notify, approve, reject and history | 2 |
| Field history tracking | Chosen fields record old value, new value, who and when; shown as a History tab on the record | 1 |
| Report and dashboard builder | Drag-and-drop reports and saved dashboards per person, shared or private | 2 |
| Saved list views | Saved filters and columns per person, shareable ("My hot leads", "Jobs waiting on materials") | 1 |
| Mass update | Select many records, change owner, stage or tags, add to a sequence; audited | 1 |
| Roles and record visibility | Roles exist; adds sharing rules: reps see their own records, managers their team, owners everything, enforced by RLS policies | 1 |
| Flow automation | Automations engine with a visual builder; the agent can write flows | 1 basic, 2 visual |
| Einstein AI | Lead scoring, next best action, drafting, agent memory, red flags, ask your data; on the client's own key or fully local | 1 to 3 |

## What the JobNimbus screens show (reviewed 2026-11-02)

From the owner's screenshots of a live JobNimbus account:

- **Top menu with a + quick-add and Ctrl K search.** Matched by our top-menu option; add the command palette and quick add.
- **My Tasks** is a long flat list where year-old tasks still sit open. Ours groups by overdue, today and upcoming, completes in one tap, and lets AI propose follow-ups from notes.
- **Jobs list** is a 20-column table that scrolls sideways. People type alternate phone numbers into the description field because there is no place for them. Ours has alternate contact people, chosen columns, saved views, a Days in status highlight, and cards on phones.
- **Insights** shows leads, sold, close rate and estimating conversion for last week, month, quarter and year, filtered by rep, source and job type. Worth matching, plus change versus the prior period and a forecast. Their lead counts render as "8.00"; polish matters.
- **Calendar** is a plain month grid. Ours adds rep and crew lanes, drag to reschedule, color by stage, and links to the job.
- **Analytics** is a library of about 20 prebuilt dashboards. Our report set must cover the same ground; commissions was a gap and is now a row above.
- **Their AI agent** sits inside Analytics and answers report questions. Ours is in every screen, reads the notes, remembers across conversations, acts with confirmation, and runs on the client's own key.

## Where Magic Flow goes beyond

- **Insurance claim workflow** built in: carrier, claim number, adjuster, deductible, RCV/ACV, supplements. Written from real field experience with insurance restoration work.
- **AI on the client's own key or fully local:** lead scoring, document extraction, stage-aware drafting, ask-your-data, estimate assist, next best action.
- **Agent-built extensions:** a missing feature is a request to the agent, not a feature request to a vendor.
- **Inbound voice AI agent** that answers the phone and creates the lead.
- **Website chatbot** that qualifies leads into the same funnel.
- **General contractor depth:** phases, phase budgets, change orders with approvals, document versions, toward Procore.
- **Own your data and your install:** self-hosted or the client's own cloud account, full backup export, no per-seat subscription.
