import type { Role } from "@/lib/auth/session";

// The Settings rail (docs/SETTINGS.md). `phase` marks sections whose engines
// have not shipped yet; they show what is coming instead of a dead link.
export type SettingsSection = {
  id: string;
  label: string;
  description: string;
  group: string;
  roles: readonly Role[];
  phase?: number;
};

const ADMINS = ["owner", "admin"] as const;

export const SETTINGS_SECTIONS: SettingsSection[] = [
  { id: "company", label: "Company", group: "Company", roles: ADMINS, description: "Profile, branding, theme and company fields." },
  { id: "users", label: "Users and roles", group: "Company", roles: ADMINS, description: "Who can sign in and what they can do." },
  { id: "pipelines", label: "Boards and workflows", group: "Work", roles: ADMINS, phase: 1, description: "Sales, production and billing boards, and workflows per job type." },
  { id: "fields", label: "Fields and records", group: "Work", roles: ADMINS, description: "Custom fields and extension manifests." },
  { id: "templates", label: "Templates", group: "Work", roles: ADMINS, phase: 2, description: "Email, SMS, estimate, proposal and form templates." },
  { id: "products", label: "Products and pricing", group: "Work", roles: ADMINS, phase: 2, description: "Materials, labor, markups and supplier price sheets." },
  { id: "automations", label: "Automations", group: "Work", roles: ADMINS, phase: 1, description: "When this happens, do that. The agent can write these for you." },
  { id: "lead-capture", label: "Lead capture", group: "Connect", roles: ADMINS, phase: 1, description: "Website chatbot, web forms and lead sources." },
  { id: "integrations", label: "Integrations and providers", group: "Connect", roles: ADMINS, phase: 1, description: "Your own keys for AI, email, SMS, voice, payments and calendar." },
  { id: "ai", label: "AI", group: "Connect", roles: ADMINS, phase: 2, description: "Default models, feedback capture and training-data sharing." },
  { id: "extensions", label: "Extensions", group: "Connect", roles: ADMINS, phase: 2, description: "Agent-built extensions, versions and rollbacks." },
  { id: "data", label: "Data", group: "Data and security", roles: ADMINS, phase: 1, description: "CSV import and export, backups, duplicates and trash." },
  { id: "notifications", label: "Notifications", group: "Data and security", roles: ["owner", "admin", "manager", "sales", "field", "viewer"], phase: 1, description: "What you get told about, and where." },
  { id: "security", label: "Security", group: "Data and security", roles: ADMINS, phase: 1, description: "Sessions, two-factor, audit log and API keys." },
  { id: "license", label: "License and updates", group: "Install", roles: ["owner"], description: "Your license and update entitlement." },
  { id: "system", label: "System", group: "Install", roles: ["owner"], phase: 1, description: "Health, storage and backup schedule." },
];

export const sectionsFor = (role: Role) => SETTINGS_SECTIONS.filter((s) => s.roles.includes(role));
export const findSection = (id: string) => SETTINGS_SECTIONS.find((s) => s.id === id);
