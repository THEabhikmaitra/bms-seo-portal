import { sql } from "drizzle-orm";
import { db, pool } from "@/db";
import {
  agentLogs,
  agentRagPlaybooks,
  agentWorkers,
  exchangeListings,
  exchangeSwaps,
  marketListings,
  marketOrders,
  outreachProspects,
} from "@/db/schema";

const globalModules = globalThis as unknown as {
  bmsModulesSchemaV13Ready?: boolean;
  bmsModulesInitPromise?: Promise<void>;
};

const MODULES_MIGRATION_SQL = `
ALTER TABLE projects ADD COLUMN IF NOT EXISTS group_name VARCHAR(80);
ALTER TABLE projects ADD COLUMN IF NOT EXISTS tags JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS status VARCHAR(16) NOT NULL DEFAULT 'active';
UPDATE projects SET status = 'archived' WHERE is_active = FALSE AND status = 'active';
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

INSERT INTO keyword_rankings (keyword_id, project_id, location_id, channel, engine, current_pos, previous_pos, best_pos, cited, checked_at)
SELECT pk.id, pk.project_id, NULL, 'seo', 'google', pk.current_pos, pk.previous_pos, pk.best_pos, FALSE, COALESCE(pk.last_checked_at, NOW())
FROM project_keywords pk
WHERE pk.current_pos IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM keyword_rankings kr
    WHERE kr.keyword_id = pk.id AND kr.location_id IS NULL AND kr.channel = 'seo' AND kr.engine = 'google'
  );

ALTER TABLE project_keywords ADD COLUMN IF NOT EXISTS channels JSONB NOT NULL DEFAULT '["seo"]'::jsonb;

CREATE TABLE IF NOT EXISTS keyword_rank_dates (
  id SERIAL PRIMARY KEY,
  project_id INTEGER REFERENCES projects(id) ON DELETE CASCADE,
  check_date VARCHAR(10) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_kw_rank_dates_proj_date ON keyword_rank_dates (COALESCE(project_id, 0), check_date);
CREATE INDEX IF NOT EXISTS idx_kw_rank_dates_proj ON keyword_rank_dates (project_id, check_date);

CREATE TABLE IF NOT EXISTS keyword_rank_history (
  id SERIAL PRIMARY KEY,
  keyword_id INTEGER NOT NULL REFERENCES project_keywords(id) ON DELETE CASCADE,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  location_id INTEGER REFERENCES project_locations(id) ON DELETE CASCADE,
  channel VARCHAR(16) NOT NULL DEFAULT 'seo',
  engine VARCHAR(32) NOT NULL DEFAULT 'google',
  check_date VARCHAR(10) NOT NULL,
  pos INTEGER,
  cited BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_kw_rank_hist_slot_date ON keyword_rank_history (keyword_id, COALESCE(location_id, 0), channel, engine, check_date);
CREATE INDEX IF NOT EXISTS idx_kw_rank_hist_kw_date ON keyword_rank_history (keyword_id, check_date);
CREATE INDEX IF NOT EXISTS idx_kw_rank_hist_proj_date ON keyword_rank_history (project_id, check_date);

INSERT INTO keyword_rank_history (keyword_id, project_id, location_id, channel, engine, check_date, pos, cited)
SELECT kr.keyword_id, kr.project_id, kr.location_id, kr.channel, kr.engine, TO_CHAR(COALESCE(kr.checked_at, NOW()), 'YYYY-MM-DD'), kr.current_pos, kr.cited
FROM keyword_rankings kr
WHERE (kr.current_pos IS NOT NULL OR kr.cited = TRUE)
ON CONFLICT DO NOTHING;

INSERT INTO keyword_rank_dates (project_id, check_date)
SELECT DISTINCT project_id, check_date FROM keyword_rank_history
ON CONFLICT DO NOTHING;

ALTER TABLE project_profiles ADD COLUMN IF NOT EXISTS monthly_links_quota INTEGER NOT NULL DEFAULT 20;
ALTER TABLE project_profiles ADD COLUMN IF NOT EXISTS monthly_articles_quota INTEGER NOT NULL DEFAULT 4;
ALTER TABLE content_items ADD COLUMN IF NOT EXISTS requirements_json JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE content_items ADD COLUMN IF NOT EXISTS seo_bundle_json JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE content_items ADD COLUMN IF NOT EXISTS custom_checklist JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE content_items ADD COLUMN IF NOT EXISTS generation_status VARCHAR(24) NOT NULL DEFAULT 'idle';
ALTER TABLE content_items ADD COLUMN IF NOT EXISTS generation_progress INTEGER NOT NULL DEFAULT 0;
ALTER TABLE content_items ADD COLUMN IF NOT EXISTS generation_step VARCHAR(120);
ALTER TABLE content_items ADD COLUMN IF NOT EXISTS generation_error TEXT;
CREATE TABLE IF NOT EXISTS user_ai_configs (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  preferred_provider VARCHAR(24) NOT NULL DEFAULT 'auto',
  model_name VARCHAR(120),
  gemini_key_enc TEXT,
  groq_key_enc TEXT,
  openrouter_key_enc TEXT,
  nvidia_key_enc TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS agent_rag_playbooks (
  id SERIAL PRIMARY KEY,
  domain_pattern VARCHAR(255) NOT NULL DEFAULT 'default',
  cms_signature VARCHAR(48) NOT NULL DEFAULT 'generic',
  module_scope VARCHAR(24) NOT NULL DEFAULT 'agent',
  backlink_type VARCHAR(48) NOT NULL DEFAULT 'citation',
  error_signature VARCHAR(255) NOT NULL DEFAULT 'none',
  title VARCHAR(160) NOT NULL,
  steps_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  fix_patch TEXT NOT NULL DEFAULT '',
  success_count INTEGER NOT NULL DEFAULT 0,
  fail_count INTEGER NOT NULL DEFAULT 0,
  verified_live_200 BOOLEAN NOT NULL DEFAULT FALSE,
  last_used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_agent_rag_cms_scope ON agent_rag_playbooks (cms_signature, module_scope);
CREATE INDEX IF NOT EXISTS idx_agent_rag_domain_type ON agent_rag_playbooks (domain_pattern, backlink_type);

CREATE TABLE IF NOT EXISTS agent_site_accounts (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  project_id INTEGER REFERENCES projects(id) ON DELETE SET NULL,
  domain VARCHAR(255) NOT NULL,
  login_url TEXT,
  label VARCHAR(100) NOT NULL,
  username VARCHAR(255) NOT NULL,
  encrypted_password TEXT NOT NULL,
  session_key VARCHAR(64) NOT NULL,
  status VARCHAR(24) NOT NULL DEFAULT 'ready',
  last_login_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_agent_site_accts_lookup ON agent_site_accounts (user_id, domain, project_id);

CREATE TABLE IF NOT EXISTS integration_configs (
  id SERIAL PRIMARY KEY,
  provider VARCHAR(32) NOT NULL UNIQUE,
  client_id TEXT,
  client_secret_enc TEXT,
  api_key_enc TEXT,
  access_token_enc TEXT,
  refresh_token_enc TEXT,
  token_expires_at TIMESTAMPTZ,
  account_email VARCHAR(255),
  indexnow_key VARCHAR(120),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
`;

async function seedIfEmpty(): Promise<void> {
  const [[outCount], [workerCount], [logCount], [exCount], [swapCount], [mktCount], [ordCount], [ragCount]] =
    await Promise.all([
      db.select({ cnt: sql<number>`COUNT(*)::int` }).from(outreachProspects),
      db.select({ cnt: sql<number>`COUNT(*)::int` }).from(agentWorkers),
      db.select({ cnt: sql<number>`COUNT(*)::int` }).from(agentLogs),
      db.select({ cnt: sql<number>`COUNT(*)::int` }).from(exchangeListings),
      db.select({ cnt: sql<number>`COUNT(*)::int` }).from(exchangeSwaps),
      db.select({ cnt: sql<number>`COUNT(*)::int` }).from(marketListings),
      db.select({ cnt: sql<number>`COUNT(*)::int` }).from(marketOrders),
      db.select({ cnt: sql<number>`COUNT(*)::int` }).from(agentRagPlaybooks),
    ]);

  if ((outCount?.cnt ?? 0) === 0) {
    await db.insert(outreachProspects).values([
      {
        domain: "saasmetricsweekly.io",
        contactName: "Elena Vance",
        contactEmail: "elena@saasmetricsweekly.io",
        dr: 72,
        traffic: "48K/mo",
        targetUrl: "/guides/b2b-churn-benchmarks",
        anchorText: "B2B churn benchmarks",
        stage: "hitl_review",
        aiConfidence: 94,
        subject: "Quick data addition for your 2026 SaaS Retention guide",
        draftBody:
          "Hi Elena,\n\nSaw your breakdown on Q3 net revenue retention on saasmetricsweekly.io. We compiled fresh telemetry across 420 B2B teams under B2B churn benchmarks.\n\nHappy to share the raw cohort chart or write a concise methodology inset for your readers.",
        thread: [
          {
            sender: "ai",
            at: "Seeded prospect",
            text: "AI Prospecting Agent matched saasmetricsweekly.io (DR 72) and drafted personalized outreach awaiting HITL sign-off.",
          },
        ],
      },
      {
        domain: "devtoolsdigest.com",
        contactName: "Marcus Chen",
        contactEmail: "editor@devtoolsdigest.com",
        dr: 68,
        traffic: "85K/mo",
        targetUrl: "/docs/postgres-advisory-locks",
        anchorText: "PostgreSQL advisory locks",
        stage: "replied",
        aiConfidence: 91,
        subject: "Re: Technical resource on distributed cron locks",
        draftBody:
          "Thanks Marcus! Here is our canonical reference URL and a crisp 2-line architectural note on pg_try_advisory_lock safety for Thursday's issue.",
        thread: [
          {
            sender: "human",
            at: "Previous touch",
            text: "Approved pitch sent to editor@devtoolsdigest.com.",
          },
          {
            sender: "prospect",
            at: "Latest reply",
            text: "Looks genuinely useful — send over the exact link and snippet cleanly.",
          },
        ],
      },
      {
        domain: "cloudinfra.report",
        contactName: "Priya Nair",
        contactEmail: "priya@cloudinfra.report",
        dr: 64,
        traffic: "31K/mo",
        targetUrl: "/tools/local-ca-https-setup",
        anchorText: "zero-warning LAN HTTPS setup",
        stage: "hitl_review",
        aiConfidence: 87,
        subject: "Self-hosted TLS setup walkthrough for your DevSecOps roundup",
        draftBody:
          "Hi Priya,\n\nYour recent post on internal dev environments touched on self-signed cert friction. We documented a zero-warning LAN HTTPS setup using an automated local Root CA.",
        thread: [
          {
            sender: "ai",
            at: "HITL queue",
            text: "Requires explicit HITL review before SMTP send.",
          },
        ],
      },
    ]);
  }

  if ((workerCount?.cnt ?? 0) === 0) {
    await db
      .insert(agentWorkers)
      .values([
        {
          id: "mcp-directory",
          name: "MCP Tooling Bridge",
          transport: "MCP",
          enabled: true,
          concurrency: 4,
          successRate: "98.4%",
          endpointHint: "stdio://bms-mcp-directory-agent",
          riskThreshold: 92,
          zeroHitl: true,
        },
        {
          id: "headless-chromium",
          name: "Playwright Browser Pool",
          transport: "Browser",
          enabled: true,
          concurrency: 6,
          successRate: "94.1%",
          endpointHint: "chromium-headless (SSRF-guarded)",
          riskThreshold: 92,
          zeroHitl: true,
        },
        {
          id: "cms-rest-api",
          name: "Partner CMS & Web 2.0 API",
          transport: "API",
          enabled: true,
          concurrency: 12,
          successRate: "99.2%",
          endpointHint: "REST / GraphQL signed webhooks",
          riskThreshold: 92,
          zeroHitl: true,
        },
      ])
      .onConflictDoNothing({ target: agentWorkers.id });
  }

  if ((logCount?.cnt ?? 0) === 0) {
    await db.insert(agentLogs).values([
      {
        username: "system",
        playbook: "bootstrap-guardrails",
        mode: "0-HITL-AUTO",
        level: "ok",
        message: "Initialized API, MCP & headless browser transport registry in PostgreSQL 17.",
      },
    ]);
  }

  if ((exCount?.cnt ?? 0) === 0) {
    await db
      .insert(exchangeListings)
      .values([
        { domain: "stacktelemetry.dev", niche: "DevTools", dr: 67, traffic: "42K/mo", mode: "3-Way ABC", credits: 2, trustScore: 98 },
        { domain: "revopsplaybook.io", niche: "SaaS", dr: 71, traffic: "64K/mo", mode: "3-Way ABC", credits: 3, trustScore: 96 },
        { domain: "ledgerstack.co", niche: "FinTech", dr: 58, traffic: "22K/mo", mode: "2-Way Direct", credits: 1, trustScore: 94 },
        { domain: "serpmechanics.com", niche: "Marketing", dr: 63, traffic: "39K/mo", mode: "3-Way ABC", credits: 2, trustScore: 97 },
      ])
      .onConflictDoNothing({ target: exchangeListings.domain });
  }

  if ((swapCount?.cnt ?? 0) === 0) {
    await db.insert(exchangeSwaps).values([
      {
        partnerDomain: "stacktelemetry.dev",
        myDomain: "zelmu.com",
        mode: "3-Way ABC",
        anchor: "cloud observability checklist",
        inboundOk: true,
        outboundOk: true,
        status: "Verified Live",
      },
    ]);
  }

  if ((mktCount?.cnt ?? 0) === 0) {
    await db
      .insert(marketListings)
      .values([
        { domain: "enterprisecloudjournal.com", category: "Cloud & SaaS", placement: "Guest Post", dr: 74, traffic: "145K/mo", tatDays: 4, priceUsd: 240, dofollow: true },
        { domain: "martechinsider.co", category: "Marketing & SEO", placement: "Niche Edit", dr: 68, traffic: "62K/mo", tatDays: 2, priceUsd: 165, dofollow: true },
        { domain: "fintechwire.org", category: "FinTech", placement: "Digital PR", dr: 81, traffic: "310K/mo", tatDays: 7, priceUsd: 490, dofollow: true },
        { domain: "devopsbriefing.io", category: "Developer Tools", placement: "Guest Post", dr: 65, traffic: "54K/mo", tatDays: 3, priceUsd: 185, dofollow: true },
        { domain: "founderplaybook.net", category: "Startups", placement: "Niche Edit", dr: 59, traffic: "28K/mo", tatDays: 2, priceUsd: 120, dofollow: true },
        { domain: "securityopsweekly.com", category: "Cybersecurity", placement: "Guest Post", dr: 72, traffic: "91K/mo", tatDays: 5, priceUsd: 275, dofollow: true },
      ])
      .onConflictDoNothing({ target: marketListings.domain });
  }

  if ((ordCount?.cnt ?? 0) === 0) {
    await db.insert(marketOrders).values([
      {
        domain: "martechinsider.co",
        priceUsd: 165,
        targetUrl: "https://zelmu.com/seo-suite",
        anchor: "enterprise backlink workflow",
        status: "In Editorial Review",
      },
    ]);
  }

  if ((ragCount?.cnt ?? 0) === 0) {
    await db.insert(agentRagPlaybooks).values([
      {
        domainPattern: "default",
        cmsSignature: "directory",
        moduleScope: "agent",
        backlinkType: "citation",
        errorSignature: "none",
        title: "Directory & Business Citation Form Playbook",
        stepsJson: [
          { action: "navigate", valueHint: "submit-listing-or-add-business" },
          { action: "fill", selector: "input[name*=business],input[name*=company],input[name*=title]", valueHint: "companyName" },
          { action: "fill", selector: "input[type=url],input[name*=website],input[name*=url]", valueHint: "clientTargetUrl" },
          { action: "fill", selector: "textarea[name*=desc],textarea[name*=bio]", valueHint: "bioText" },
          { action: "click", selector: "button[type=submit],input[type=submit]", note: "Pause on CAPTCHA if present" },
        ],
        fixPatch: "If website field fails validation, prepend https:// explicitly and strip tracking parameters.",
        successCount: 4,
        failCount: 0,
        verifiedLive200: true,
      },
      {
        domainPattern: "default",
        cmsSignature: "discourse",
        moduleScope: "agent",
        backlinkType: "profile",
        errorSignature: "email_verify_required",
        title: "Discourse Profile Website & Bio Playbook",
        stepsJson: [
          { action: "click", selector: ".sign-up-button,button:has-text('Sign Up')" },
          { action: "check_mailbox", note: "Poll Outreach IMAP mailbox for Discourse activation URL" },
          { action: "navigate", valueHint: "/my/preferences/profile" },
          { action: "fill", selector: "#user-website,input[name=website]", valueHint: "clientTargetUrl" },
          { action: "fill", selector: "textarea.bio-composer", valueHint: "bioText" },
        ],
        fixPatch: "New Discourse trust-level 0 profiles may require brief onboarding wait or IMAP activation click before #user-website saves.",
        successCount: 3,
        failCount: 0,
        verifiedLive200: true,
      },
      {
        domainPattern: "default",
        cmsSignature: "wordpress",
        moduleScope: "agent",
        backlinkType: "comment",
        errorSignature: "selector_missing:input",
        title: "WordPress Author URL & Comment Form Playbook",
        stepsJson: [
          { action: "scroll", selector: "#respond,#commentform" },
          { action: "fill", selector: "input#author,input[name=author]", valueHint: "companyName" },
          { action: "fill", selector: "input#email,input[name=email]", valueHint: "outreachEmail" },
          { action: "fill", selector: "input#url,input[name=url]", valueHint: "clientTargetUrl" },
          { action: "fill", selector: "textarea#comment,textarea[name=comment]", valueHint: "bioText" },
        ],
        fixPatch: "When JetPack or WPForms wraps the comment block, locate iframe/label for 'Website' before typing URL.",
        successCount: 5,
        failCount: 1,
        verifiedLive200: true,
      },
      {
        domainPattern: "default",
        cmsSignature: "wordpress",
        moduleScope: "outreach",
        backlinkType: "guest_post",
        errorSignature: "none",
        title: "Editorial Contact & Write-For-Us Discovery",
        stepsJson: [
          { action: "crawl_links", valueHint: "/contact,/contact-us,/write-for-us,/guest-post,/about" },
          { action: "extract_emails", note: "Prefer mailto: editor/pitch addresses; skip noreply@" },
          { action: "extract_forms", note: "Map WPCF7 / WPForms message textarea if email hidden behind form" },
        ],
        fixPatch: "If contact page hides emails behind Contact Form 7, queue Web Form Submission for HITL approval.",
        successCount: 6,
        failCount: 0,
        verifiedLive200: true,
      },
      {
        domainPattern: "default",
        cmsSignature: "generic",
        moduleScope: "outreach",
        backlinkType: "contact_form",
        errorSignature: "form_validation",
        title: "Outreach Web Contact Form Auto-Submission",
        stepsJson: [
          { action: "inspect_form", note: "Map name, email, subject/website, message fields; block if CAPTCHA" },
          { action: "fill_from_prospect", valueHint: "approvedDraftBody" },
          { action: "submit_if_approved", note: "Only submit when human approved stage != hitl_review" },
        ],
        fixPatch: "Fill required 'Subject' or 'Company' inputs from prospect domain & anchorText when generic forms enforce extra required inputs.",
        successCount: 3,
        failCount: 0,
        verifiedLive200: true,
      },
    ]);
  }
}

export async function ensureModulesReady(): Promise<void> {
  if (globalModules.bmsModulesSchemaV13Ready) return;
  if (!globalModules.bmsModulesInitPromise) {
    globalModules.bmsModulesInitPromise = (async () => {
      try {
        await pool.query(MODULES_MIGRATION_SQL);
        await seedIfEmpty();
        globalModules.bmsModulesSchemaV13Ready = true;
      } finally {
        globalModules.bmsModulesInitPromise = undefined;
      }
    })();
  }
  await globalModules.bmsModulesInitPromise;
}
