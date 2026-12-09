"""Test harness. Every run builds a fresh prospectr_test database from the migrations."""

import os
import tempfile
from collections.abc import AsyncIterator
from pathlib import Path
from uuid import uuid4

import psycopg
import pyotp
import pytest
from cryptography.fernet import Fernet

BACKEND = Path(__file__).resolve().parent.parent
OWNER = "postgresql://prospectr_owner:prospectr_owner_dev@127.0.0.1:5544"

# Set before anything imports app.config: the settings object is cached on first use.
os.environ.update(
    ENV="dev",
    DATABASE_URL="postgresql+asyncpg://prospectr_app:prospectr_app_dev@127.0.0.1:5544/prospectr_test",
    MIGRATION_DATABASE_URL=f"{OWNER.replace('postgresql://', 'postgresql+psycopg://')}/prospectr_test",
    APP_DB_PASSWORD="prospectr_app_dev",
    DATA_ENCRYPTION_KEY=Fernet.generate_key().decode(),
    EVIDENCE_DIR=tempfile.mkdtemp(prefix="prospectr-evidence-"),
    UPLOAD_DIR=tempfile.mkdtemp(prefix="prospectr-uploads-"),
    # Tests submit forms at once; the minimum-time check has its own test.
    FORM_MIN_SECONDS="0",
    KMS_PROVIDER="local",
    KMS_LOCAL_KEYS="",
    BREVO_API_KEY="",
    ANCHOR_FILE="",
    ANCHOR_EMAIL="",
    TRUST_PROXY_HEADERS="false",
    ADMIN_ORIGIN="http://localhost:5174",
    RP_ID="localhost",
)

with psycopg.connect(f"{OWNER}/postgres", autocommit=True) as _conn:
    _conn.execute("DROP DATABASE IF EXISTS prospectr_test WITH (FORCE)")
    _conn.execute("CREATE DATABASE prospectr_test")

from alembic import command  # noqa: E402
from alembic.config import Config  # noqa: E402

_cfg = Config(str(BACKEND / "alembic.ini"))
_cfg.set_main_option("script_location", str(BACKEND / "migrations"))
command.upgrade(_cfg, "head")

from httpx import ASGITransport, AsyncClient  # noqa: E402
from sqlalchemy import text  # noqa: E402

from app.cli import bootstrap_admin  # noqa: E402
from app.db.session import SessionFactory, engine  # noqa: E402
from app.main import app  # noqa: E402
from app.shared import bot  # noqa: E402

API = "/api/v1"


class Admin:
    """A signed-in client that sends the CSRF header the way the admin app does."""

    def __init__(self, client: AsyncClient, email: str, secret: str) -> None:
        self.client = client
        self.email = email
        self.secret = secret

    def code(self) -> str:
        return pyotp.TOTP(self.secret).now()

    def _headers(self) -> dict[str, str]:
        return {"X-CSRF-Token": self.client.cookies.get("prospectr_csrf") or ""}

    async def get(self, path: str, **kw):  # type: ignore[no-untyped-def]
        return await self.client.get(API + path, **kw)

    async def post(self, path: str, json=None, **kw):  # type: ignore[no-untyped-def]
        return await self.client.post(API + path, json=json, headers=self._headers(), **kw)

    async def patch(self, path: str, json=None):  # type: ignore[no-untyped-def]
        return await self.client.patch(API + path, json=json, headers=self._headers())

    async def delete(self, path: str):  # type: ignore[no-untyped-def]
        return await self.client.delete(API + path, headers=self._headers())


BROWSER = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"
FORM_PATHS = ("/public/inquiries", "/public/teaser")


class SiteVisitor(AsyncClient):
    """Behaves like the public site: a browser that fetched a form token before posting.

    Pass `form_token` yourself to test what happens without a valid one.
    """

    async def post(self, url, *, json=None, **kw):  # type: ignore[no-untyped-def,override]
        if isinstance(json, dict) and "form_token" not in json and any(p in str(url) for p in FORM_PATHS):
            json = {**json, "form_token": bot.issue()}
        return await super().post(url, json=json, **kw)


def new_client() -> AsyncClient:
    return SiteVisitor(
        transport=ASGITransport(app=app), base_url="http://localhost:5174", headers={"User-Agent": BROWSER}
    )


async def accept_invite_with_totp(link: str, name: str = "Test Person") -> Admin:
    """Walk an invite link through the authenticator-app path and return the session."""
    token = link.split("token=")[1]
    client = new_client()
    setup = await client.post(f"{API}/auth/invites/{token}/totp/setup")
    assert setup.status_code == 200, setup.text
    secret = setup.json()["data"]["secret"]
    done = await client.post(
        f"{API}/auth/invites/{token}/totp/verify",
        json={"full_name": name, "code": pyotp.TOTP(secret).now()},
    )
    assert done.status_code == 200, done.text
    me = await client.get(f"{API}/auth/me")
    return Admin(client, me.json()["data"]["email"], secret)


@pytest.fixture(autouse=True)
async def _clean_rate_limits() -> AsyncIterator[None]:
    async with SessionFactory() as db, db.begin():
        await db.execute(text("DELETE FROM rate_limits"))
    yield


@pytest.fixture(scope="session", autouse=True)
async def _dispose_engine() -> AsyncIterator[None]:
    yield
    await engine.dispose()


@pytest.fixture
async def super_admin() -> AsyncIterator[Admin]:
    link = await bootstrap_admin(f"owner-{uuid4().hex[:8]}@example.com", "Owner")
    admin = await accept_invite_with_totp(link, "Owner")
    yield admin
    await admin.client.aclose()


@pytest.fixture
async def anon() -> AsyncIterator[AsyncClient]:
    async with new_client() as client:
        yield client


async def invite(admin: Admin, role: str) -> Admin:
    """Have a Super Admin invite someone, then accept as that person."""
    response = await admin.post(
        "/users/invite", {"email": f"{role}-{uuid4().hex[:8]}@example.com", "role": role}
    )
    assert response.status_code == 201, response.text
    return await accept_invite_with_totp(response.json()["data"]["invite_link"], role)
