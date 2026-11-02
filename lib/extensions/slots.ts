// The places in the core UI where extensions may render. The core owns layout,
// theme and navigation; extensions only fill these slots (docs/EXTENSIONS.md).
export const UI_SLOTS = [
  "contact.tabs",
  "job.tabs",
  "opportunity.tabs",
  "record.actions",
  "dashboard.widgets",
  "nav.items",
  "settings.sections",
  "board.card_badges",
] as const;
export type UiSlot = (typeof UI_SLOTS)[number];
