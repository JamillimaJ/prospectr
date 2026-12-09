"""Completion of the foundation slice.

Adds what the partly met requirements were missing: workspace settings and
limits, device-bound sessions, the email outbox, rule-pack audit data and
resumable page tasks, the site tools (redirects, 404 log, experiments, uploads),
proxies, circuit breakers, crawl politeness, audit-log anchors and data-subject
requests.

Every new tenant table gets its policy and grants here, in the migration that
creates it.

Revision ID: 0002
"""

from alembic import op

revision = "0002"
down_revision = "0001"
branch_labels = None
depends_on = None

TENANT_TABLES = [
    "usage_counters",
    "audit_pages",
    "redirects",
    "not_found_hits",
    "experiments",
    "uploads",
    "proxies",
    "audit_anchors",
    "dsar_requests",
    "ad_checks",
]


def upgrade() -> None:
    op.execute(
        """
        -- ---- workspaces (FR-PLT-001) ----
        ALTER TABLE tenants
          ADD COLUMN branding jsonb NOT NULL DEFAULT '{}',
          ADD COLUMN plan text NOT NULL DEFAULT 'internal',
          ADD COLUMN plan_status text NOT NULL DEFAULT 'active'
            CHECK (plan_status IN ('trialing','active','past_due','suspended','cancelled')),
          ADD COLUMN limits jsonb NOT NULL DEFAULT '{}',
          ADD COLUMN billing jsonb NOT NULL DEFAULT '{}';

        CREATE TABLE tenant_domains (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          tenant_id uuid NOT NULL REFERENCES tenants(id),
          domain citext NOT NULL UNIQUE,
          kind text NOT NULL CHECK (kind IN ('site','admin')),
          verify_token text NOT NULL,
          verified_at timestamptz,
          created_at timestamptz NOT NULL DEFAULT now()
        );

        -- Metered usage: one row per tenant, metric and day. Limits and billing read it.
        CREATE TABLE usage_counters (
          tenant_id uuid NOT NULL REFERENCES tenants(id),
          metric text NOT NULL,
          day date NOT NULL,
          count bigint NOT NULL DEFAULT 0,
          PRIMARY KEY (tenant_id, metric, day)
        );

        -- ---- device-bound sessions (FR-SEC-010) ----
        ALTER TABLE sessions ADD COLUMN device_hash text;

        CREATE TABLE user_devices (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          tenant_id uuid NOT NULL REFERENCES tenants(id),
          user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          device_hash text NOT NULL,
          user_agent text,
          first_seen_at timestamptz NOT NULL DEFAULT now(),
          last_seen_at timestamptz NOT NULL DEFAULT now(),
          UNIQUE (user_id, device_hash)
        );

        -- ---- jobs: dead-letter history (FR-PLT-005) ----
        ALTER TABLE jobs
          ADD COLUMN errors jsonb NOT NULL DEFAULT '[]',
          ADD COLUMN dead_lettered_at timestamptz;
        CREATE INDEX jobs_dead_idx ON jobs(tenant_id, dead_lettered_at DESC)
          WHERE dead_lettered_at IS NOT NULL;
        CREATE INDEX jobs_type_status_idx ON jobs(type, status);

        -- Shared by every process, like rate_limits. Holds no tenant data.
        CREATE TABLE circuit_breakers (
          key text PRIMARY KEY,
          state text NOT NULL DEFAULT 'closed' CHECK (state IN ('closed','open','half_open')),
          failures int NOT NULL DEFAULT 0,
          opened_at timestamptz,
          last_failure_at timestamptz,
          last_error text,
          updated_at timestamptz NOT NULL DEFAULT now()
        );

        -- One row per host any crawler talks to (FR-CMPL-004). Reserving the next
        -- slot is a single UPDATE, so parallel workers queue politely.
        CREATE TABLE host_politeness (
          host text PRIMARY KEY,
          next_allowed_at timestamptz NOT NULL DEFAULT now(),
          crawl_delay_ms int NOT NULL DEFAULT 0,
          updated_at timestamptz NOT NULL DEFAULT now()
        );

        -- ---- audits: rule packs, revenue leak, resumable page tasks ----
        ALTER TABLE lead_audits
          ADD COLUMN rule_packs jsonb NOT NULL DEFAULT '[]',
          ADD COLUMN inputs jsonb NOT NULL DEFAULT '{}',
          ADD COLUMN revenue_leak jsonb,
          ADD COLUMN checkpoint jsonb NOT NULL DEFAULT '{}';

        CREATE TABLE audit_pages (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          tenant_id uuid NOT NULL REFERENCES tenants(id),
          audit_id uuid NOT NULL REFERENCES lead_audits(id) ON DELETE CASCADE,
          url text NOT NULL,
          status int,
          ms int,
          facts jsonb NOT NULL DEFAULT '{}',
          fetched_at timestamptz NOT NULL DEFAULT now(),
          UNIQUE (audit_id, url)
        );

        CREATE TABLE ad_checks (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          tenant_id uuid NOT NULL REFERENCES tenants(id),
          url text NOT NULL,
          domain text NOT NULL,
          status text NOT NULL DEFAULT 'queued'
            CHECK (status IN ('queued','running','completed','failed')),
          google_ads boolean,
          meta_pixel boolean,
          local_services_badge boolean,
          signals jsonb NOT NULL DEFAULT '[]',
          error text,
          job_id uuid,
          created_by uuid REFERENCES users(id),
          created_at timestamptz NOT NULL DEFAULT now(),
          checked_at timestamptz
        );
        CREATE INDEX ad_checks_tenant_created_idx ON ad_checks(tenant_id, created_at DESC);

        -- ---- email outbox (Brevo) ----
        CREATE TABLE email_messages (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          tenant_id uuid NOT NULL REFERENCES tenants(id),
          to_email citext NOT NULL,
          to_name text NOT NULL DEFAULT '',
          template text NOT NULL,
          category text NOT NULL CHECK (category IN ('account','security','reply','report','ops')),
          subject text NOT NULL,
          html text NOT NULL,
          body_text text NOT NULL,
          status text NOT NULL DEFAULT 'queued' CHECK (status IN
            ('queued','sent','delivered','deferred','bounced','complained','blocked',
             'suppressed','failed','logged')),
          provider text,
          provider_message_id text,
          error text,
          events jsonb NOT NULL DEFAULT '[]',
          related_type text,
          related_id text,
          created_at timestamptz NOT NULL DEFAULT now(),
          sent_at timestamptz
        );
        CREATE INDEX email_messages_tenant_created_idx ON email_messages(tenant_id, created_at DESC);
        CREATE INDEX email_messages_provider_idx ON email_messages(provider_message_id);

        -- ---- public site tools ----
        CREATE TABLE redirects (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          tenant_id uuid NOT NULL REFERENCES tenants(id),
          from_path text NOT NULL,
          to_url text NOT NULL,
          status int NOT NULL DEFAULT 301 CHECK (status IN (301, 302)),
          active boolean NOT NULL DEFAULT true,
          note text NOT NULL DEFAULT '',
          created_by uuid REFERENCES users(id),
          created_at timestamptz NOT NULL DEFAULT now(),
          UNIQUE (tenant_id, from_path)
        );

        CREATE TABLE not_found_hits (
          tenant_id uuid NOT NULL REFERENCES tenants(id),
          path text NOT NULL,
          hits bigint NOT NULL DEFAULT 1,
          last_referrer text,
          first_seen_at timestamptz NOT NULL DEFAULT now(),
          last_seen_at timestamptz NOT NULL DEFAULT now(),
          resolved_at timestamptz,
          PRIMARY KEY (tenant_id, path)
        );

        CREATE TABLE experiments (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          tenant_id uuid NOT NULL REFERENCES tenants(id),
          key text NOT NULL,
          name text NOT NULL,
          hypothesis text NOT NULL DEFAULT '',
          status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','running','stopped')),
          variants jsonb NOT NULL,
          started_at timestamptz,
          stopped_at timestamptz,
          created_by uuid REFERENCES users(id),
          created_at timestamptz NOT NULL DEFAULT now(),
          UNIQUE (tenant_id, key)
        );

        ALTER TABLE site_events
          ADD COLUMN visitor_id text,
          ADD COLUMN props jsonb NOT NULL DEFAULT '{}';
        CREATE INDEX site_events_visitor_idx ON site_events(tenant_id, visitor_id, ts)
          WHERE visitor_id IS NOT NULL;
        CREATE INDEX site_events_name_ts_idx ON site_events(tenant_id, name, ts);

        ALTER TABLE consent_log
          ADD COLUMN region text,
          ADD COLUMN policy text,
          ADD COLUMN gpc boolean;

        ALTER TABLE inbound_inquiries ADD COLUMN page_path text;

        CREATE TABLE uploads (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          tenant_id uuid NOT NULL REFERENCES tenants(id),
          inquiry_id uuid REFERENCES inbound_inquiries(id) ON DELETE CASCADE,
          name text NOT NULL,
          size bigint NOT NULL,
          content_type text NOT NULL,
          sha256 text NOT NULL,
          storage_key text NOT NULL,
          scan_status text NOT NULL CHECK (scan_status IN ('clean','rejected')),
          scan_detail text NOT NULL DEFAULT '',
          scanners jsonb NOT NULL DEFAULT '[]',
          ip text,
          created_at timestamptz NOT NULL DEFAULT now()
        );
        CREATE INDEX uploads_inquiry_idx ON uploads(inquiry_id);

        -- ---- proxies (FR-OPS-002) ----
        CREATE TABLE proxies (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          tenant_id uuid NOT NULL REFERENCES tenants(id),
          label text NOT NULL,
          url_enc text NOT NULL,
          host_hint text NOT NULL,
          enabled boolean NOT NULL DEFAULT true,
          healthy boolean,
          latency_ms int,
          consecutive_failures int NOT NULL DEFAULT 0,
          last_error text,
          last_checked_at timestamptz,
          last_ok_at timestamptz,
          last_used_at timestamptz,
          created_by uuid REFERENCES users(id),
          created_at timestamptz NOT NULL DEFAULT now()
        );

        -- ---- audit-log anchors (FR-OPS-004) ----
        CREATE TABLE audit_anchors (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          tenant_id uuid NOT NULL REFERENCES tenants(id),
          seq bigint NOT NULL,
          head_hash text NOT NULL,
          provider text NOT NULL,
          reference text NOT NULL DEFAULT '',
          anchored_at timestamptz NOT NULL DEFAULT now()
        );
        CREATE INDEX audit_anchors_tenant_idx ON audit_anchors(tenant_id, seq DESC);

        -- ---- data-subject requests (FR-CMPL-002) ----
        CREATE TABLE dsar_requests (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          tenant_id uuid NOT NULL REFERENCES tenants(id),
          kind text NOT NULL CHECK (kind IN ('export','correct','delete')),
          subject_hash text NOT NULL,
          subject_hint text NOT NULL,
          summary jsonb NOT NULL DEFAULT '{}',
          handled_by uuid REFERENCES users(id),
          created_at timestamptz NOT NULL DEFAULT now()
        );
        CREATE INDEX dsar_requests_tenant_idx ON dsar_requests(tenant_id, created_at DESC);
        """
    )

    # ---- row-level security ----
    for table in TENANT_TABLES:
        op.execute(
            f"""
            ALTER TABLE {table} ENABLE ROW LEVEL SECURITY;
            ALTER TABLE {table} FORCE ROW LEVEL SECURITY;
            CREATE POLICY tenant_isolation ON {table}
              USING (tenant_id = app_tenant()) WITH CHECK (tenant_id = app_tenant());
            """
        )
    op.execute(
        """
        -- A request arrives with a Host header before any tenant is known, and a
        -- sign-in has to recognise a device before it knows the tenant.
        ALTER TABLE tenant_domains ENABLE ROW LEVEL SECURITY;
        ALTER TABLE tenant_domains FORCE ROW LEVEL SECURITY;
        CREATE POLICY tenant_isolation ON tenant_domains
          USING (tenant_id = app_tenant() OR app_context() = 'auth')
          WITH CHECK (tenant_id = app_tenant());

        ALTER TABLE user_devices ENABLE ROW LEVEL SECURITY;
        ALTER TABLE user_devices FORCE ROW LEVEL SECURITY;
        CREATE POLICY tenant_isolation ON user_devices
          USING (tenant_id = app_tenant() OR app_context() = 'auth')
          WITH CHECK (tenant_id = app_tenant() OR app_context() = 'auth');

        -- A delivery webhook names a provider message, not a tenant.
        ALTER TABLE email_messages ENABLE ROW LEVEL SECURITY;
        ALTER TABLE email_messages FORCE ROW LEVEL SECURITY;
        CREATE POLICY tenant_isolation ON email_messages
          USING (tenant_id = app_tenant() OR app_context() = 'system')
          WITH CHECK (tenant_id = app_tenant() OR app_context() = 'system');

        -- The scheduler lists tenants to enqueue their periodic jobs.
        DROP POLICY tenant_isolation ON tenants;
        CREATE POLICY tenant_isolation ON tenants
          USING (id = app_tenant() OR app_context() IN ('auth', 'system', 'worker'))
          WITH CHECK (app_context() = 'system');
        """
    )

    # ---- privileges ----
    op.execute(
        """
        GRANT SELECT, INSERT, UPDATE, DELETE ON
          tenant_domains, usage_counters, user_devices, circuit_breakers, host_politeness,
          audit_pages, ad_checks, email_messages, redirects, not_found_hits, experiments,
          uploads, proxies, dsar_requests
          TO prospectr_app;
        -- Anchors are evidence about the log: written once, never edited.
        GRANT SELECT, INSERT ON audit_anchors TO prospectr_app;
        -- Workspace settings are edited by a Super Admin through the API.
        GRANT UPDATE (name, branding, plan, plan_status, limits, billing) ON tenants TO prospectr_app;
        """
    )


def downgrade() -> None:
    raise RuntimeError("Not reversible. Restore from a backup instead.")
