import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  customType,
  date,
  foreignKey,
  index,
  inet,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgPolicy,
  pgRole,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

// The non-owner role the app connects through. Created by the install
// (docker/initdb) and by migration 0000 for other environments.
export const appRole = pgRole("mf_app").existing();

const currentOrg = sql`organization_id = app.current_org()`;

const timestamps = {
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
};

export const themeEnum = pgEnum("theme", [
  "blue",
  "mint_green",
  "light_purple",
  "brown",
  "red",
  "gunmetal_gray",
  "dark",
]);

export const roleEnum = pgEnum("user_role", ["owner", "admin", "manager", "sales", "field", "viewer"]);

// Where a person wants the main navigation on desktop: a left sidebar or a top bar.
export const navLayoutEnum = pgEnum("nav_layout", ["sidebar", "top"]);

export const customFieldEntityEnum = pgEnum("custom_field_entity", [
  "organization",
  "company",
  "contact",
  "opportunity",
  "job",
  "task",
  "estimate",
  "custom_object",
]);

export const customFieldTypeEnum = pgEnum("custom_field_type", [
  "text",
  "long_text",
  "number",
  "money",
  "date",
  "datetime",
  "picklist",
  "multi_select",
  "checkbox",
  "user",
  "file",
  "url",
  "phone",
  "email",
]);

// A. Tenancy and identity

export const organizations = pgTable(
  "organizations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    slug: text("slug").notNull().unique(),
    plan: text("plan").notNull().default("license"),
    brandName: text("brand_name"),
    brandLogoUrl: text("brand_logo_url"),
    brandPrimaryHex: text("brand_primary_hex"),
    brandAccentHex: text("brand_accent_hex"),
    defaultTheme: themeEnum("default_theme").notNull().default("blue"),
    customDomain: text("custom_domain"),
    settings: jsonb("settings").notNull().default({}),
    customFields: jsonb("custom_fields").notNull().default({}),
    ...timestamps,
  },
  () => [
    pgPolicy("organizations_tenant_isolation", {
      to: appRole,
      using: sql`id = app.current_org()`,
      withCheck: sql`id = app.current_org()`,
    }),
  ],
);

// Local auth identities. Not org-scoped and not readable by the app role at
// all: login and session lookup go through security definer functions.
export const authUsers = pgTable("auth_users", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  ...timestamps,
}).enableRLS();

export const profiles = pgTable(
  "profiles",
  {
    id: uuid("id")
      .primaryKey()
      .references(() => authUsers.id, { onDelete: "cascade" }),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id),
    email: text("email").notNull(),
    fullName: text("full_name").notNull(),
    phone: text("phone"),
    avatarUrl: text("avatar_url"),
    role: roleEnum("role").notNull().default("viewer"),
    themeOverride: themeEnum("theme_override"),
    navLayout: navLayoutEnum("nav_layout").notNull().default("sidebar"),
    isActive: boolean("is_active").notNull().default(true),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    unique("profiles_org_id").on(t.organizationId, t.id),
    pgPolicy("profiles_tenant_isolation", { to: appRole, using: currentOrg, withCheck: currentOrg }),
  ],
);

export const sessions = pgTable("sessions", {
  // sha-256 of the cookie token; the raw token never touches the database
  tokenHash: text("token_hash").primaryKey(),
  profileId: uuid("profile_id")
    .notNull()
    .references(() => profiles.id, { onDelete: "cascade" }),
  organizationId: uuid("organization_id")
    .notNull()
    .references(() => organizations.id),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}).enableRLS();

// Append-only for the app role: select and insert, never update or delete.
export const auditLog = pgTable(
  "audit_log",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id),
    actorId: uuid("actor_id").references(() => profiles.id),
    action: text("action").notNull(),
    entityType: text("entity_type"),
    entityId: text("entity_id"),
    metadata: jsonb("metadata").notNull().default({}),
    ip: inet("ip"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  () => [
    pgPolicy("audit_log_select", { for: "select", to: appRole, using: currentOrg }),
    pgPolicy("audit_log_insert", { for: "insert", to: appRole, withCheck: currentOrg }),
  ],
);

// Install-level state, one row. Owner role only.
export const appSettings = pgTable(
  "app_settings",
  {
    id: integer("id").primaryKey().default(1),
    license: jsonb("license"),
    coreVersion: text("core_version").notNull().default("0.0.0"),
    sdkVersion: text("sdk_version").notNull().default("1.0.0"),
    lastUpdateAt: timestamp("last_update_at", { withTimezone: true }),
    backupConfig: jsonb("backup_config").notNull().default({}),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  () => [
    pgPolicy("app_settings_owner_only", {
      to: appRole,
      using: sql`app.current_user_role() = 'owner'`,
      withCheck: sql`app.current_user_role() = 'owner' and id = 1`,
    }),
  ],
);

// J. Extensions and customization (Phase 0 extension point)

export const customFieldDefs = pgTable(
  "custom_field_defs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id),
    entity: customFieldEntityEnum("entity").notNull(),
    customObjectDefId: uuid("custom_object_def_id"),
    key: text("key").notNull(),
    label: text("label").notNull(),
    type: customFieldTypeEnum("type").notNull(),
    options: jsonb("options").notNull().default({}),
    required: boolean("required").notNull().default(false),
    position: integer("position").notNull().default(0),
    extensionId: uuid("extension_id"),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("custom_field_defs_org_entity_key").on(t.organizationId, t.entity, t.key),
    pgPolicy("custom_field_defs_tenant_isolation", { to: appRole, using: currentOrg, withCheck: currentOrg }),
  ],
);

// B. CRM

// References between org-scoped tables include organization_id, so a row can
// never point at another organization's row (foreign key checks skip RLS).

// ---------------------------------------------------------------------------
// CSV import batches. Every row an import creates carries import_batch_id so
// the whole batch can be undone.

export const importStatusEnum = pgEnum("import_status", ["uploaded", "mapped", "running", "done", "failed", "rolled_back"]);
export const importEntityEnum = pgEnum("import_entity", ["contact", "company", "opportunity", "job", "task"]);

export const importJobs = pgTable(
  "import_jobs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id),
    entity: importEntityEnum("entity").notNull(),
    fileName: text("file_name").notNull(),
    fileKey: text("file_key").notNull(),
    headers: jsonb("headers").$type<string[]>().notNull().default([]),
    mapping: jsonb("mapping").$type<Record<string, string>>().notNull().default({}),
    dedupeRule: jsonb("dedupe_rule").$type<{ match: string[]; action: "skip" | "update" | "create" }>().notNull().default({ match: ["email", "phone"], action: "skip" }),
    status: importStatusEnum("status").notNull().default("uploaded"),
    rowsTotal: integer("rows_total").notNull().default(0),
    rowsCreated: integer("rows_created").notNull().default(0),
    rowsUpdated: integer("rows_updated").notNull().default(0),
    rowsSkipped: integer("rows_skipped").notNull().default(0),
    rowsFailed: integer("rows_failed").notNull().default(0),
    errorReportKey: text("error_report_key"),
    snapshotKey: text("snapshot_key"),
    createdBy: uuid("created_by"),
    ...timestamps,
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    rolledBackAt: timestamp("rolled_back_at", { withTimezone: true }),
  },
  (t) => [
    unique("import_jobs_org_id").on(t.organizationId, t.id),
    index("import_jobs_recent").on(t.organizationId, t.createdAt),
    foreignKey({ name: "import_jobs_creator_same_org", columns: [t.organizationId, t.createdBy], foreignColumns: [profiles.organizationId, profiles.id] }),
    check("import_jobs_keys_in_org", sql`${t.fileKey} like ${t.organizationId}::text || '/%'`),
    pgPolicy("import_jobs_tenant_isolation", { to: appRole, using: currentOrg, withCheck: currentOrg }),
  ],
);

// Saved column mappings. organization_id null marks a built-in preset.
export const importMappingPresets = pgTable(
  "import_mapping_presets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id").references(() => organizations.id),
    name: text("name").notNull(),
    entity: importEntityEnum("entity").notNull(),
    sourceSystem: text("source_system"),
    mapping: jsonb("mapping").$type<Record<string, string>>().notNull().default({}),
    ...timestamps,
  },
  () => [
    pgPolicy("import_mapping_presets_read", { for: "select", to: appRole, using: sql`organization_id is null or organization_id = app.current_org()` }),
    pgPolicy("import_mapping_presets_write", { for: "insert", to: appRole, withCheck: currentOrg }),
    pgPolicy("import_mapping_presets_update", { for: "update", to: appRole, using: currentOrg, withCheck: currentOrg }),
    pgPolicy("import_mapping_presets_delete", { for: "delete", to: appRole, using: currentOrg }),
  ],
);

export const companyTypeEnum = pgEnum("company_type", ["customer", "subcontractor", "supplier", "insurance_carrier", "other"]);
export const contactTypeEnum = pgEnum("contact_type", ["lead", "customer", "past_client"]);
export const lifecycleStageEnum = pgEnum("lifecycle_stage", [
  "new",
  "contacted",
  "qualified",
  "estimating",
  "proposal",
  "won",
  "lost",
  "dormant",
]);
export const contactSourceEnum = pgEnum("contact_source", ["website_chatbot", "voice_agent", "manual", "referral", "import", "other"]);
// How the company feels about working for a client again, and whether the
// client agreed to marketing. "do_not_service" keeps them out of every audience.
export const clientStandingEnum = pgEnum("client_standing", ["good", "watch", "do_not_service"]);
export const emailConsentEnum = pgEnum("email_consent", ["unknown", "subscribed", "unsubscribed"]);
export const smsConsentEnum = pgEnum("sms_consent", ["unknown", "consented", "opted_out"]);
export const activitySubjectEnum = pgEnum("activity_subject", ["contact", "company", "job", "opportunity", "property"]);
export const activityTypeEnum = pgEnum("activity_type", ["note", "call", "email", "sms", "meeting", "status_change", "system"]);

export type Address = { line1?: string; line2?: string; city?: string; state?: string; zip?: string };
// Other people to reach about the same client: spouse, tenant, property manager, adjuster.
export type AlternateContact = { name: string; relationship?: string; phone?: string; email?: string };

export const companies = pgTable(
  "companies",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id),
    name: text("name").notNull(),
    website: text("website"),
    phone: text("phone"),
    address: jsonb("address").$type<Address>().notNull().default({}),
    type: companyTypeEnum("type").notNull().default("customer"),
    industry: text("industry"),
    notes: text("notes"),
    customFields: jsonb("custom_fields").notNull().default({}),
    importBatchId: uuid("import_batch_id"),
    ...timestamps,
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (t) => [
    unique("companies_org_id").on(t.organizationId, t.id),
    foreignKey({ name: "companies_import_same_org", columns: [t.organizationId, t.importBatchId], foreignColumns: [importJobs.organizationId, importJobs.id] }),
    index("companies_org_name").on(t.organizationId, t.name),
    pgPolicy("companies_tenant_isolation", { to: appRole, using: currentOrg, withCheck: currentOrg }),
  ],
);

export const contacts = pgTable(
  "contacts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id),
    companyId: uuid("company_id"),
    firstName: text("first_name").notNull(),
    lastName: text("last_name"),
    email: text("email"),
    phone: text("phone"),
    secondaryPhone: text("secondary_phone"),
    alternateContacts: jsonb("alternate_contacts").$type<AlternateContact[]>().notNull().default([]),
    address: jsonb("address").$type<Address>().notNull().default({}),
    type: contactTypeEnum("type").notNull().default("lead"),
    lifecycleStage: lifecycleStageEnum("lifecycle_stage").notNull().default("new"),
    source: contactSourceEnum("source").notNull().default("manual"),
    ownerId: uuid("owner_id"),
    standing: clientStandingEnum("standing").notNull().default("good"),
    standingReason: text("standing_reason"),
    emailConsent: emailConsentEnum("email_consent").notNull().default("unknown"),
    smsConsent: smsConsentEnum("sms_consent").notNull().default("unknown"),
    consentUpdatedAt: timestamp("consent_updated_at", { withTimezone: true }),
    aiScore: numeric("ai_score", { precision: 5, scale: 2 }),
    customFields: jsonb("custom_fields").notNull().default({}),
    importBatchId: uuid("import_batch_id"),
    lastActivityAt: timestamp("last_activity_at", { withTimezone: true }),
    ...timestamps,
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (t) => [
    index("contacts_org_name").on(t.organizationId, t.lastName, t.firstName),
    index("contacts_org_stage").on(t.organizationId, t.lifecycleStage),
    index("contacts_company").on(t.companyId),
    unique("contacts_org_id").on(t.organizationId, t.id),
    index("contacts_import_batch").on(t.importBatchId),
    foreignKey({ name: "contacts_import_same_org", columns: [t.organizationId, t.importBatchId], foreignColumns: [importJobs.organizationId, importJobs.id] }),
    foreignKey({ name: "contacts_company_same_org", columns: [t.organizationId, t.companyId], foreignColumns: [companies.organizationId, companies.id] }),
    foreignKey({ name: "contacts_owner_same_org", columns: [t.organizationId, t.ownerId], foreignColumns: [profiles.organizationId, profiles.id] }),
    check("contacts_ai_score_range", sql`${t.aiScore} is null or ${t.aiScore} between 0 and 100`),
    pgPolicy("contacts_tenant_isolation", { to: appRole, using: currentOrg, withCheck: currentOrg }),
  ],
);

// Polymorphic timeline. subject_id has no foreign key; RLS still keeps every
// row inside its organization.
export const activities = pgTable(
  "activities",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id),
    actorId: uuid("actor_id"),
    subjectType: activitySubjectEnum("subject_type").notNull(),
    subjectId: uuid("subject_id").notNull(),
    type: activityTypeEnum("type").notNull().default("note"),
    body: text("body"),
    mentions: uuid("mentions").array().notNull().default(sql`'{}'::uuid[]`),
    pinned: boolean("pinned").notNull().default(false),
    metadata: jsonb("metadata").notNull().default({}),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull().defaultNow(),
    ...timestamps,
  },
  (t) => [
    unique("activities_org_id").on(t.organizationId, t.id),
    index("activities_subject").on(t.subjectType, t.subjectId, t.occurredAt),
    index("activities_mentions").using("gin", t.mentions),
    foreignKey({ name: "activities_actor_same_org", columns: [t.organizationId, t.actorId], foreignColumns: [profiles.organizationId, profiles.id] }),
    pgPolicy("activities_tenant_isolation", { to: appRole, using: currentOrg, withCheck: currentOrg }),
  ],
);

export const tags = pgTable(
  "tags",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id),
    name: text("name").notNull(),
    color: text("color"),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("tags_org_name").on(t.organizationId, sql`lower(${t.name})`),
    unique("tags_org_id").on(t.organizationId, t.id),
    pgPolicy("tags_tenant_isolation", { to: appRole, using: currentOrg, withCheck: currentOrg }),
  ],
);

export const taggables = pgTable(
  "taggables",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id),
    tagId: uuid("tag_id").notNull(),
    subjectType: activitySubjectEnum("subject_type").notNull(),
    subjectId: uuid("subject_id").notNull(),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("taggables_unique").on(t.tagId, t.subjectType, t.subjectId),
    foreignKey({ name: "taggables_tag_same_org", columns: [t.organizationId, t.tagId], foreignColumns: [tags.organizationId, tags.id] }).onDelete("cascade"),
    index("taggables_subject").on(t.subjectType, t.subjectId),
    pgPolicy("taggables_tenant_isolation", { to: appRole, using: currentOrg, withCheck: currentOrg }),
  ],
);

// ---------------------------------------------------------------------------
// Sales pipeline. Pipelines are the boards: sales boards hold opportunities,
// production and billing boards hold jobs once Projects lands.

export const pipelineKindEnum = pgEnum("pipeline_kind", ["sales", "production", "billing"]);
export const jobTypeEnum = pgEnum("job_type", [
  "remodel",
  "new_build",
  "deck",
  "roof",
  "insurance_roof",
  "light_commercial",
  "other",
  "siding",
  "gutters",
  "windows_doors",
  "painting",
  "fence",
  "concrete",
  "kitchen_bath",
  "flooring",
]);
export const opportunityStatusEnum = pgEnum("opportunity_status", ["open", "won", "lost"]);

export const pipelines = pgTable(
  "pipelines",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id),
    name: text("name").notNull(),
    kind: pipelineKindEnum("kind").notNull().default("sales"),
    jobType: jobTypeEnum("job_type"),
    isDefault: boolean("is_default").notNull().default(false),
    position: integer("position").notNull().default(0),
    ...timestamps,
    archivedAt: timestamp("archived_at", { withTimezone: true }),
  },
  (t) => [
    unique("pipelines_org_id").on(t.organizationId, t.id),
    // One default board per kind.
    uniqueIndex("pipelines_one_default").on(t.organizationId, t.kind).where(sql`${t.isDefault}`),
    pgPolicy("pipelines_tenant_isolation", { to: appRole, using: currentOrg, withCheck: currentOrg }),
  ],
);

export const pipelineStages = pgTable(
  "pipeline_stages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id),
    pipelineId: uuid("pipeline_id").notNull(),
    name: text("name").notNull(),
    position: integer("position").notNull(),
    probabilityDefault: numeric("probability_default", { precision: 5, scale: 2 }).notNull().default("0"),
    isWon: boolean("is_won").notNull().default(false),
    isLost: boolean("is_lost").notNull().default(false),
    ...timestamps,
  },
  (t) => [
    index("pipeline_stages_pipeline").on(t.pipelineId, t.position),
    unique("pipeline_stages_org_pipeline_id").on(t.organizationId, t.pipelineId, t.id),
    foreignKey({ name: "pipeline_stages_pipeline_same_org", columns: [t.organizationId, t.pipelineId], foreignColumns: [pipelines.organizationId, pipelines.id] }).onDelete("cascade"),
    check("pipeline_stages_probability_range", sql`${t.probabilityDefault} between 0 and 100`),
    check("pipeline_stages_won_or_lost", sql`not (${t.isWon} and ${t.isLost})`),
    pgPolicy("pipeline_stages_tenant_isolation", { to: appRole, using: currentOrg, withCheck: currentOrg }),
  ],
);

export const opportunities = pgTable(
  "opportunities",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id),
    contactId: uuid("contact_id").notNull(),
    companyId: uuid("company_id"),
    pipelineId: uuid("pipeline_id").notNull(),
    stageId: uuid("stage_id").notNull(),
    title: text("title").notNull(),
    value: numeric("value", { precision: 14, scale: 2 }),
    probability: numeric("probability", { precision: 5, scale: 2 }),
    aiScore: numeric("ai_score", { precision: 5, scale: 2 }),
    expectedCloseDate: date("expected_close_date"),
    ownerId: uuid("owner_id"),
    status: opportunityStatusEnum("status").notNull().default("open"),
    lostReason: text("lost_reason"),
    stageEnteredAt: timestamp("stage_entered_at", { withTimezone: true }).notNull().defaultNow(),
    closedAt: timestamp("closed_at", { withTimezone: true }),
    customFields: jsonb("custom_fields").notNull().default({}),
    importBatchId: uuid("import_batch_id"),
    ...timestamps,
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (t) => [
    index("opportunities_board").on(t.pipelineId, t.stageId),
    index("opportunities_contact").on(t.contactId),
    unique("opportunities_org_id").on(t.organizationId, t.id),
    foreignKey({ name: "opportunities_stage_same_pipeline", columns: [t.organizationId, t.pipelineId, t.stageId], foreignColumns: [pipelineStages.organizationId, pipelineStages.pipelineId, pipelineStages.id] }),
    foreignKey({ name: "opportunities_contact_same_org", columns: [t.organizationId, t.contactId], foreignColumns: [contacts.organizationId, contacts.id] }),
    foreignKey({ name: "opportunities_company_same_org", columns: [t.organizationId, t.companyId], foreignColumns: [companies.organizationId, companies.id] }),
    foreignKey({ name: "opportunities_owner_same_org", columns: [t.organizationId, t.ownerId], foreignColumns: [profiles.organizationId, profiles.id] }),
    check("opportunities_value_positive", sql`${t.value} is null or ${t.value} >= 0`),
    check("opportunities_probability_range", sql`${t.probability} is null or ${t.probability} between 0 and 100`),
    pgPolicy("opportunities_tenant_isolation", { to: appRole, using: currentOrg, withCheck: currentOrg }),
  ],
);

// ---------------------------------------------------------------------------
// Document vault. Files live in S3-compatible storage (lib/storage); this
// table holds who they belong to. subject_id is polymorphic like activities,
// so RLS and the app layer keep it inside the organization.

export const docTypeEnum = pgEnum("doc_type", ["photo", "contract", "insurance", "estimate", "invoice", "blueprint", "permit", "other"]);

export const documents = pgTable(
  "documents",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id),
    subjectType: activitySubjectEnum("subject_type").notNull(),
    subjectId: uuid("subject_id").notNull(),
    storageKey: text("storage_key").notNull(),
    fileName: text("file_name").notNull(),
    mimeType: text("mime_type").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    docType: docTypeEnum("doc_type").notNull().default("other"),
    title: text("title"),
    version: integer("version").notNull().default(1),
    parentDocumentId: uuid("parent_document_id"),
    annotations: jsonb("annotations"),
    takenAt: timestamp("taken_at", { withTimezone: true }),
    geo: jsonb("geo"),
    uploadedBy: uuid("uploaded_by"),
    ...timestamps,
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (t) => [
    index("documents_subject").on(t.subjectType, t.subjectId, t.createdAt),
    uniqueIndex("documents_storage_key").on(t.storageKey),
    unique("documents_org_id").on(t.organizationId, t.id),
    foreignKey({ name: "documents_uploader_same_org", columns: [t.organizationId, t.uploadedBy], foreignColumns: [profiles.organizationId, profiles.id] }),
    foreignKey({ name: "documents_parent_same_org", columns: [t.organizationId, t.parentDocumentId], foreignColumns: [t.organizationId, t.id] }),
    check("documents_size_positive", sql`${t.sizeBytes} >= 0`),
    // Keys always start with the owning organization, so a row can never point at another tenant's file.
    check("documents_key_in_org", sql`${t.storageKey} like ${t.organizationId}::text || '/%'`),
    pgPolicy("documents_tenant_isolation", { to: appRole, using: currentOrg, withCheck: currentOrg }),
  ],
);

// ---------------------------------------------------------------------------
// Properties: the places work happens. One client (a landlord, a property
// manager, a business) can own many; every job belongs to one.

export const propertyTypeEnum = pgEnum("property_type", ["single_family", "multi_family", "rental", "condo_townhome", "commercial", "church_nonprofit", "land", "other"]);

export const properties = pgTable(
  "properties",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id),
    contactId: uuid("contact_id").notNull(),
    companyId: uuid("company_id"),
    name: text("name"),
    address: jsonb("address").$type<Address>().notNull().default({}),
    neighborhood: text("neighborhood"),
    type: propertyTypeEnum("type").notNull().default("single_family"),
    yearBuilt: integer("year_built"),
    accessNotes: text("access_notes"),
    notes: text("notes"),
    customFields: jsonb("custom_fields").notNull().default({}),
    importBatchId: uuid("import_batch_id"),
    ...timestamps,
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (t) => [
    unique("properties_org_id").on(t.organizationId, t.id),
    index("properties_contact").on(t.contactId),
    index("properties_zip").on(t.organizationId, sql`left(${t.address}->>'zip', 5)`),
    foreignKey({ name: "properties_contact_same_org", columns: [t.organizationId, t.contactId], foreignColumns: [contacts.organizationId, contacts.id] }),
    foreignKey({ name: "properties_company_same_org", columns: [t.organizationId, t.companyId], foreignColumns: [companies.organizationId, companies.id] }),
    check("properties_year_built", sql`${t.yearBuilt} is null or ${t.yearBuilt} between 1600 and 2200`),
    pgPolicy("properties_tenant_isolation", { to: appRole, using: currentOrg, withCheck: currentOrg }),
  ],
);

// Insurance adjusters: their own records, not client contacts. The same desk
// adjuster turns up on many claims, so one record serves every job they touch.
export const adjusters = pgTable(
  "adjusters",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id),
    carrierId: uuid("carrier_id"),
    name: text("name").notNull(),
    phone: text("phone"),
    phoneExt: text("phone_ext"),
    email: text("email"),
    ...timestamps,
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (t) => [
    unique("adjusters_org_id").on(t.organizationId, t.id),
    index("adjusters_org_name").on(t.organizationId, sql`lower(${t.name})`),
    foreignKey({ name: "adjusters_carrier_same_org", columns: [t.organizationId, t.carrierId], foreignColumns: [companies.organizationId, companies.id] }),
    pgPolicy("adjusters_tenant_isolation", { to: appRole, using: currentOrg, withCheck: currentOrg }),
  ],
);

// ---------------------------------------------------------------------------
// Projects: jobs move across production boards, split into phases, and carry
// tasks. Tasks also hang off deals and contacts for sales follow-ups.

// How the client pays. Insurance jobs carry the claim and its adjusters.
export const paymentMethodEnum = pgEnum("payment_method", ["cash", "financed", "insurance"]);
export const settlementBasisEnum = pgEnum("settlement_basis", ["acv", "rcv"]);
export const jobStatusEnum = pgEnum("job_status", ["planning", "scheduled", "in_progress", "on_hold", "complete", "cancelled"]);
export const phaseStatusEnum = pgEnum("phase_status", ["not_started", "in_progress", "done"]);
export const taskStatusEnum = pgEnum("task_status", ["todo", "in_progress", "blocked", "done"]);
export const taskPriorityEnum = pgEnum("task_priority", ["low", "normal", "high", "urgent"]);

export const jobs = pgTable(
  "jobs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id),
    contactId: uuid("contact_id").notNull(),
    companyId: uuid("company_id"),
    opportunityId: uuid("opportunity_id"),
    propertyId: uuid("property_id"),
    name: text("name").notNull(),
    jobNumber: integer("job_number").notNull(),
    pipelineId: uuid("pipeline_id").notNull(),
    stageId: uuid("stage_id").notNull(),
    billingStageId: uuid("billing_stage_id"),
    status: jobStatusEnum("status").notNull().default("planning"),
    type: jobTypeEnum("type").notNull().default("other"),
    siteAddress: jsonb("site_address").$type<Address>().notNull().default({}),
    contractValue: numeric("contract_value", { precision: 14, scale: 2 }),
    budget: numeric("budget", { precision: 14, scale: 2 }),
    startDate: date("start_date"),
    targetEndDate: date("target_end_date"),
    actualEndDate: date("actual_end_date"),
    description: text("description"),
    paymentMethod: paymentMethodEnum("payment_method"),
    carrierId: uuid("carrier_id"),
    claimNumber: text("claim_number"),
    policyNumber: text("policy_number"),
    dateOfLoss: date("date_of_loss"),
    deductible: numeric("deductible", { precision: 14, scale: 2 }),
    settlementBasis: settlementBasisEnum("settlement_basis"),
    fieldAdjusterId: uuid("field_adjuster_id"),
    deskAdjusterId: uuid("desk_adjuster_id"),
    supervisorAdjusterId: uuid("supervisor_adjuster_id"),
    ownerId: uuid("owner_id"),
    stageEnteredAt: timestamp("stage_entered_at", { withTimezone: true }).notNull().defaultNow(),
    customFields: jsonb("custom_fields").notNull().default({}),
    importBatchId: uuid("import_batch_id"),
    ...timestamps,
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (t) => [
    unique("jobs_org_id").on(t.organizationId, t.id),
    unique("jobs_org_number").on(t.organizationId, t.jobNumber),
    // One job per won deal.
    uniqueIndex("jobs_one_per_deal").on(t.opportunityId).where(sql`${t.opportunityId} is not null and ${t.deletedAt} is null`),
    index("jobs_board").on(t.pipelineId, t.stageId),
    index("jobs_contact").on(t.contactId),
    index("jobs_property").on(t.propertyId),
    foreignKey({ name: "jobs_property_same_org", columns: [t.organizationId, t.propertyId], foreignColumns: [properties.organizationId, properties.id] }),
    foreignKey({ name: "jobs_stage_same_pipeline", columns: [t.organizationId, t.pipelineId, t.stageId], foreignColumns: [pipelineStages.organizationId, pipelineStages.pipelineId, pipelineStages.id] }),
    foreignKey({ name: "jobs_contact_same_org", columns: [t.organizationId, t.contactId], foreignColumns: [contacts.organizationId, contacts.id] }),
    foreignKey({ name: "jobs_company_same_org", columns: [t.organizationId, t.companyId], foreignColumns: [companies.organizationId, companies.id] }),
    foreignKey({ name: "jobs_deal_same_org", columns: [t.organizationId, t.opportunityId], foreignColumns: [opportunities.organizationId, opportunities.id] }),
    foreignKey({ name: "jobs_owner_same_org", columns: [t.organizationId, t.ownerId], foreignColumns: [profiles.organizationId, profiles.id] }),
    foreignKey({ name: "jobs_carrier_same_org", columns: [t.organizationId, t.carrierId], foreignColumns: [companies.organizationId, companies.id] }),
    foreignKey({ name: "jobs_field_adjuster_same_org", columns: [t.organizationId, t.fieldAdjusterId], foreignColumns: [adjusters.organizationId, adjusters.id] }),
    foreignKey({ name: "jobs_desk_adjuster_same_org", columns: [t.organizationId, t.deskAdjusterId], foreignColumns: [adjusters.organizationId, adjusters.id] }),
    foreignKey({ name: "jobs_supervisor_same_org", columns: [t.organizationId, t.supervisorAdjusterId], foreignColumns: [adjusters.organizationId, adjusters.id] }),
    check("jobs_money_positive", sql`(${t.contractValue} is null or ${t.contractValue} >= 0) and (${t.budget} is null or ${t.budget} >= 0) and (${t.deductible} is null or ${t.deductible} >= 0)`),
    pgPolicy("jobs_tenant_isolation", { to: appRole, using: currentOrg, withCheck: currentOrg }),
  ],
);

export const jobPhases = pgTable(
  "job_phases",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id),
    jobId: uuid("job_id").notNull(),
    name: text("name").notNull(),
    position: integer("position").notNull(),
    status: phaseStatusEnum("status").notNull().default("not_started"),
    startDate: date("start_date"),
    endDate: date("end_date"),
    budget: numeric("budget", { precision: 14, scale: 2 }),
    ...timestamps,
  },
  (t) => [
    index("job_phases_job").on(t.jobId, t.position),
    unique("job_phases_org_id").on(t.organizationId, t.id),
    foreignKey({ name: "job_phases_job_same_org", columns: [t.organizationId, t.jobId], foreignColumns: [jobs.organizationId, jobs.id] }).onDelete("cascade"),
    pgPolicy("job_phases_tenant_isolation", { to: appRole, using: currentOrg, withCheck: currentOrg }),
  ],
);

export const tasks = pgTable(
  "tasks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id),
    subjectType: activitySubjectEnum("subject_type").notNull(),
    subjectId: uuid("subject_id").notNull(),
    phaseId: uuid("phase_id"),
    title: text("title").notNull(),
    description: text("description"),
    assigneeId: uuid("assignee_id"),
    createdBy: uuid("created_by"),
    status: taskStatusEnum("status").notNull().default("todo"),
    priority: taskPriorityEnum("priority").notNull().default("normal"),
    dueDate: date("due_date"),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    customFields: jsonb("custom_fields").notNull().default({}),
    importBatchId: uuid("import_batch_id"),
    ...timestamps,
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (t) => [
    index("tasks_subject").on(t.subjectType, t.subjectId),
    index("tasks_assignee_open").on(t.assigneeId, t.dueDate).where(sql`${t.status} <> 'done' and ${t.deletedAt} is null`),
    // The migration narrows this to ON DELETE SET NULL (phase_id) so the organization stays.
    foreignKey({ name: "tasks_phase_same_org", columns: [t.organizationId, t.phaseId], foreignColumns: [jobPhases.organizationId, jobPhases.id] }).onDelete("set null"),
    foreignKey({ name: "tasks_assignee_same_org", columns: [t.organizationId, t.assigneeId], foreignColumns: [profiles.organizationId, profiles.id] }),
    foreignKey({ name: "tasks_creator_same_org", columns: [t.organizationId, t.createdBy], foreignColumns: [profiles.organizationId, profiles.id] }),
    check("tasks_done_has_time", sql`(${t.status} = 'done') = (${t.completedAt} is not null)`),
    pgPolicy("tasks_tenant_isolation", { to: appRole, using: currentOrg, withCheck: currentOrg }),
  ],
);

// ---------------------------------------------------------------------------
// Native calendar. Times are stored in UTC and shown in the business time zone.

export const eventTypeEnum = pgEnum("event_type", ["appointment", "site_visit", "inspection", "install", "crew", "delivery", "follow_up", "meeting", "other"]);
export const attendeeResponseEnum = pgEnum("attendee_response", ["pending", "accepted", "declined"]);

export const calendarEvents = pgTable(
  "calendar_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id),
    title: text("title").notNull(),
    description: text("description"),
    type: eventTypeEnum("type").notNull().default("appointment"),
    subjectType: activitySubjectEnum("subject_type"),
    subjectId: uuid("subject_id"),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
    endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
    allDay: boolean("all_day").notNull().default(false),
    location: text("location"),
    createdBy: uuid("created_by"),
    ...timestamps,
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (t) => [
    index("calendar_events_range").on(t.organizationId, t.startsAt),
    index("calendar_events_subject").on(t.subjectType, t.subjectId),
    unique("calendar_events_org_id").on(t.organizationId, t.id),
    foreignKey({ name: "calendar_events_creator_same_org", columns: [t.organizationId, t.createdBy], foreignColumns: [profiles.organizationId, profiles.id] }),
    check("calendar_events_ends_after_start", sql`${t.endsAt} >= ${t.startsAt}`),
    check("calendar_events_subject_pair", sql`(${t.subjectType} is null) = (${t.subjectId} is null)`),
    pgPolicy("calendar_events_tenant_isolation", { to: appRole, using: currentOrg, withCheck: currentOrg }),
  ],
);

export const eventAttendees = pgTable(
  "event_attendees",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id),
    eventId: uuid("event_id").notNull(),
    profileId: uuid("profile_id"),
    externalName: text("external_name"),
    externalEmail: text("external_email"),
    response: attendeeResponseEnum("response").notNull().default("pending"),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("event_attendees_person").on(t.eventId, t.profileId).where(sql`${t.profileId} is not null`),
    index("event_attendees_profile").on(t.profileId),
    foreignKey({ name: "event_attendees_event_same_org", columns: [t.organizationId, t.eventId], foreignColumns: [calendarEvents.organizationId, calendarEvents.id] }).onDelete("cascade"),
    foreignKey({ name: "event_attendees_profile_same_org", columns: [t.organizationId, t.profileId], foreignColumns: [profiles.organizationId, profiles.id] }),
    check("event_attendees_someone", sql`${t.profileId} is not null or ${t.externalName} is not null or ${t.externalEmail} is not null`),
    pgPolicy("event_attendees_tenant_isolation", { to: appRole, using: currentOrg, withCheck: currentOrg }),
  ],
);

// ---------------------------------------------------------------------------
// Marketing audiences: saved filters over contacts. The Phase 2 campaign
// engine sends to them; for now they preview and export.

export type AudienceFilters = {
  types?: string[];
  stages?: string[];
  tagsAny?: string[];
  jobTypesDone?: string[];
  jobTypesNotDone?: string[];
  lastJobMonthsMin?: number;
  lastJobMonthsMax?: number;
  cities?: string[];
  zips?: string[];
  neighborhoods?: string[];
  propertyTypes?: string[];
  sources?: string[];
  channel?: "email" | "sms" | "mail" | "any";
  includeWatch?: boolean;
};

export const audiences = pgTable(
  "audiences",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id),
    name: text("name").notNull(),
    description: text("description"),
    filters: jsonb("filters").$type<AudienceFilters>().notNull().default({}),
    createdBy: uuid("created_by"),
    ...timestamps,
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (t) => [
    unique("audiences_org_id").on(t.organizationId, t.id),
    foreignKey({ name: "audiences_creator_same_org", columns: [t.organizationId, t.createdBy], foreignColumns: [profiles.organizationId, profiles.id] }),
    pgPolicy("audiences_tenant_isolation", { to: appRole, using: currentOrg, withCheck: currentOrg }),
  ],
);

// ---------------------------------------------------------------------------
// AI. Every model call goes through lib/ai/gateway using the organization's
// own provider (BYOK). Keys are encrypted at rest and never leave the server.

export const aiProviderEnum = pgEnum("ai_provider", ["ollama", "ollama_cloud", "openai", "deepseek", "openrouter", "custom"]);
export const aiKindEnum = pgEnum("ai_kind", ["chat", "embedding"]);
export const aiRoleEnum = pgEnum("ai_role", ["system", "user", "assistant", "tool"]);

export const aiProviderConfigs = pgTable(
  "ai_provider_configs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id),
    label: text("label").notNull(),
    provider: aiProviderEnum("provider").notNull(),
    baseUrl: text("base_url").notNull(),
    apiKeyEnc: text("api_key_enc"),
    keyHint: text("key_hint"),
    model: text("model").notNull(),
    kind: aiKindEnum("kind").notNull().default("chat"),
    isDefault: boolean("is_default").notNull().default(false),
    lastTestedAt: timestamp("last_tested_at", { withTimezone: true }),
    lastTestOk: boolean("last_test_ok"),
    lastTestMessage: text("last_test_message"),
    createdBy: uuid("created_by"),
    ...timestamps,
  },
  (t) => [
    unique("ai_provider_configs_org_id").on(t.organizationId, t.id),
    uniqueIndex("ai_provider_configs_one_default").on(t.organizationId, t.kind).where(sql`${t.isDefault}`),
    foreignKey({ name: "ai_provider_configs_creator_same_org", columns: [t.organizationId, t.createdBy], foreignColumns: [profiles.organizationId, profiles.id] }),
    pgPolicy("ai_provider_configs_tenant_isolation", { to: appRole, using: currentOrg, withCheck: currentOrg }),
  ],
);

// Assistant chats are private to the person who had them.
const ownChat = sql`organization_id = app.current_org() and profile_id = app.current_profile()`;

export const aiConversations = pgTable(
  "ai_conversations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id),
    profileId: uuid("profile_id").notNull(),
    title: text("title").notNull().default("New chat"),
    subjectType: activitySubjectEnum("subject_type"),
    subjectId: uuid("subject_id"),
    ...timestamps,
  },
  (t) => [
    unique("ai_conversations_org_id").on(t.organizationId, t.id),
    index("ai_conversations_mine").on(t.profileId, t.updatedAt),
    foreignKey({ name: "ai_conversations_profile_same_org", columns: [t.organizationId, t.profileId], foreignColumns: [profiles.organizationId, profiles.id] }),
    pgPolicy("ai_conversations_owner", { to: appRole, using: ownChat, withCheck: ownChat }),
  ],
);

export const aiMessages = pgTable(
  "ai_messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id),
    conversationId: uuid("conversation_id").notNull(),
    role: aiRoleEnum("role").notNull(),
    content: text("content").notNull(),
    tokens: integer("tokens"),
    modelUsed: text("model_used"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("ai_messages_conversation").on(t.conversationId, t.createdAt),
    foreignKey({ name: "ai_messages_conversation_same_org", columns: [t.organizationId, t.conversationId], foreignColumns: [aiConversations.organizationId, aiConversations.id] }).onDelete("cascade"),
    // Only messages in the caller's own conversations.
    pgPolicy("ai_messages_owner", {
      to: appRole,
      using: sql`organization_id = app.current_org() and exists (select 1 from ai_conversations c where c.id = conversation_id and c.profile_id = app.current_profile())`,
      withCheck: sql`organization_id = app.current_org() and exists (select 1 from ai_conversations c where c.id = conversation_id and c.profile_id = app.current_profile())`,
    }),
  ],
);

// ---------------------------------------------------------------------------
// Agent memory (AI_FEATURES 12). Durable facts the assistant learned from
// notes, each citing its source, reviewable and correctable by people.

export const aiMemoryScopeEnum = pgEnum("ai_memory_scope", ["org", "contact", "company", "job", "profile"]);
export const aiMemoryKindEnum = pgEnum("ai_memory_kind", ["fact", "preference", "pattern", "warning"]);
export const aiMemorySourceEnum = pgEnum("ai_memory_source", ["note", "outcome", "conversation", "user"]);
export const aiMemoryStatusEnum = pgEnum("ai_memory_status", ["active", "rejected", "superseded"]);
export const embeddingOwnerEnum = pgEnum("embedding_owner", ["contact", "job", "document", "activity", "note", "ai_memory"]);
export const noteExtractionStatusEnum = pgEnum("note_extraction_status", ["pending", "running", "done", "failed"]);

export const aiMemories = pgTable(
  "ai_memories",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id),
    scope: aiMemoryScopeEnum("scope").notNull(),
    subjectId: uuid("subject_id"),
    kind: aiMemoryKindEnum("kind").notNull().default("fact"),
    body: text("body").notNull(),
    // { activityIds: [...] } for now; outcome ids join in Phase 2.
    evidence: jsonb("evidence").notNull().default({}),
    support: integer("support").notNull().default(1),
    contradict: integer("contradict").notNull().default(0),
    confidence: numeric("confidence", { precision: 3, scale: 2 }).notNull().default("0.70"),
    source: aiMemorySourceEnum("source").notNull().default("note"),
    status: aiMemoryStatusEnum("status").notNull().default("active"),
    supersededBy: uuid("superseded_by"),
    confirmedBy: uuid("confirmed_by"),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
    useCount: integer("use_count").notNull().default(0),
    ...timestamps,
  },
  (t) => [
    unique("ai_memories_org_id").on(t.organizationId, t.id),
    index("ai_memories_subject").on(t.scope, t.subjectId, t.status),
    check("ai_memories_subject_scope", sql`(${t.scope} = 'org') = (${t.subjectId} is null)`),
    check("ai_memories_confidence_range", sql`${t.confidence} between 0 and 1`),
    foreignKey({ name: "ai_memories_confirmer_same_org", columns: [t.organizationId, t.confirmedBy], foreignColumns: [profiles.organizationId, profiles.id] }),
    // The migration narrows this to ON DELETE SET NULL (superseded_by) so the organization stays.
    foreignKey({ name: "ai_memories_superseded_same_org", columns: [t.organizationId, t.supersededBy], foreignColumns: [t.organizationId, t.id] }).onDelete("set null"),
    pgPolicy("ai_memories_tenant_isolation", { to: appRole, using: currentOrg, withCheck: currentOrg }),
  ],
);

// pgvector without a fixed size: each install picks its own embedding model
// (nomic-embed-text is 768 numbers, OpenAI small is 1536). Rows record the
// model, and search only compares vectors from the same model.
const vector = customType<{ data: number[]; driverData: string }>({
  dataType: () => "vector",
  toDriver: (v) => `[${v.join(",")}]`,
  fromDriver: (v) => JSON.parse(v),
});

export const embeddings = pgTable(
  "embeddings",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id),
    ownerType: embeddingOwnerEnum("owner_type").notNull(),
    ownerId: uuid("owner_id").notNull(),
    chunk: text("chunk").notNull(),
    embedding: vector("embedding").notNull(),
    model: text("model").notNull(),
    dims: integer("dims").notNull(),
    metadata: jsonb("metadata").notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("embeddings_owner_model").on(t.organizationId, t.ownerType, t.ownerId, t.model),
    index("embeddings_model").on(t.organizationId, t.model, t.ownerType),
    pgPolicy("embeddings_tenant_isolation", { to: appRole, using: currentOrg, withCheck: currentOrg }),
  ],
);

// The Postgres-backed queue of notes waiting for fact extraction. A row is
// written in the same transaction as the note, so nothing is missed if the
// server restarts before the model call.
export const noteExtractions = pgTable(
  "note_extractions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id),
    activityId: uuid("activity_id").notNull(),
    status: noteExtractionStatusEnum("status").notNull().default("pending"),
    attempts: integer("attempts").notNull().default(0),
    memoryCount: integer("memory_count").notNull().default(0),
    error: text("error"),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("note_extractions_activity").on(t.organizationId, t.activityId),
    index("note_extractions_status").on(t.organizationId, t.status, t.updatedAt),
    foreignKey({ name: "note_extractions_activity_same_org", columns: [t.organizationId, t.activityId], foreignColumns: [activities.organizationId, activities.id] }).onDelete("cascade"),
    pgPolicy("note_extractions_tenant_isolation", { to: appRole, using: currentOrg, withCheck: currentOrg }),
  ],
);
