"""Foundation: tenancy, identity, audit log, jobs, audits, inquiries, compliance.

Every tenant table carries tenant_id and has row-level security forced on it
(FR-SEC-003). The API connects as prospectr_app, which owns nothing and cannot
bypass a policy. Public website writes run as prospectr_public, which holds
INSERT and nothing else (FR-WEB-007).

Revision ID: 0001
"""

import os

from alembic import op

revision = "0001"
down_revision = None
branch_labels = None
depends_on = None

# Tables isolated purely by tenant.
TENANT_TABLES = [
    "organizations",
    "lead_audits",
    "evidence",
    "inbound_inquiries",
    "consent_log",
    "suppressions",
    "provenance",
    "site_events",
    "audit_log",
]
# Identity tables are also readable in the 'auth' context, because a login has
# to find the user before it knows the tenant.
AUTH_TABLES = ["users", "webauthn_credentials", "recovery_codes", "invites", "sessions"]


def upgrade() -> None:
    app_password = os.environ.get("APP_DB_PASSWORD", "")
    if not app_password or "'" in app_password:
        raise RuntimeError("APP_DB_PASSWORD must be set (and hold no quote) to create prospectr_app")

    op.execute("CREATE EXTENSION IF NOT EXISTS pgcrypto")
    op.execute("CREATE EXTENSION IF NOT EXISTS citext")

    op.execute(
        f"""
        DO $$ BEGIN
          IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'prospectr_public') THEN
            CREATE ROLE prospectr_public NOLOGIN;
          END IF;
          IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'prospectr_app') THEN
            CREATE ROLE prospectr_app LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE
              PASSWORD '{app_password}';
          ELSE
            ALTER ROLE prospectr_app PASSWORD '{app_password}';
          END IF;
        END $$;
        """
    )
    # prospectr_app may step down to the insert-only role for public requests.
    op.execute("GRANT prospectr_public TO prospectr_app")

    op.execute(
        """
        CREATE FUNCTION app_tenant() RETURNS uuid LANGUAGE sql STABLE AS
          $$ SELECT nullif(current_setting('app.tenant_id', true), '')::uuid $$;
        CREATE FUNCTION app_context() RETURNS text LANGUAGE sql STABLE AS
          $$ SELECT coalesce(current_setting('app.context', true), '') $$;
        """
    )

    op.execute(
        """
        CREATE TABLE tenants (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          name text NOT NULL,
          slug text NOT NULL UNIQUE,
          created_at timestamptz NOT NULL DEFAULT now()
        );

        CREATE TABLE users (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          tenant_id uuid NOT NULL REFERENCES tenants(id),
          email citext NOT NULL UNIQUE,
          full_name text NOT NULL DEFAULT '',
          role text NOT NULL CHECK (role IN ('super_admin','scraper_operator','sdr','delivery')),
          status text NOT NULL DEFAULT 'invited' CHECK (status IN ('invited','active','disabled')),
          totp_secret_enc text,
          totp_confirmed_at timestamptz,
          failed_totp_count int NOT NULL DEFAULT 0,
          locked_until timestamptz,
          last_login_at timestamptz,
          created_at timestamptz NOT NULL DEFAULT now()
        );
        CREATE INDEX users_tenant_idx ON users(tenant_id);

        CREATE TABLE webauthn_credentials (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          tenant_id uuid NOT NULL REFERENCES tenants(id),
          user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          credential_id bytea NOT NULL UNIQUE,
          public_key bytea NOT NULL,
          sign_count bigint NOT NULL DEFAULT 0,
          name text NOT NULL DEFAULT 'Passkey',
          created_at timestamptz NOT NULL DEFAULT now(),
          last_used_at timestamptz
        );
        CREATE INDEX webauthn_credentials_user_idx ON webauthn_credentials(user_id);

        CREATE TABLE recovery_codes (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          tenant_id uuid NOT NULL REFERENCES tenants(id),
          user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          code_hash text NOT NULL,
          used_at timestamptz
        );
        CREATE INDEX recovery_codes_user_idx ON recovery_codes(user_id);

        CREATE TABLE invites (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          tenant_id uuid NOT NULL REFERENCES tenants(id),
          user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          token_hash text NOT NULL UNIQUE,
          invited_by uuid REFERENCES users(id),
          expires_at timestamptz NOT NULL,
          accepted_at timestamptz,
          revoked_at timestamptz,
          created_at timestamptz NOT NULL DEFAULT now()
        );

        CREATE TABLE sessions (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          tenant_id uuid NOT NULL REFERENCES tenants(id),
          user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          token_hash text NOT NULL UNIQUE,
          csrf_hash text NOT NULL,
          method text NOT NULL,
          ip text,
          user_agent text,
          created_at timestamptz NOT NULL DEFAULT now(),
          last_seen_at timestamptz NOT NULL DEFAULT now(),
          auth_at timestamptz NOT NULL DEFAULT now(),
          expires_at timestamptz NOT NULL,
          revoked_at timestamptz
        );
        CREATE INDEX sessions_user_idx ON sessions(user_id);

        -- Short-lived WebAuthn challenges and pending TOTP enrolments. No tenant
        -- data: rows are random bytes that expire within minutes.
        CREATE TABLE auth_challenges (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          purpose text NOT NULL,
          challenge bytea NOT NULL,
          user_id uuid,
          expires_at timestamptz NOT NULL
        );

        CREATE TABLE rate_limits (
          key text NOT NULL,
          window_start timestamptz NOT NULL,
          count int NOT NULL DEFAULT 0,
          PRIMARY KEY (key, window_start)
        );

        CREATE TABLE organizations (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          tenant_id uuid NOT NULL REFERENCES tenants(id),
          name text NOT NULL,
          niche text,
          address text,
          phone text,
          domain text,
          tier text,
          source text,
          created_at timestamptz NOT NULL DEFAULT now()
        );
        CREATE INDEX organizations_tenant_domain_idx ON organizations(tenant_id, domain);

        CREATE TABLE jobs (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          tenant_id uuid NOT NULL REFERENCES tenants(id),
          type text NOT NULL,
          payload jsonb NOT NULL DEFAULT '{}',
          status text NOT NULL DEFAULT 'queued'
            CHECK (status IN ('queued','running','completed','failed','paused','cancelled')),
          attempts int NOT NULL DEFAULT 0,
          max_attempts int NOT NULL DEFAULT 3,
          run_at timestamptz NOT NULL DEFAULT now(),
          worker_id text,
          started_at timestamptz,
          finished_at timestamptz,
          last_error text,
          created_by uuid REFERENCES users(id),
          created_at timestamptz NOT NULL DEFAULT now()
        );
        CREATE INDEX jobs_claim_idx ON jobs(run_at) WHERE status = 'queued';
        CREATE INDEX jobs_tenant_created_idx ON jobs(tenant_id, created_at DESC);

        CREATE TABLE workers (
          id text PRIMARY KEY,
          hostname text NOT NULL,
          pid int NOT NULL,
          started_at timestamptz NOT NULL DEFAULT now(),
          last_heartbeat_at timestamptz NOT NULL DEFAULT now(),
          current_job_id uuid,
          jobs_done int NOT NULL DEFAULT 0
        );

        CREATE TABLE lead_audits (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          tenant_id uuid NOT NULL REFERENCES tenants(id),
          org_id uuid REFERENCES organizations(id),
          kind text NOT NULL CHECK (kind IN ('teaser','deep')),
          url text NOT NULL,
          final_url text,
          niche text,
          status text NOT NULL DEFAULT 'queued'
            CHECK (status IN ('queued','running','completed','failed')),
          progress jsonb NOT NULL DEFAULT '[]',
          score int,
          flaws jsonb NOT NULL DEFAULT '[]',
          stack jsonb NOT NULL DEFAULT '[]',
          metrics jsonb NOT NULL DEFAULT '{}',
          pages jsonb NOT NULL DEFAULT '[]',
          rule_version text,
          public_token text UNIQUE,
          unlocked_at timestamptz,
          requested_ip text,
          job_id uuid,
          error text,
          created_by uuid REFERENCES users(id),
          created_at timestamptz NOT NULL DEFAULT now(),
          run_at timestamptz
        );
        CREATE INDEX lead_audits_tenant_created_idx ON lead_audits(tenant_id, created_at DESC);

        CREATE TABLE evidence (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          tenant_id uuid NOT NULL REFERENCES tenants(id),
          audit_id uuid NOT NULL REFERENCES lead_audits(id) ON DELETE CASCADE,
          type text NOT NULL,
          storage_key text NOT NULL,
          sha256 text NOT NULL,
          content_type text NOT NULL,
          meta jsonb NOT NULL DEFAULT '{}',
          captured_at timestamptz NOT NULL DEFAULT now()
        );
        CREATE INDEX evidence_audit_idx ON evidence(audit_id);

        CREATE TABLE inbound_inquiries (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          tenant_id uuid NOT NULL REFERENCES tenants(id),
          name text NOT NULL,
          email citext NOT NULL,
          phone text,
          niche text,
          url text,
          notes text,
          source text NOT NULL DEFAULT 'contact_form',
          utm jsonb NOT NULL DEFAULT '{}',
          consent boolean NOT NULL,
          status text NOT NULL DEFAULT 'new'
            CHECK (status IN ('new','contacted','qualified','closed','spam')),
          assigned_to uuid REFERENCES users(id),
          first_response_at timestamptz,
          audit_id uuid REFERENCES lead_audits(id),
          ip text,
          created_at timestamptz NOT NULL DEFAULT now(),
          updated_at timestamptz NOT NULL DEFAULT now()
        );
        CREATE INDEX inbound_inquiries_tenant_created_idx
          ON inbound_inquiries(tenant_id, created_at DESC);

        CREATE TABLE consent_log (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          tenant_id uuid NOT NULL REFERENCES tenants(id),
          subject text NOT NULL,
          purpose text NOT NULL,
          status text NOT NULL CHECK (status IN ('granted','denied','withdrawn')),
          source text NOT NULL,
          ip text,
          ts timestamptz NOT NULL DEFAULT now()
        );
        CREATE INDEX consent_log_tenant_ts_idx ON consent_log(tenant_id, ts DESC);

        CREATE TABLE suppressions (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          tenant_id uuid NOT NULL REFERENCES tenants(id),
          identifier_hash text NOT NULL,
          identifier_hint text NOT NULL,
          scope text NOT NULL DEFAULT 'global',
          reason text NOT NULL,
          created_by uuid REFERENCES users(id),
          created_at timestamptz NOT NULL DEFAULT now(),
          UNIQUE (tenant_id, identifier_hash, scope)
        );

        CREATE TABLE provenance (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          tenant_id uuid NOT NULL REFERENCES tenants(id),
          entity_type text NOT NULL,
          entity_id uuid NOT NULL,
          field text NOT NULL,
          source text NOT NULL,
          legal_basis text NOT NULL,
          collected_at timestamptz NOT NULL DEFAULT now()
        );
        CREATE INDEX provenance_entity_idx ON provenance(tenant_id, entity_type, entity_id);

        CREATE TABLE site_events (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          tenant_id uuid NOT NULL REFERENCES tenants(id),
          name text NOT NULL,
          path text,
          utm jsonb NOT NULL DEFAULT '{}',
          ts timestamptz NOT NULL DEFAULT now()
        );
        CREATE INDEX site_events_tenant_ts_idx ON site_events(tenant_id, ts DESC);

        CREATE TABLE audit_log (
          id bigserial PRIMARY KEY,
          tenant_id uuid NOT NULL REFERENCES tenants(id),
          seq bigint NOT NULL,
          actor_user_id uuid,
          actor_label text NOT NULL,
          action text NOT NULL,
          entity_type text NOT NULL,
          entity_id text NOT NULL DEFAULT '',
          ip text,
          ts timestamptz NOT NULL,
          diff jsonb NOT NULL DEFAULT '{}',
          prev_hash text NOT NULL,
          hash text NOT NULL,
          UNIQUE (tenant_id, seq)
        );
        CREATE INDEX audit_log_tenant_ts_idx ON audit_log(tenant_id, ts DESC);
        """
    )

    # ---- immutable, hash-chained audit log (FR-OPS-003, FR-OPS-004) ----
    op.execute(
        """
        CREATE FUNCTION audit_log_row_hash(
          p_prev text, p_tenant uuid, p_seq bigint, p_actor uuid, p_label text, p_action text,
          p_entity_type text, p_entity_id text, p_ip text, p_ts timestamptz, p_diff jsonb
        ) RETURNS text LANGUAGE sql IMMUTABLE AS $$
          SELECT encode(digest(concat_ws('|',
            p_prev, p_tenant::text, p_seq::text, coalesce(p_actor::text, ''), p_label, p_action,
            p_entity_type, p_entity_id, coalesce(p_ip, ''),
            to_char(p_ts AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US'), p_diff::text
          ), 'sha256'), 'hex')
        $$;

        CREATE FUNCTION audit_log_chain() RETURNS trigger LANGUAGE plpgsql AS $$
        DECLARE
          last_seq bigint;
          last_hash text;
        BEGIN
          -- One writer per tenant at a time, so seq and the chain never fork.
          PERFORM pg_advisory_xact_lock(hashtextextended('audit_log:' || NEW.tenant_id::text, 0));
          SELECT seq, hash INTO last_seq, last_hash FROM audit_log
            WHERE tenant_id = NEW.tenant_id ORDER BY seq DESC LIMIT 1;
          NEW.seq := coalesce(last_seq, 0) + 1;
          NEW.prev_hash := coalesce(last_hash, repeat('0', 64));
          NEW.ts := clock_timestamp();
          NEW.hash := audit_log_row_hash(NEW.prev_hash, NEW.tenant_id, NEW.seq, NEW.actor_user_id,
            NEW.actor_label, NEW.action, NEW.entity_type, NEW.entity_id, NEW.ip, NEW.ts, NEW.diff);
          RETURN NEW;
        END $$;

        CREATE FUNCTION audit_log_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
          RAISE EXCEPTION 'audit_log is append-only' USING ERRCODE = 'insufficient_privilege';
        END $$;

        CREATE TRIGGER audit_log_chain_trg BEFORE INSERT ON audit_log
          FOR EACH ROW EXECUTE FUNCTION audit_log_chain();
        CREATE TRIGGER audit_log_no_change BEFORE UPDATE OR DELETE ON audit_log
          FOR EACH ROW EXECUTE FUNCTION audit_log_immutable();
        CREATE TRIGGER audit_log_no_truncate BEFORE TRUNCATE ON audit_log
          FOR EACH STATEMENT EXECUTE FUNCTION audit_log_immutable();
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
    for table in AUTH_TABLES:
        op.execute(
            f"""
            ALTER TABLE {table} ENABLE ROW LEVEL SECURITY;
            ALTER TABLE {table} FORCE ROW LEVEL SECURITY;
            CREATE POLICY tenant_isolation ON {table}
              USING (tenant_id = app_tenant() OR app_context() = 'auth')
              WITH CHECK (tenant_id = app_tenant() OR app_context() = 'auth');
            """
        )
    op.execute(
        """
        ALTER TABLE tenants ENABLE ROW LEVEL SECURITY;
        ALTER TABLE tenants FORCE ROW LEVEL SECURITY;
        CREATE POLICY tenant_isolation ON tenants
          USING (id = app_tenant() OR app_context() IN ('auth', 'system'))
          WITH CHECK (app_context() = 'system');

        -- Workers claim jobs across tenants, then switch to the job's tenant.
        ALTER TABLE jobs ENABLE ROW LEVEL SECURITY;
        ALTER TABLE jobs FORCE ROW LEVEL SECURITY;
        CREATE POLICY tenant_isolation ON jobs
          USING (tenant_id = app_tenant() OR app_context() = 'worker')
          WITH CHECK (tenant_id = app_tenant() OR app_context() = 'worker');
        """
    )

    # ---- privileges ----
    op.execute(
        """
        GRANT USAGE ON SCHEMA public TO prospectr_app, prospectr_public;
        GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO prospectr_app;
        GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO prospectr_app;
        REVOKE UPDATE, DELETE, TRUNCATE ON audit_log FROM prospectr_app;
        REVOKE INSERT, UPDATE, DELETE ON tenants FROM prospectr_app;
        GRANT INSERT ON tenants TO prospectr_app;

        -- The public website: insert-only, on exactly three tables.
        GRANT INSERT ON inbound_inquiries, consent_log, site_events TO prospectr_public;
        """
    )


def downgrade() -> None:
    raise RuntimeError("The foundation migration is not reversible. Drop the database instead.")
