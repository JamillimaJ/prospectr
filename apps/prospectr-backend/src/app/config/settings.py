"""Runtime configuration, read once from the environment."""

from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    env: str = "dev"
    database_url: str
    migration_database_url: str = ""
    data_encryption_key: str

    rp_id: str = "localhost"
    rp_name: str = "Prospectr"
    admin_origin: str = "http://localhost:5174"
    site_origin: str = "http://localhost:5175"
    public_company_name: str = "Company X"

    default_tenant_slug: str = "prospectr"
    evidence_dir: Path = Path("var/evidence")
    upload_dir: Path = Path("var/uploads")
    trust_proxy_headers: bool = False

    # Key management (FR-SEC-008). "local" reads KMS_LOCAL_KEYS; "vault" uses Vault transit.
    kms_provider: str = "local"
    kms_local_keys: str = ""
    vault_addr: str = ""
    vault_token: str = ""
    vault_transit_key: str = "prospectr"

    # Sessions (FR-SEC-010).
    session_idle_minutes: int = 30
    session_absolute_hours: int = 12
    step_up_minutes: int = 10
    invite_ttl_hours: int = 72
    device_cookie_days: int = 400

    # Public teaser (FR-WEB-005).
    teaser_per_ip_per_hour: int = 5
    teaser_global_per_hour: int = 120
    inquiry_per_ip_per_hour: int = 10
    teaser_deadline_seconds: int = 26
    deep_audit_deadline_seconds: int = 170

    # Forms (FR-WEB-033). A token is valid from form_min_seconds until form_token_ttl_seconds.
    form_min_seconds: int = 2
    form_token_ttl_seconds: int = 7200
    upload_max_bytes: int = 10 * 1024 * 1024
    uploads_per_ip_per_hour: int = 20
    clamav_host: str = ""
    clamav_port: int = 3310

    # Outbound email (Brevo). With no API key, messages are written to the outbox
    # and the log instead of being sent, which is what development wants.
    brevo_api_key: str = ""
    brevo_api_url: str = "https://api.brevo.com/v3/smtp/email"
    brevo_webhook_secret: str = ""
    email_from_address: str = ""
    email_from_name: str = ""
    email_reply_to: str = ""
    email_daily_cap: int = 300
    notify_email: str = ""

    # Crawling (FR-CMPL-004).
    audit_user_agent: str = "ProspectrAudit/0.2 (+site audit; contact via website)"
    crawl_min_delay_ms: int = 500
    crawl_max_delay_ms: int = 10_000

    # Audit-log anchoring (FR-OPS-004). Either or both.
    anchor_file: str = ""
    anchor_email: str = ""

    @property
    def is_dev(self) -> bool:
        return self.env == "dev"

    @property
    def cookie_secure(self) -> bool:
        return not self.is_dev


@lru_cache
def get_settings() -> Settings:
    return Settings()
