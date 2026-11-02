# Real-World Scenarios

The situations a general contractor actually runs into, and how Magic Flow handles each. Use it as a checklist before calling a phase done, and add to it whenever a client or pilot hits something new.

Status: **Built** (works today), **Planned** (on the roadmap, phase noted), **Gap** (found by this review and now added to ROADMAP.md).

## Clients and properties

| Situation | How Magic Flow handles it | Status |
|---|---|---|
| A landlord or investor owns 20 houses | One client with 20 properties; every job sits under its property and the client. Jobs typed with an address create or reuse the property, so no duplicate client entries. | Built |
| A business, HOA, church or school with several people to talk to | Company record with its contacts; properties and jobs roll up to the company page. | Built |
| Spouse, tenant, property manager or adjuster also needs calls | Up to six other contact people per client, searchable by name and phone. | Built |
| A property manager runs houses owned by other people | The manager is the client on those properties today. A separate owner and billing contact per property is needed. | Gap (Phase 2) |
| A client sells the house; the new owner calls about our old roof | The property keeps its job history. Moving a property to a new owner while keeping the history is needed for warranty calls. | Gap (Phase 2) |
| A repeat client wants work at another of their properties | Open their profile, press Add job, pick one of their properties or type a new address (saved as another of their properties). Everything stays under one name. | Built |
| Someone starts adding a client who is already here | New contact warns on the same email, phone, or first and last name, links to the existing client, and only adds a second entry when the user confirms it is a different person. Import catches duplicates too. | Built |
| Two entries for one person already exist | Merge that keeps all history. | Planned (Phase 1) |
| A client referred their neighbor | Source can be "referral", but not which client referred them or a reward to track. | Gap (Phase 2) |
| A client prefers Spanish, texts over calls, or only after 5pm | Not captured yet: preferred language, channel and best time to reach. | Gap (Phase 1) |
| A client never paid, or was a nightmare | Standing "do not serve" with a private reason, a red warning on the record, and kept off every marketing list. | Built |
| Two trades at the same house the same week | Two jobs on one property; both show on the calendar and the property page. | Built |

## Sales

| Situation | How Magic Flow handles it | Status |
|---|---|---|
| Lead comes from the website, a phone call, a canvasser or a walk-in | One intake for every channel: manual and import now, chatbot and voice agent later. | Built (manual, import), Planned (P1 intake, P2 chatbot, P3 voice) |
| Door-knocking after a storm, with reps in the field | Canvassing map with pins, territories and knock results feeding leads. | Gap (Phase 3) |
| Hundreds of storm leads in a few ZIP codes | Import with duplicate checks; lists filter by ZIP, city and neighborhood. | Built |
| Good, better, best options on one estimate | Option tiers, client picks or upgrades. | Planned (Phase 2) |
| Insurance claim: adjuster meeting, deductible, depreciation, supplements | Insurance claim record on the job; adjuster as other contact person; inspection on the calendar. | Planned (Phase 2) |
| Lead goes quiet; revive in spring | Lists of lost and dormant leads now; drip and seasonal campaigns with sending. | Built (lists), Planned (P2 sending) |
| Why are we losing deals? | Lost reason asked when a deal moves to Lost; reports group them. | Built (capture), Planned (P2 reports) |
| Roof now, kitchen next year for the same client | Many deals and jobs per client; cross-sell lists by work done and not done. | Built |
| Two reps split a commission | Commission rules per rep, including splits. | Planned (Phase 2, splits added) |
| Rep leaves the company | Bulk reassign their clients, deals, jobs and tasks when deactivating them. | Gap (Phase 1, with mass update) |

## Production

| Situation | How Magic Flow handles it | Status |
|---|---|---|
| Job uses subcontractors | Subs as companies now; work orders to subs on the calendar. | Built (records), Planned (P2 work orders) |
| Scope changes mid-job | Change orders with approval and signature. | Planned (Phase 3) |
| Permits and city inspections | Permit phase in trade templates, inspection events on the calendar, permit documents in the vault. | Built |
| Material deliveries | Delivery events on the calendar; material orders from estimates. | Built (scheduling), Planned (P2 orders) |
| Rain pushes everything back | Edit events and job dates; drag to reschedule. | Built (edit), Planned (drag) |
| Warranty callback three years later | Warranty term per job, expiry date, callback jobs linked to the original job and property. | Gap (Phase 2) |
| Job paused waiting on financing or an HOA | Job status "on hold"; days in stage shows how long. | Built |
| Who is on which crew this week | Team calendar view by person. Crews that are not app users (sub crews) need named crew records on events. | Built (users), Gap (Phase 2, crews) |
| Before and after photos | Photos per job and property, phone camera, viewer. Markup and photo report PDF later. | Built, Planned (P2 markup) |
| Big project with several phases and budgets | Phases with status and dates now; phase budgets versus actual. | Built (phases), Planned (P3 budgets) |
| No signal on the job site | Offline app shell; queue photos and notes offline and upload when back in signal. | Planned (P2), Gap (offline upload queue) |

## Money

| Situation | How Magic Flow handles it | Status |
|---|---|---|
| Deposit at signing | Deposit collected with the signed proposal. | Planned (Phase 2) |
| Progress billing or draws on a big job | Draw schedule on the job, invoice per draw. | Gap (Phase 2, added to invoicing) |
| Insurance check made out to the homeowner and the mortgage company | Track two-party checks and mortgage endorsement status on the claim. | Gap (Phase 2, added to insurance claims) |
| Client won't pay the final invoice | A/R aging, reminders through the sequencing engine, standing set to do not serve. Lien and notice deadlines (they vary by state) need tracking. | Planned (P2 A/R), Gap (P3 lien deadlines) |
| Financing | Financing adapter. | Planned (Phase 3) |
| Refund or credit | Credit memos. | Planned (Phase 2) |
| Different sales tax by city or county | Tax rates in Settings applied on estimates and invoices. | Planned (Phase 2) |

## Marketing and repeat work

| Situation | How Magic Flow handles it | Status |
|---|---|---|
| Offer gutters and siding to roof clients | Lists by work done and not done, months since last job. | Built |
| "We're working on your street" to the neighborhood | Lists by neighborhood, ZIP and city, matching where clients live and where they own property. A radius around an active job needs addresses turned into map points. | Built (by area), Gap (Phase 2, radius) |
| Yearly gutter cleaning, deck resealing every two years | Maintenance reminders per job type on an interval, sent through sequences. | Gap (Phase 2) |
| Review request after the final payment | Review step in the sequencing engine. | Planned (Phase 2) |
| Postcards and door hangers | CSV of mailing addresses now; printable templates later. | Built (CSV), Planned (P2 templates) |
| Someone unsubscribes | Email permission on the client; unsubscribed people never on an email list; automatic unsubscribe handling when sending lands. | Built (lists), Planned (P2 sending) |
| A landlord should only get rental-property offers | Lists by property type. | Built |

## Team, data and operations

| Situation | How Magic Flow handles it | Status |
|---|---|---|
| New hire who should only see their own leads | Roles now; record visibility by role. | Built (roles), Planned (P1 visibility) |
| Who changed this price? | Audit log now; field history shown on records. | Built (log), Planned (P1 history) |
| Switching from JobNimbus | Contacts import with column matching, duplicate checks, preview and undo. Jobs and deals import next. | Built (contacts), Planned (P1 jobs, deals) |
| Leaving Magic Flow some day | CSV export of contacts, companies, deals and jobs; full backup. | Built (CSV), Planned (P1 backup) |
| Running two businesses (TCF and HHM) | Separate organizations in one install, each walled off by row-level security. | Built (foundation), Planned (org switcher for the owner edition) |
| Working from home and from other offices | Cloud install reachable anywhere, with a local copy. | Planned (deployment, last) |
| The AI should remember what we learned about a client | Saving a note teaches the assistant lasting facts (who decides, budget, deadline, gate code, pets, text only), each citing its note and correctable by the team. Learning from won and lost deals comes next. | Built (from notes), Planned (P2 outcomes) |
| Spot leads that waste time | Red flags from behavior only, never protected traits. | Planned (Phase 2) |
