import {
  pgTable,
  pgEnum,
  serial,
  bigserial,
  integer,
  bigint,
  varchar,
  text,
  boolean,
  date,
  timestamp,
  doublePrecision,
  jsonb,
  index,
  uniqueIndex,
  primaryKey,
} from "drizzle-orm/pg-core";
import type { VoiceSettings } from "@/lib/voice-commands";

export const userRoleEnum = pgEnum("user_role", ["admin", "employee"]);

export const systemSettings = pgTable("system_settings", {
  id: integer("id").primaryKey().default(1),
  setupCompleted: boolean("setup_completed").notNull().default(false),
  transportMode: varchar("transport_mode", { length: 8 }).notNull().default("http"),
  publicOrigin: varchar("public_origin", { length: 255 }),
  twoFactorPolicy: varchar("two_factor_policy", { length: 24 })
    .notNull()
    .default("off"),
  defaultTwoFactorMethod: varchar("default_two_factor_method", { length: 16 })
    .notNull()
    .default("totp"),
  smtpHost: varchar("smtp_host", { length: 255 }),
  smtpPort: integer("smtp_port"),
  smtpSecure: boolean("smtp_secure").notNull().default(false),
  smtpUser: varchar("smtp_user", { length: 255 }),
  smtpPass: text("smtp_pass"),
  smtpFrom: varchar("smtp_from", { length: 255 }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const permissionGroups = pgTable("permission_groups", {
  id: serial("id").primaryKey(),
  name: varchar("name", { length: 80 }).notNull().unique(),
  description: varchar("description", { length: 255 }),
  canExport: boolean("can_export").notNull().default(false),
  canBulkCopy: boolean("can_bulk_copy").notNull().default(false),
  canCopyRow: boolean("can_copy_row").notNull().default(false),
  canBulkImport: boolean("can_bulk_import").notNull().default(true),
  rankingScope: varchar("ranking_scope", { length: 16 }).notNull().default("self_only"),
  strictProjectIsolation: boolean("strict_project_isolation").notNull().default(false),
  scopeDomainHints: boolean("scope_domain_hints").notNull().default(true),
  maskUrls: boolean("mask_urls").notNull().default(false),
  maxPageSize: integer("max_page_size").notNull().default(50),
  historyDaysLimit: integer("history_days_limit").notNull().default(30),
  readRateLimitPerMin: integer("read_rate_limit_per_min").notNull().default(30),
  revealQuotaPerMin: integer("reveal_quota_per_min").notNull().default(15),
  watermarkEnabled: boolean("watermark_enabled").notNull().default(false),
  disablePrint: boolean("disable_print").notNull().default(true),
  bindSessionToIp: boolean("bind_session_to_ip").notNull().default(false),
  allowedCidrs: text("allowed_cidrs"),
  autoRevokeOnScrape: boolean("auto_revoke_on_scrape").notNull().default(false),
  canViewManage: boolean("can_view_manage").notNull().default(true),
  canViewBacklinks: boolean("can_view_backlinks").notNull().default(true),
  canViewContent: boolean("can_view_content").notNull().default(true),
  canViewProjectSecrets: boolean("can_view_project_secrets").notNull().default(false),
  canViewOutreach: boolean("can_view_outreach").notNull().default(false),
  canViewAgent: boolean("can_view_agent").notNull().default(false),
  canViewExchange: boolean("can_view_exchange").notNull().default(false),
  canViewMarket: boolean("can_view_market").notNull().default(false),
  canViewAccount: boolean("can_view_account").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const users = pgTable(
  "users",
  {
    id: serial("id").primaryKey(),
    username: varchar("username", { length: 64 }).notNull().unique(),
    displayName: varchar("display_name", { length: 120 }).notNull(),
    email: varchar("email", { length: 255 }),
    passwordHash: text("password_hash").notNull(),
    role: userRoleEnum("role").notNull().default("employee"),
    isPrimaryAdmin: boolean("is_primary_admin").notNull().default(false),
    isActive: boolean("is_active").notNull().default(true),
    twoFactorEnabled: boolean("two_factor_enabled").notNull().default(false),
    twoFactorMethod: varchar("two_factor_method", { length: 16 })
      .notNull()
      .default("totp"),
    totpSecret: text("totp_secret"),
    backupCodes: jsonb("backup_codes").$type<string[]>(),
    avatarData: text("avatar_data"),
    groupId: integer("group_id").references(() => permissionGroups.id, {
      onDelete: "set null",
    }),
    permissionOverrides: jsonb("permission_overrides").$type<Record<string, unknown>>(),
    voiceSettings: jsonb("voice_settings").$type<VoiceSettings | null>(),
    sessionVersion: integer("session_version").notNull().default(1),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("idx_users_role_active").on(table.role, table.isActive),
  ]
);

export const dataAuditLogs = pgTable(
  "data_audit_logs",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    userId: integer("user_id").references(() => users.id, { onDelete: "set null" }),
    username: varchar("username", { length: 64 }).notNull(),
    eventType: varchar("event_type", { length: 40 }).notNull(),
    detail: varchar("detail", { length: 300 }),
    ipAddress: varchar("ip_address", { length: 64 }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("idx_data_audit_logs_time").on(table.createdAt),
    index("idx_data_audit_logs_user_time").on(table.userId, table.createdAt),
  ]
);

export const emailOtpChallenges = pgTable(
  "email_otp_challenges",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    codeHash: varchar("code_hash", { length: 64 }).notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    consumedAt: timestamp("consumed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("idx_email_otp_user_time").on(table.userId, table.createdAt),
  ]
);

export const loginLogs = pgTable(
  "login_logs",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    userId: integer("user_id").references(() => users.id, { onDelete: "set null" }),
    username: varchar("username", { length: 64 }).notNull(),
    latitude: doublePrecision("latitude"),
    longitude: doublePrecision("longitude"),
    accuracy: doublePrecision("accuracy"),
    gpsSource: varchar("gps_source", { length: 32 })
      .notNull()
      .default("browser_gps"),
    ipAddress: varchar("ip_address", { length: 64 }).notNull(),
    userAgent: varchar("user_agent", { length: 300 }),
    status: varchar("status", { length: 32 }).notNull().default("success"),
    loggedInAt: timestamp("logged_in_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("idx_login_logs_user_time").on(table.userId, table.loggedInAt),
    index("idx_login_logs_time").on(table.loggedInAt),
    index("idx_login_logs_status_time").on(table.status, table.loggedInAt),
  ]
);

export const projects = pgTable(
  "projects",
  {
    id: serial("id").primaryKey(),
    name: varchar("name", { length: 160 }).notNull(),
    domain: varchar("domain", { length: 255 }).notNull().unique(),
    siteName: varchar("site_name", { length: 160 }),
    faviconUrl: text("favicon_url"),
    faviconData: text("favicon_data"),
    metaFetchedAt: timestamp("meta_fetched_at", { withTimezone: true }),
    reportToken: varchar("report_token", { length: 64 }).unique(),
    groupName: varchar("group_name", { length: 80 }),
    tags: jsonb("tags").$type<string[]>().notNull().default([]),
    status: varchar("status", { length: 16 }).notNull().default("active"),
    isActive: boolean("is_active").notNull().default(true),
    createdBy: integer("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("idx_projects_active_name").on(table.isActive, table.name),
  ]
);

export const domainMetadata = pgTable("domain_metadata", {
  domain: varchar("domain", { length: 255 }).primaryKey(),
  backlinkTypeId: integer("backlink_type_id").references(
    () => backlinkTypes.id,
    { onDelete: "set null" }
  ),
  siteName: varchar("site_name", { length: 160 }),
  faviconUrl: text("favicon_url"),
  faviconData: text("favicon_data"),
  fetchedAt: timestamp("fetched_at", { withTimezone: true }).notNull().defaultNow(),
});

export const domainBacklinkTypes = pgTable(
  "domain_backlink_types",
  {
    domain: varchar("domain", { length: 255 })
      .notNull()
      .references(() => domainMetadata.domain, { onDelete: "cascade" }),
    backlinkTypeId: integer("backlink_type_id")
      .notNull()
      .references(() => backlinkTypes.id, { onDelete: "cascade" }),
  },
  (table) => [
    primaryKey({ columns: [table.domain, table.backlinkTypeId] }),
    index("idx_domain_backlink_types_type").on(table.backlinkTypeId, table.domain),
  ]
);

export const backlinkLinkTypes = pgTable(
  "backlink_link_types",
  {
    backlinkId: bigint("backlink_id", { mode: "number" })
      .notNull()
      .references(() => backlinks.id, { onDelete: "cascade" }),
    backlinkTypeId: integer("backlink_type_id")
      .notNull()
      .references(() => backlinkTypes.id, { onDelete: "cascade" }),
  },
  (table) => [
    primaryKey({ columns: [table.backlinkId, table.backlinkTypeId] }),
    index("idx_backlink_link_types_type").on(table.backlinkTypeId, table.backlinkId),
  ]
);

export const projectAssignments = pgTable(
  "project_assignments",
  {
    id: serial("id").primaryKey(),
    projectId: integer("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    assignedBy: integer("assigned_by").references(() => users.id, {
      onDelete: "set null",
    }),
    assignedAt: timestamp("assigned_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("uq_project_assignments_proj_user").on(table.projectId, table.userId),
    index("idx_project_assignments_user").on(table.userId),
  ]
);

export const backlinkTypes = pgTable(
  "backlink_types",
  {
    id: serial("id").primaryKey(),
    name: varchar("name", { length: 80 }).notNull().unique(),
    color: varchar("color", { length: 24 }).notNull().default("blue"),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("idx_backlink_types_active_name").on(table.isActive, table.name),
  ]
);

export const targetLinks = pgTable(
  "target_links",
  {
    id: serial("id").primaryKey(),
    projectId: integer("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    url: text("url").notNull(),
    normalizedUrl: text("normalized_url").notNull(),
    urlHash: varchar("url_hash", { length: 64 }).notNull(),
    label: varchar("label", { length: 160 }),
    isActive: boolean("is_active").notNull().default(true),
    createdBy: integer("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("uq_target_links_project_hash").on(table.projectId, table.urlHash),
    index("idx_target_links_project_active").on(table.projectId, table.isActive),
  ]
);

export const backlinks = pgTable(
  "backlinks",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    projectId: integer("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    employeeId: integer("employee_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    backlinkTypeId: integer("backlink_type_id")
      .notNull()
      .references(() => backlinkTypes.id, { onDelete: "restrict" }),
    targetLinkId: integer("target_link_id")
      .notNull()
      .references(() => targetLinks.id, { onDelete: "cascade" }),
    publishedUrl: text("published_url").notNull(),
    publishedUrlHash: varchar("published_url_hash", { length: 64 }).notNull().unique(),
    backlinkDomain: varchar("backlink_domain", { length: 255 }).notNull(),
    publishDate: date("publish_date", { mode: "string" }).notNull(),
    isVisibleInReport: boolean("is_visible_in_report").notNull().default(true),
    httpStatus: integer("http_status"),
    httpStatusCheckedAt: timestamp("http_status_checked_at", { withTimezone: true }),
    httpError: varchar("http_error", { length: 160 }),
    anchorText: varchar("anchor_text", { length: 300 }),
    linkRel: varchar("link_rel", { length: 24 }),
    linkFound: boolean("link_found"),
    isNoindex: boolean("is_noindex").notNull().default(false),
    isCanonicalOk: boolean("is_canonical_ok"),
    canonicalUrl: text("canonical_url"),
    isRobotsBlocked: boolean("is_robots_blocked").notNull().default(false),
    qaStatus: varchar("qa_status", { length: 24 }).notNull().default("pending"),
    lostDetectedAt: timestamp("lost_detected_at", { withTimezone: true }),
    alertDismissed: boolean("alert_dismissed").notNull().default(false),
    versionCount: integer("version_count").notNull().default(1),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("idx_backlinks_pub_date_id").on(table.publishDate, table.id),
    index("idx_backlinks_emp_date_id").on(table.employeeId, table.publishDate, table.id),
    index("idx_backlinks_proj_date_id").on(table.projectId, table.publishDate, table.id),
    index("idx_backlinks_emp_proj_date").on(table.employeeId, table.projectId, table.publishDate),
    index("idx_backlinks_type_date").on(table.backlinkTypeId, table.publishDate),
    index("idx_backlinks_domain_date").on(table.backlinkDomain, table.publishDate),
    index("idx_backlinks_target_date").on(table.targetLinkId, table.publishDate),
    index("idx_backlinks_visible_date").on(table.isVisibleInReport, table.publishDate),
    index("idx_backlinks_http_check").on(table.httpStatusCheckedAt, table.id),
    index("idx_backlinks_created_id").on(table.createdAt, table.id),
    index("idx_backlinks_qa_status").on(table.qaStatus, table.publishDate),
    index("idx_backlinks_proj_month_vis").on(
      table.projectId,
      table.publishDate,
      table.isVisibleInReport
    ),
  ]
);

export const backlinkVersions = pgTable(
  "backlink_versions",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    backlinkId: bigint("backlink_id", { mode: "number" })
      .notNull()
      .references(() => backlinks.id, { onDelete: "cascade" }),
    versionNumber: integer("version_number").notNull(),
    oldData: jsonb("old_data").$type<Record<string, unknown>>().notNull(),
    newData: jsonb("new_data").$type<Record<string, unknown>>().notNull(),
    editedBy: integer("edited_by")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    editedAt: timestamp("edited_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("idx_backlink_versions_bid_ver").on(table.backlinkId, table.versionNumber),
  ]
);

export const targets = pgTable(
  "targets",
  {
    id: serial("id").primaryKey(),
    employeeId: integer("employee_id").references(() => users.id, { onDelete: "cascade" }),
    projectId: integer("project_id").references(() => projects.id, { onDelete: "cascade" }),
    backlinkTypeId: integer("backlink_type_id").references(() => backlinkTypes.id, {
      onDelete: "cascade",
    }),
    backlinkDomain: varchar("backlink_domain", { length: 255 }),
    targetLinkId: integer("target_link_id").references(() => targetLinks.id, {
      onDelete: "cascade",
    }),
    dailyTarget: integer("daily_target").notNull(),
    createdBy: integer("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("idx_targets_dims").on(
      table.employeeId,
      table.projectId,
      table.backlinkTypeId,
      table.backlinkDomain,
      table.targetLinkId
    ),
  ]
);

export const outreachMailboxes = pgTable(
  "outreach_mailboxes",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    label: varchar("label", { length: 80 }).notNull(),
    provider: varchar("provider", { length: 24 }).notNull().default("custom"),
    email: varchar("email", { length: 255 }).notNull(),
    fromName: varchar("from_name", { length: 120 }).notNull(),
    smtpHost: varchar("smtp_host", { length: 255 }).notNull(),
    smtpPort: integer("smtp_port").notNull().default(465),
    smtpSecure: boolean("smtp_secure").notNull().default(true),
    imapHost: varchar("imap_host", { length: 255 }).notNull(),
    imapPort: integer("imap_port").notNull().default(993),
    imapSecure: boolean("imap_secure").notNull().default(true),
    username: varchar("username", { length: 255 }).notNull(),
    encryptedPassword: text("encrypted_password").notNull(),
    dailyLimit: integer("daily_limit").notNull().default(30),
    sentToday: integer("sent_today").notNull().default(0),
    sentDate: varchar("sent_date", { length: 10 }),
    status: varchar("status", { length: 24 }).notNull().default("connected"),
    lastError: varchar("last_error", { length: 255 }),
    lastSyncedAt: timestamp("last_synced_at", { withTimezone: true }),
    isDefault: boolean("is_default").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("idx_outreach_mailboxes_user").on(table.userId, table.status),
  ]
);

export const outreachProspects = pgTable(
  "outreach_prospects",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id").references(() => users.id, { onDelete: "set null" }),
    mailboxId: integer("mailbox_id").references(() => outreachMailboxes.id, {
      onDelete: "set null",
    }),
    projectId: integer("project_id").references(() => projects.id, {
      onDelete: "set null",
    }),
    domain: varchar("domain", { length: 255 }).notNull(),
    contactName: varchar("contact_name", { length: 120 }).notNull(),
    contactEmail: varchar("contact_email", { length: 255 }).notNull(),
    dr: integer("dr").notNull().default(50),
    traffic: varchar("traffic", { length: 48 }).notNull().default("10K/mo"),
    targetUrl: text("target_url").notNull(),
    anchorText: varchar("anchor_text", { length: 200 }).notNull(),
    stage: varchar("stage", { length: 24 }).notNull().default("hitl_review"),
    aiConfidence: integer("ai_confidence").notNull().default(90),
    subject: varchar("subject", { length: 255 }).notNull(),
    draftBody: text("draft_body").notNull(),
    thread: jsonb("thread")
      .$type<Array<{ sender: "ai" | "prospect" | "human"; at: string; text: string }>>()
      .notNull(),
    smtpMessageId: varchar("smtp_message_id", { length: 255 }),
    lastSentAt: timestamp("last_sent_at", { withTimezone: true }),
    followUpCount: integer("follow_up_count").notNull().default(0),
    autoFollowUp: boolean("auto_follow_up").notNull().default(false),
    nextFollowUpAt: timestamp("next_follow_up_at", { withTimezone: true }),
    bouncedAt: timestamp("bounced_at", { withTimezone: true }),
    bounceReason: varchar("bounce_reason", { length: 255 }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("idx_outreach_stage").on(table.stage, table.updatedAt)]
);

export const agentWorkers = pgTable("agent_workers", {
  id: varchar("id", { length: 64 }).primaryKey(),
  name: varchar("name", { length: 120 }).notNull(),
  transport: varchar("transport", { length: 24 }).notNull(),
  enabled: boolean("enabled").notNull().default(true),
  concurrency: integer("concurrency").notNull().default(4),
  successRate: varchar("success_rate", { length: 24 }).notNull().default("98.0%"),
  endpointHint: varchar("endpoint_hint", { length: 255 }).notNull(),
  riskThreshold: integer("risk_threshold").notNull().default(92),
  zeroHitl: boolean("zero_hitl").notNull().default(true),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const agentLogs = pgTable(
  "agent_logs",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    userId: integer("user_id").references(() => users.id, { onDelete: "set null" }),
    username: varchar("username", { length: 64 }).notNull(),
    playbook: varchar("playbook", { length: 120 }).notNull(),
    mode: varchar("mode", { length: 32 }).notNull(),
    level: varchar("level", { length: 16 }).notNull().default("info"),
    message: text("message").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("idx_agent_logs_time").on(table.createdAt)]
);

export const agentRagPlaybooks = pgTable(
  "agent_rag_playbooks",
  {
    id: serial("id").primaryKey(),
    domainPattern: varchar("domain_pattern", { length: 255 }).notNull().default("default"),
    cmsSignature: varchar("cms_signature", { length: 48 }).notNull().default("generic"),
    moduleScope: varchar("module_scope", { length: 24 }).notNull().default("agent"),
    backlinkType: varchar("backlink_type", { length: 48 }).notNull().default("citation"),
    errorSignature: varchar("error_signature", { length: 255 }).notNull().default("none"),
    title: varchar("title", { length: 160 }).notNull(),
    stepsJson: jsonb("steps_json")
      .$type<Array<{ action: string; selector?: string; valueHint?: string; note?: string }>>()
      .notNull(),
    fixPatch: text("fix_patch").notNull().default(""),
    successCount: integer("success_count").notNull().default(0),
    failCount: integer("fail_count").notNull().default(0),
    verifiedLive200: boolean("verified_live_200").notNull().default(false),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("idx_agent_rag_cms_scope").on(table.cmsSignature, table.moduleScope),
    index("idx_agent_rag_domain_type").on(table.domainPattern, table.backlinkType),
  ]
);

export const agentSiteAccounts = pgTable(
  "agent_site_accounts",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    projectId: integer("project_id").references(() => projects.id, {
      onDelete: "set null",
    }),
    domain: varchar("domain", { length: 255 }).notNull(),
    loginUrl: text("login_url"),
    label: varchar("label", { length: 100 }).notNull(),
    username: varchar("username", { length: 255 }).notNull(),
    encryptedPassword: text("encrypted_password").notNull(),
    sessionKey: varchar("session_key", { length: 64 }).notNull(),
    status: varchar("status", { length: 24 }).notNull().default("ready"),
    lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("idx_agent_site_accts_lookup").on(table.userId, table.domain, table.projectId),
  ]
);

export const exchangeListings = pgTable("exchange_listings", {
  id: serial("id").primaryKey(),
  domain: varchar("domain", { length: 255 }).notNull().unique(),
  niche: varchar("niche", { length: 48 }).notNull(),
  dr: integer("dr").notNull().default(55),
  traffic: varchar("traffic", { length: 48 }).notNull().default("20K/mo"),
  mode: varchar("mode", { length: 32 }).notNull().default("3-Way ABC"),
  credits: integer("credits").notNull().default(2),
  trustScore: integer("trust_score").notNull().default(95),
  ownerUserId: integer("owner_user_id").references(() => users.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const exchangeSwaps = pgTable(
  "exchange_swaps",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id").references(() => users.id, { onDelete: "set null" }),
    partnerDomain: varchar("partner_domain", { length: 255 }).notNull(),
    myDomain: varchar("my_domain", { length: 255 }).notNull(),
    partnerPageUrl: text("partner_page_url"),
    myTargetUrl: text("my_target_url"),
    mode: varchar("mode", { length: 32 }).notNull().default("3-Way ABC"),
    anchor: varchar("anchor", { length: 200 }).notNull(),
    inboundOk: boolean("inbound_ok").notNull().default(false),
    outboundOk: boolean("outbound_ok").notNull().default(true),
    status: varchar("status", { length: 32 }).notNull().default("Pending"),
    lastCheckedAt: timestamp("last_checked_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("idx_exchange_swaps_status").on(table.status, table.createdAt)]
);

export const marketListings = pgTable("market_listings", {
  id: serial("id").primaryKey(),
  domain: varchar("domain", { length: 255 }).notNull().unique(),
  category: varchar("category", { length: 80 }).notNull(),
  placement: varchar("placement", { length: 32 }).notNull(),
  dr: integer("dr").notNull().default(60),
  traffic: varchar("traffic", { length: 48 }).notNull().default("35K/mo"),
  tatDays: integer("tat_days").notNull().default(4),
  priceUsd: integer("price_usd").notNull().default(180),
  dofollow: boolean("dofollow").notNull().default(true),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const marketOrders = pgTable(
  "market_orders",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id").references(() => users.id, { onDelete: "set null" }),
    listingId: integer("listing_id").references(() => marketListings.id, { onDelete: "set null" }),
    domain: varchar("domain", { length: 255 }).notNull(),
    priceUsd: integer("price_usd").notNull(),
    targetUrl: text("target_url").notNull(),
    anchor: varchar("anchor", { length: 200 }).notNull(),
    status: varchar("status", { length: 40 }).notNull().default("Escrow Held"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("idx_market_orders_status").on(table.status, table.createdAt)]
);

export const projectProfiles = pgTable("project_profiles", {
  projectId: integer("project_id")
    .primaryKey()
    .references(() => projects.id, { onDelete: "cascade" }),
  leadUserId: integer("lead_user_id").references(() => users.id, { onDelete: "set null" }),
  tier: varchar("tier", { length: 16 }).notNull().default("B"),
  country: varchar("country", { length: 32 }).notNull().default("US"),
  niche: varchar("niche", { length: 80 }),
  clientName: varchar("client_name", { length: 120 }),
  clientEmail: varchar("client_email", { length: 255 }),
  cmsUrl: text("cms_url"),
  encryptedCredentials: text("encrypted_credentials"),
  competitors: text("competitors"),
  guidelines: text("guidelines"),
  checklist: jsonb("checklist")
    .$type<Record<string, boolean>>()
    .notNull()
    .default({ gsc: false, ga4: false, sitemap: false, meta: false, schema: false }),
  monthlySummary: text("monthly_summary"),
  monthlyLinksQuota: integer("monthly_links_quota").notNull().default(20),
  monthlyArticlesQuota: integer("monthly_articles_quota").notNull().default(4),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const projectKeywords = pgTable(
  "project_keywords",
  {
    id: serial("id").primaryKey(),
    projectId: integer("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    keyword: varchar("keyword", { length: 200 }).notNull(),
    targetUrl: text("target_url").notNull(),
    country: varchar("country", { length: 24 }).notNull().default("US"),
    currentPos: integer("current_pos"),
    previousPos: integer("previous_pos"),
    bestPos: integer("best_pos"),
    gscClicks: integer("gsc_clicks").notNull().default(0),
    gscImpressions: integer("gsc_impressions").notNull().default(0),
    channels: jsonb("channels").$type<string[]>().notNull().default(["seo"]),
    priority: varchar("priority", { length: 16 }).notNull().default("Normal"),
    lastCheckedAt: timestamp("last_checked_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("idx_project_keywords_proj").on(table.projectId, table.currentPos)]
);

export const contentItems = pgTable(
  "content_items",
  {
    id: serial("id").primaryKey(),
    projectId: integer("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    authorUserId: integer("author_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    reviewerUserId: integer("reviewer_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    title: varchar("title", { length: 240 }).notNull(),
    targetKeyword: varchar("target_keyword", { length: 200 }).notNull(),
    stage: varchar("stage", { length: 24 }).notNull().default("brief"),
    wordCount: integer("word_count").notNull().default(1200),
    docUrl: text("doc_url"),
    bodyText: text("body_text"),
    liveUrl: text("live_url"),
    seoCheck: jsonb("seo_check").$type<{
      status?: number;
      titleOk?: boolean;
      h1Ok?: boolean;
      metaOk?: boolean;
      noindex?: boolean;
    }>(),
    requirementsJson: jsonb("requirements_json")
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    seoBundleJson: jsonb("seo_bundle_json")
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    customChecklist: jsonb("custom_checklist")
      .$type<Record<string, boolean>>()
      .notNull()
      .default({}),
    generationStatus: varchar("generation_status", { length: 24 })
      .notNull()
      .default("idle"),
    generationProgress: integer("generation_progress").notNull().default(0),
    generationStep: varchar("generation_step", { length: 120 }),
    generationError: text("generation_error"),
    reviewNote: varchar("review_note", { length: 400 }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("idx_content_items_proj_stage").on(table.projectId, table.stage)]
);

export const userAiConfigs = pgTable("user_ai_configs", {
  id: serial("id").primaryKey(),
  userId: integer("user_id")
    .notNull()
    .unique()
    .references(() => users.id, { onDelete: "cascade" }),
  preferredProvider: varchar("preferred_provider", { length: 24 })
    .notNull()
    .default("auto"),
  modelName: varchar("model_name", { length: 120 }),
  geminiKeyEnc: text("gemini_key_enc"),
  groqKeyEnc: text("groq_key_enc"),
  openrouterKeyEnc: text("openrouter_key_enc"),
  nvidiaKeyEnc: text("nvidia_key_enc"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const projectLocations = pgTable(
  "project_locations",
  {
    id: serial("id").primaryKey(),
    projectId: integer("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    label: varchar("label", { length: 120 }).notNull(),
    city: varchar("city", { length: 80 }),
    country: varchar("country", { length: 24 }).notNull().default("US"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("uq_project_locations_proj_label").on(table.projectId, table.label),
  ]
);

export const keywordRankings = pgTable(
  "keyword_rankings",
  {
    id: serial("id").primaryKey(),
    keywordId: integer("keyword_id")
      .notNull()
      .references(() => projectKeywords.id, { onDelete: "cascade" }),
    projectId: integer("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    locationId: integer("location_id").references(() => projectLocations.id, {
      onDelete: "cascade",
    }),
    channel: varchar("channel", { length: 16 }).notNull().default("seo"),
    engine: varchar("engine", { length: 32 }).notNull().default("google"),
    currentPos: integer("current_pos"),
    previousPos: integer("previous_pos"),
    bestPos: integer("best_pos"),
    cited: boolean("cited").notNull().default(false),
    citedUrl: text("cited_url"),
    checkedAt: timestamp("checked_at", { withTimezone: true }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("idx_kw_rankings_kw_ch").on(table.keywordId, table.channel, table.engine),
    index("idx_kw_rankings_proj_ch").on(table.projectId, table.channel),
  ]
);

export const keywordRankDates = pgTable(
  "keyword_rank_dates",
  {
    id: serial("id").primaryKey(),
    projectId: integer("project_id").references(() => projects.id, {
      onDelete: "cascade",
    }),
    checkDate: varchar("check_date", { length: 10 }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("idx_kw_rank_dates_proj").on(table.projectId, table.checkDate)]
);

export const keywordRankHistory = pgTable(
  "keyword_rank_history",
  {
    id: serial("id").primaryKey(),
    keywordId: integer("keyword_id")
      .notNull()
      .references(() => projectKeywords.id, { onDelete: "cascade" }),
    projectId: integer("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    locationId: integer("location_id").references(() => projectLocations.id, {
      onDelete: "cascade",
    }),
    channel: varchar("channel", { length: 16 }).notNull().default("seo"),
    engine: varchar("engine", { length: 32 }).notNull().default("google"),
    checkDate: varchar("check_date", { length: 10 }).notNull(),
    pos: integer("pos"),
    cited: boolean("cited").notNull().default(false),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("idx_kw_rank_hist_kw_date").on(table.keywordId, table.checkDate),
    index("idx_kw_rank_hist_proj_date").on(table.projectId, table.checkDate),
  ]
);

export const integrationConfigs = pgTable("integration_configs", {
  id: serial("id").primaryKey(),
  provider: varchar("provider", { length: 32 }).notNull().unique(),
  clientId: text("client_id"),
  clientSecretEnc: text("client_secret_enc"),
  apiKeyEnc: text("api_key_enc"),
  accessTokenEnc: text("access_token_enc"),
  refreshTokenEnc: text("refresh_token_enc"),
  tokenExpiresAt: timestamp("token_expires_at", { withTimezone: true }),
  accountEmail: varchar("account_email", { length: 255 }),
  indexNowKey: varchar("indexnow_key", { length: 120 }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});
