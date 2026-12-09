import { Pool } from "pg";

const SCHEMA_SQL = `
DO $$ BEGIN
  CREATE TYPE user_role AS ENUM ('admin', 'employee');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

CREATE TABLE IF NOT EXISTS system_settings (
  id INTEGER PRIMARY KEY DEFAULT 1,
  setup_completed BOOLEAN NOT NULL DEFAULT FALSE,
  transport_mode VARCHAR(8) NOT NULL DEFAULT 'http',
  public_origin VARCHAR(255),
  two_factor_policy VARCHAR(24) NOT NULL DEFAULT 'off',
  default_two_factor_method VARCHAR(16) NOT NULL DEFAULT 'totp',
  smtp_host VARCHAR(255),
  smtp_port INTEGER,
  smtp_secure BOOLEAN NOT NULL DEFAULT FALSE,
  smtp_user VARCHAR(255),
  smtp_pass TEXT,
  smtp_from VARCHAR(255),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS permission_groups (
  id SERIAL PRIMARY KEY,
  name VARCHAR(80) NOT NULL UNIQUE,
  description VARCHAR(255),
  can_export BOOLEAN NOT NULL DEFAULT FALSE,
  can_bulk_copy BOOLEAN NOT NULL DEFAULT FALSE,
  can_copy_row BOOLEAN NOT NULL DEFAULT FALSE,
  can_bulk_import BOOLEAN NOT NULL DEFAULT TRUE,
  ranking_scope VARCHAR(16) NOT NULL DEFAULT 'self_only',
  strict_project_isolation BOOLEAN NOT NULL DEFAULT FALSE,
  scope_domain_hints BOOLEAN NOT NULL DEFAULT TRUE,
  mask_urls BOOLEAN NOT NULL DEFAULT FALSE,
  max_page_size INTEGER NOT NULL DEFAULT 50,
  history_days_limit INTEGER NOT NULL DEFAULT 30,
  read_rate_limit_per_min INTEGER NOT NULL DEFAULT 30,
  reveal_quota_per_min INTEGER NOT NULL DEFAULT 15,
  watermark_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  disable_print BOOLEAN NOT NULL DEFAULT TRUE,
  bind_session_to_ip BOOLEAN NOT NULL DEFAULT FALSE,
  allowed_cidrs TEXT,
  auto_revoke_on_scrape BOOLEAN NOT NULL DEFAULT FALSE,
  can_view_manage BOOLEAN NOT NULL DEFAULT TRUE,
  can_view_content BOOLEAN NOT NULL DEFAULT TRUE,
  can_view_project_secrets BOOLEAN NOT NULL DEFAULT FALSE,
  can_view_outreach BOOLEAN NOT NULL DEFAULT FALSE,
  can_view_agent BOOLEAN NOT NULL DEFAULT FALSE,
  can_view_exchange BOOLEAN NOT NULL DEFAULT FALSE,
  can_view_market BOOLEAN NOT NULL DEFAULT FALSE,
  can_view_account BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE permission_groups ADD COLUMN IF NOT EXISTS can_view_manage BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE permission_groups ADD COLUMN IF NOT EXISTS can_view_content BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE permission_groups ADD COLUMN IF NOT EXISTS can_view_project_secrets BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE permission_groups ADD COLUMN IF NOT EXISTS can_view_outreach BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE permission_groups ADD COLUMN IF NOT EXISTS can_view_agent BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE permission_groups ADD COLUMN IF NOT EXISTS can_view_exchange BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE permission_groups ADD COLUMN IF NOT EXISTS can_view_market BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE permission_groups ADD COLUMN IF NOT EXISTS can_view_account BOOLEAN NOT NULL DEFAULT TRUE;

CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  username VARCHAR(64) NOT NULL UNIQUE,
  display_name VARCHAR(120) NOT NULL,
  email VARCHAR(255),
  password_hash TEXT NOT NULL,
  role user_role NOT NULL DEFAULT 'employee',
  is_primary_admin BOOLEAN NOT NULL DEFAULT FALSE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  two_factor_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  two_factor_method VARCHAR(16) NOT NULL DEFAULT 'totp',
  totp_secret TEXT,
  backup_codes JSONB,
  avatar_data TEXT,
  group_id INTEGER REFERENCES permission_groups(id) ON DELETE SET NULL,
  permission_overrides JSONB,
  voice_settings JSONB,
  session_version INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE users ADD COLUMN IF NOT EXISTS email VARCHAR(255);
ALTER TABLE users ADD COLUMN IF NOT EXISTS is_primary_admin BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS two_factor_enabled BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS two_factor_method VARCHAR(16) NOT NULL DEFAULT 'totp';
ALTER TABLE users ADD COLUMN IF NOT EXISTS totp_secret TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS backup_codes JSONB;
ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_data TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS group_id INTEGER REFERENCES permission_groups(id) ON DELETE SET NULL;
ALTER TABLE users ADD COLUMN IF NOT EXISTS permission_overrides JSONB;
ALTER TABLE users ADD COLUMN IF NOT EXISTS voice_settings JSONB;
ALTER TABLE users ADD COLUMN IF NOT EXISTS session_version INTEGER NOT NULL DEFAULT 1;

CREATE TABLE IF NOT EXISTS data_audit_logs (
  id BIGSERIAL PRIMARY KEY,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  username VARCHAR(64) NOT NULL,
  event_type VARCHAR(40) NOT NULL,
  detail VARCHAR(300),
  ip_address VARCHAR(64) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_data_audit_logs_time ON data_audit_logs (created_at);
CREATE INDEX IF NOT EXISTS idx_data_audit_logs_user_time ON data_audit_logs (user_id, created_at);

CREATE INDEX IF NOT EXISTS idx_users_role_active ON users (role, is_active);

CREATE TABLE IF NOT EXISTS email_otp_challenges (
  id BIGSERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code_hash VARCHAR(64) NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  consumed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_email_otp_user_time ON email_otp_challenges (user_id, created_at);

CREATE TABLE IF NOT EXISTS login_logs (
  id BIGSERIAL PRIMARY KEY,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  username VARCHAR(64) NOT NULL,
  latitude DOUBLE PRECISION,
  longitude DOUBLE PRECISION,
  accuracy DOUBLE PRECISION,
  gps_source VARCHAR(32) NOT NULL DEFAULT 'browser_gps',
  ip_address VARCHAR(64) NOT NULL,
  user_agent VARCHAR(300),
  status VARCHAR(32) NOT NULL DEFAULT 'success',
  logged_in_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE login_logs ADD COLUMN IF NOT EXISTS gps_source VARCHAR(32) NOT NULL DEFAULT 'browser_gps';
CREATE INDEX IF NOT EXISTS idx_login_logs_user_time ON login_logs (user_id, logged_in_at);
CREATE INDEX IF NOT EXISTS idx_login_logs_time ON login_logs (logged_in_at);
CREATE INDEX IF NOT EXISTS idx_login_logs_status_time ON login_logs (status, logged_in_at);

CREATE TABLE IF NOT EXISTS projects (
  id SERIAL PRIMARY KEY,
  name VARCHAR(160) NOT NULL,
  domain VARCHAR(255) NOT NULL UNIQUE,
  site_name VARCHAR(160),
  favicon_url TEXT,
  favicon_data TEXT,
  meta_fetched_at TIMESTAMPTZ,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE projects ADD COLUMN IF NOT EXISTS site_name VARCHAR(160);
ALTER TABLE projects ADD COLUMN IF NOT EXISTS favicon_url TEXT;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS favicon_data TEXT;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS meta_fetched_at TIMESTAMPTZ;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS report_token VARCHAR(64) UNIQUE;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS group_name VARCHAR(80);
ALTER TABLE projects ADD COLUMN IF NOT EXISTS tags JSONB NOT NULL DEFAULT '[]'::jsonb;
CREATE INDEX IF NOT EXISTS idx_projects_active_name ON projects (is_active, name);

CREATE TABLE IF NOT EXISTS domain_metadata (
  domain VARCHAR(255) PRIMARY KEY,
  backlink_type_id INTEGER REFERENCES backlink_types(id) ON DELETE SET NULL,
  site_name VARCHAR(160),
  favicon_url TEXT,
  favicon_data TEXT,
  fetched_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE domain_metadata ADD COLUMN IF NOT EXISTS backlink_type_id INTEGER REFERENCES backlink_types(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_domain_metadata_type ON domain_metadata (backlink_type_id);

CREATE TABLE IF NOT EXISTS domain_backlink_types (
  domain VARCHAR(255) NOT NULL REFERENCES domain_metadata(domain) ON DELETE CASCADE,
  backlink_type_id INTEGER NOT NULL REFERENCES backlink_types(id) ON DELETE CASCADE,
  PRIMARY KEY (domain, backlink_type_id)
);
CREATE INDEX IF NOT EXISTS idx_domain_backlink_types_type ON domain_backlink_types (backlink_type_id, domain);

CREATE TABLE IF NOT EXISTS backlink_link_types (
  backlink_id BIGINT NOT NULL REFERENCES backlinks(id) ON DELETE CASCADE,
  backlink_type_id INTEGER NOT NULL REFERENCES backlink_types(id) ON DELETE CASCADE,
  PRIMARY KEY (backlink_id, backlink_type_id)
);
CREATE INDEX IF NOT EXISTS idx_backlink_link_types_type ON backlink_link_types (backlink_type_id, backlink_id);

INSERT INTO domain_backlink_types (domain, backlink_type_id)
SELECT domain, backlink_type_id FROM domain_metadata WHERE backlink_type_id IS NOT NULL
ON CONFLICT DO NOTHING;

INSERT INTO backlink_link_types (backlink_id, backlink_type_id)
SELECT id, backlink_type_id FROM backlinks
ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS project_assignments (
  id SERIAL PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  assigned_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_project_assignments_proj_user ON project_assignments (project_id, user_id);
CREATE INDEX IF NOT EXISTS idx_project_assignments_user ON project_assignments (user_id);

CREATE TABLE IF NOT EXISTS backlink_types (
  id SERIAL PRIMARY KEY,
  name VARCHAR(80) NOT NULL UNIQUE,
  color VARCHAR(24) NOT NULL DEFAULT 'blue',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_backlink_types_active_name ON backlink_types (is_active, name);

CREATE TABLE IF NOT EXISTS target_links (
  id SERIAL PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  url TEXT NOT NULL,
  normalized_url TEXT NOT NULL,
  url_hash VARCHAR(64) NOT NULL,
  label VARCHAR(160),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_target_links_project_hash ON target_links (project_id, url_hash);
CREATE INDEX IF NOT EXISTS idx_target_links_project_active ON target_links (project_id, is_active);

CREATE TABLE IF NOT EXISTS backlinks (
  id BIGSERIAL PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  employee_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  backlink_type_id INTEGER NOT NULL REFERENCES backlink_types(id) ON DELETE RESTRICT,
  target_link_id INTEGER NOT NULL REFERENCES target_links(id) ON DELETE CASCADE,
  published_url TEXT NOT NULL,
  published_url_hash VARCHAR(64) NOT NULL UNIQUE,
  backlink_domain VARCHAR(255) NOT NULL,
  publish_date DATE NOT NULL,
  is_visible_in_report BOOLEAN NOT NULL DEFAULT TRUE,
  http_status INTEGER,
  http_status_checked_at TIMESTAMPTZ,
  http_error VARCHAR(160),
  anchor_text VARCHAR(300),
  link_rel VARCHAR(24),
  link_found BOOLEAN,
  is_noindex BOOLEAN NOT NULL DEFAULT FALSE,
  is_canonical_ok BOOLEAN,
  canonical_url TEXT,
  is_robots_blocked BOOLEAN NOT NULL DEFAULT FALSE,
  qa_status VARCHAR(24) NOT NULL DEFAULT 'pending',
  lost_detected_at TIMESTAMPTZ,
  alert_dismissed BOOLEAN NOT NULL DEFAULT FALSE,
  version_count INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE backlinks ADD COLUMN IF NOT EXISTS anchor_text VARCHAR(300);
ALTER TABLE backlinks ADD COLUMN IF NOT EXISTS link_rel VARCHAR(24);
ALTER TABLE backlinks ADD COLUMN IF NOT EXISTS link_found BOOLEAN;
ALTER TABLE backlinks ADD COLUMN IF NOT EXISTS is_noindex BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE backlinks ADD COLUMN IF NOT EXISTS is_canonical_ok BOOLEAN;
ALTER TABLE backlinks ADD COLUMN IF NOT EXISTS canonical_url TEXT;
ALTER TABLE backlinks ADD COLUMN IF NOT EXISTS is_robots_blocked BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE backlinks ADD COLUMN IF NOT EXISTS qa_status VARCHAR(24) NOT NULL DEFAULT 'pending';
ALTER TABLE backlinks ADD COLUMN IF NOT EXISTS lost_detected_at TIMESTAMPTZ;
ALTER TABLE backlinks ADD COLUMN IF NOT EXISTS alert_dismissed BOOLEAN NOT NULL DEFAULT FALSE;
CREATE INDEX IF NOT EXISTS idx_backlinks_pub_date_id ON backlinks (publish_date, id);
CREATE INDEX IF NOT EXISTS idx_backlinks_emp_date_id ON backlinks (employee_id, publish_date, id);
CREATE INDEX IF NOT EXISTS idx_backlinks_proj_date_id ON backlinks (project_id, publish_date, id);
CREATE INDEX IF NOT EXISTS idx_backlinks_emp_proj_date ON backlinks (employee_id, project_id, publish_date);
CREATE INDEX IF NOT EXISTS idx_backlinks_type_date ON backlinks (backlink_type_id, publish_date);
CREATE INDEX IF NOT EXISTS idx_backlinks_domain_date ON backlinks (backlink_domain, publish_date);
CREATE INDEX IF NOT EXISTS idx_backlinks_target_date ON backlinks (target_link_id, publish_date);
CREATE INDEX IF NOT EXISTS idx_backlinks_visible_date ON backlinks (is_visible_in_report, publish_date);
CREATE INDEX IF NOT EXISTS idx_backlinks_http_check ON backlinks (http_status_checked_at, id);
CREATE INDEX IF NOT EXISTS idx_backlinks_created_id ON backlinks (created_at, id);
CREATE INDEX IF NOT EXISTS idx_backlinks_qa_status ON backlinks (qa_status, publish_date);
CREATE INDEX IF NOT EXISTS idx_backlinks_proj_month_vis ON backlinks (project_id, publish_date, is_visible_in_report);

CREATE TABLE IF NOT EXISTS backlink_versions (
  id BIGSERIAL PRIMARY KEY,
  backlink_id BIGINT NOT NULL REFERENCES backlinks(id) ON DELETE CASCADE,
  version_number INTEGER NOT NULL,
  old_data JSONB NOT NULL,
  new_data JSONB NOT NULL,
  edited_by INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  edited_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_backlink_versions_bid_ver ON backlink_versions (backlink_id, version_number);

CREATE TABLE IF NOT EXISTS targets (
  id SERIAL PRIMARY KEY,
  employee_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
  project_id INTEGER REFERENCES projects(id) ON DELETE CASCADE,
  backlink_type_id INTEGER REFERENCES backlink_types(id) ON DELETE CASCADE,
  backlink_domain VARCHAR(255),
  target_link_id INTEGER REFERENCES target_links(id) ON DELETE CASCADE,
  daily_target INTEGER NOT NULL,
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_targets_dims ON targets (employee_id, project_id, backlink_type_id, backlink_domain, target_link_id);

CREATE TABLE IF NOT EXISTS outreach_mailboxes (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  label VARCHAR(80) NOT NULL,
  provider VARCHAR(24) NOT NULL DEFAULT 'custom',
  email VARCHAR(255) NOT NULL,
  from_name VARCHAR(120) NOT NULL,
  smtp_host VARCHAR(255) NOT NULL,
  smtp_port INTEGER NOT NULL DEFAULT 465,
  smtp_secure BOOLEAN NOT NULL DEFAULT TRUE,
  imap_host VARCHAR(255) NOT NULL,
  imap_port INTEGER NOT NULL DEFAULT 993,
  imap_secure BOOLEAN NOT NULL DEFAULT TRUE,
  username VARCHAR(255) NOT NULL,
  encrypted_password TEXT NOT NULL,
  daily_limit INTEGER NOT NULL DEFAULT 30,
  sent_today INTEGER NOT NULL DEFAULT 0,
  sent_date VARCHAR(10),
  status VARCHAR(24) NOT NULL DEFAULT 'connected',
  last_error VARCHAR(255),
  last_synced_at TIMESTAMPTZ,
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_outreach_mailboxes_user ON outreach_mailboxes (user_id, status);

CREATE TABLE IF NOT EXISTS outreach_prospects (
  id SERIAL PRIMARY KEY,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  mailbox_id INTEGER REFERENCES outreach_mailboxes(id) ON DELETE SET NULL,
  project_id INTEGER REFERENCES projects(id) ON DELETE SET NULL,
  domain VARCHAR(255) NOT NULL,
  contact_name VARCHAR(120) NOT NULL,
  contact_email VARCHAR(255) NOT NULL,
  dr INTEGER NOT NULL DEFAULT 50,
  traffic VARCHAR(48) NOT NULL DEFAULT '10K/mo',
  target_url TEXT NOT NULL,
  anchor_text VARCHAR(200) NOT NULL,
  stage VARCHAR(24) NOT NULL DEFAULT 'hitl_review',
  ai_confidence INTEGER NOT NULL DEFAULT 90,
  subject VARCHAR(255) NOT NULL,
  draft_body TEXT NOT NULL,
  thread JSONB NOT NULL,
  smtp_message_id VARCHAR(255),
  last_sent_at TIMESTAMPTZ,
  follow_up_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE outreach_prospects ADD COLUMN IF NOT EXISTS mailbox_id INTEGER REFERENCES outreach_mailboxes(id) ON DELETE SET NULL;
ALTER TABLE outreach_prospects ADD COLUMN IF NOT EXISTS project_id INTEGER REFERENCES projects(id) ON DELETE SET NULL;
ALTER TABLE outreach_prospects ADD COLUMN IF NOT EXISTS last_sent_at TIMESTAMPTZ;
ALTER TABLE outreach_prospects ADD COLUMN IF NOT EXISTS follow_up_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE outreach_prospects ADD COLUMN IF NOT EXISTS auto_follow_up BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE outreach_prospects ADD COLUMN IF NOT EXISTS next_follow_up_at TIMESTAMPTZ;
ALTER TABLE outreach_prospects ADD COLUMN IF NOT EXISTS bounced_at TIMESTAMPTZ;
ALTER TABLE outreach_prospects ADD COLUMN IF NOT EXISTS bounce_reason VARCHAR(255);
CREATE INDEX IF NOT EXISTS idx_outreach_stage ON outreach_prospects (stage, updated_at);

CREATE TABLE IF NOT EXISTS agent_workers (
  id VARCHAR(64) PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  transport VARCHAR(24) NOT NULL,
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  concurrency INTEGER NOT NULL DEFAULT 4,
  success_rate VARCHAR(24) NOT NULL DEFAULT '98.0%',
  endpoint_hint VARCHAR(255) NOT NULL,
  risk_threshold INTEGER NOT NULL DEFAULT 92,
  zero_hitl BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS agent_logs (
  id BIGSERIAL PRIMARY KEY,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  username VARCHAR(64) NOT NULL,
  playbook VARCHAR(120) NOT NULL,
  mode VARCHAR(32) NOT NULL,
  level VARCHAR(16) NOT NULL DEFAULT 'info',
  message TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_agent_logs_time ON agent_logs (created_at);

CREATE TABLE IF NOT EXISTS exchange_listings (
  id SERIAL PRIMARY KEY,
  domain VARCHAR(255) NOT NULL UNIQUE,
  niche VARCHAR(48) NOT NULL,
  dr INTEGER NOT NULL DEFAULT 55,
  traffic VARCHAR(48) NOT NULL DEFAULT '20K/mo',
  mode VARCHAR(32) NOT NULL DEFAULT '3-Way ABC',
  credits INTEGER NOT NULL DEFAULT 2,
  trust_score INTEGER NOT NULL DEFAULT 95,
  owner_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS exchange_swaps (
  id SERIAL PRIMARY KEY,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  partner_domain VARCHAR(255) NOT NULL,
  my_domain VARCHAR(255) NOT NULL,
  partner_page_url TEXT,
  my_target_url TEXT,
  mode VARCHAR(32) NOT NULL DEFAULT '3-Way ABC',
  anchor VARCHAR(200) NOT NULL,
  inbound_ok BOOLEAN NOT NULL DEFAULT FALSE,
  outbound_ok BOOLEAN NOT NULL DEFAULT TRUE,
  status VARCHAR(32) NOT NULL DEFAULT 'Pending',
  last_checked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_exchange_swaps_status ON exchange_swaps (status, created_at);

CREATE TABLE IF NOT EXISTS market_listings (
  id SERIAL PRIMARY KEY,
  domain VARCHAR(255) NOT NULL UNIQUE,
  category VARCHAR(80) NOT NULL,
  placement VARCHAR(32) NOT NULL,
  dr INTEGER NOT NULL DEFAULT 60,
  traffic VARCHAR(48) NOT NULL DEFAULT '35K/mo',
  tat_days INTEGER NOT NULL DEFAULT 4,
  price_usd INTEGER NOT NULL DEFAULT 180,
  dofollow BOOLEAN NOT NULL DEFAULT TRUE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS market_orders (
  id SERIAL PRIMARY KEY,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  listing_id INTEGER REFERENCES market_listings(id) ON DELETE SET NULL,
  domain VARCHAR(255) NOT NULL,
  price_usd INTEGER NOT NULL,
  target_url TEXT NOT NULL,
  anchor VARCHAR(200) NOT NULL,
  status VARCHAR(40) NOT NULL DEFAULT 'Escrow Held',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_market_orders_status ON market_orders (status, created_at);

CREATE TABLE IF NOT EXISTS project_profiles (
  project_id INTEGER PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE,
  lead_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  tier VARCHAR(16) NOT NULL DEFAULT 'B',
  country VARCHAR(32) NOT NULL DEFAULT 'US',
  niche VARCHAR(80),
  client_name VARCHAR(120),
  client_email VARCHAR(255),
  cms_url TEXT,
  encrypted_credentials TEXT,
  competitors TEXT,
  guidelines TEXT,
  checklist JSONB NOT NULL DEFAULT '{"gsc":false,"ga4":false,"sitemap":false,"meta":false,"schema":false}'::jsonb,
  monthly_summary TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS project_keywords (
  id SERIAL PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  keyword VARCHAR(200) NOT NULL,
  target_url TEXT NOT NULL,
  country VARCHAR(24) NOT NULL DEFAULT 'US',
  current_pos INTEGER,
  previous_pos INTEGER,
  best_pos INTEGER,
  gsc_clicks INTEGER NOT NULL DEFAULT 0,
  gsc_impressions INTEGER NOT NULL DEFAULT 0,
  priority VARCHAR(16) NOT NULL DEFAULT 'Normal',
  last_checked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_project_keywords_proj ON project_keywords (project_id, current_pos);

CREATE TABLE IF NOT EXISTS content_items (
  id SERIAL PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  author_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  reviewer_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  title VARCHAR(240) NOT NULL,
  target_keyword VARCHAR(200) NOT NULL,
  stage VARCHAR(24) NOT NULL DEFAULT 'brief',
  word_count INTEGER NOT NULL DEFAULT 1200,
  doc_url TEXT,
  body_text TEXT,
  live_url TEXT,
  seo_check JSONB,
  review_note VARCHAR(400),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_content_items_proj_stage ON content_items (project_id, stage);

CREATE TABLE IF NOT EXISTS project_locations (
  id SERIAL PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  label VARCHAR(120) NOT NULL,
  city VARCHAR(80),
  country VARCHAR(24) NOT NULL DEFAULT 'US',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (project_id, label)
);

CREATE TABLE IF NOT EXISTS keyword_rankings (
  id SERIAL PRIMARY KEY,
  keyword_id INTEGER NOT NULL REFERENCES project_keywords(id) ON DELETE CASCADE,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  location_id INTEGER REFERENCES project_locations(id) ON DELETE CASCADE,
  channel VARCHAR(16) NOT NULL DEFAULT 'seo',
  engine VARCHAR(32) NOT NULL DEFAULT 'google',
  current_pos INTEGER,
  previous_pos INTEGER,
  best_pos INTEGER,
  cited BOOLEAN NOT NULL DEFAULT FALSE,
  cited_url TEXT,
  checked_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_kw_rank_slot ON keyword_rankings (keyword_id, COALESCE(location_id, 0), channel, engine);
CREATE INDEX IF NOT EXISTS idx_kw_rankings_kw_ch ON keyword_rankings (keyword_id, channel, engine);
CREATE INDEX IF NOT EXISTS idx_kw_rankings_proj_ch ON keyword_rankings (project_id, channel);
`;

export async function ensureDatabaseCreated(connectionString: string): Promise<void> {
  const url = new URL(connectionString);
  const targetDb = url.pathname.replace(/^\//, "");
  if (!targetDb || !/^[a-zA-Z0-9_-]+$/.test(targetDb)) {
    throw new Error("Invalid database name (use letters, numbers, _, -)");
  }

  // First try connecting directly to target DB
  const directPool = new Pool({
    connectionString,
    max: 2,
    connectionTimeoutMillis: 4000,
  });
  try {
    await directPool.query("SELECT 1");
    await directPool.end();
    return;
  } catch (err: unknown) {
    await directPool.end().catch(() => {});
    const pgCode = (err as { code?: string })?.code;
    // 3D000 = invalid_catalog_name (database does not exist yet)
    if (pgCode !== "3D000") {
      throw err;
    }
  }

  // Connect to maintenance 'postgres' database to create targetDb
  const maintUrl = new URL(connectionString);
  maintUrl.pathname = "/postgres";
  const maintPool = new Pool({
    connectionString: maintUrl.toString(),
    max: 2,
    connectionTimeoutMillis: 4000,
  });
  try {
    const safeIdent = `"${targetDb.replace(/"/g, '""')}"`;
    await maintPool.query(`CREATE DATABASE ${safeIdent}`);
  } finally {
    await maintPool.end().catch(() => {});
  }
}

export async function bootstrapDatabaseSchema(targetPool: Pool): Promise<void> {
  await targetPool.query(SCHEMA_SQL);
}
