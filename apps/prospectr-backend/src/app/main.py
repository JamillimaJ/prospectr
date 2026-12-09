"""The API application."""

from collections.abc import Awaitable, Callable
from uuid import uuid4

from fastapi import FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text

from app.config.settings import get_settings
from app.db.session import engine
from app.error.app_error import AppError, install_error_handlers
from app.routes import api_router
from app.shared import crypto

# The migration this build was written against. Bump it with each new migration.
EXPECTED_SCHEMA = "0002"

SECURITY_HEADERS = {
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Cross-Origin-Opener-Policy": "same-origin",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
}


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title="Prospectr API",
        version="0.1.0",
        # The interactive docs describe every admin route, so they stay off outside development.
        docs_url="/api/docs" if settings.is_dev else None,
        redoc_url=None,
        openapi_url="/api/openapi.json" if settings.is_dev else None,
    )
    install_error_handlers(app)

    @app.middleware("http")
    async def request_context(
        request: Request, call_next: Callable[[Request], Awaitable[Response]]
    ) -> Response:
        request.state.request_id = uuid4().hex[:16]
        response = await call_next(request)
        response.headers["X-Request-ID"] = request.state.request_id
        for header, value in SECURITY_HEADERS.items():
            response.headers.setdefault(header, value)
        if request.url.path.startswith("/api/") and "cache-control" not in response.headers:
            response.headers["Cache-Control"] = "no-store"
        if not settings.is_dev:
            response.headers.setdefault("Strict-Transport-Security", "max-age=31536000; includeSubDomains")
        return response

    # Both front ends reach the API through a same-origin /api proxy. CORS is
    # listed only so a direct call from either origin still works in development.
    app.add_middleware(
        CORSMiddleware,
        allow_origins=[settings.admin_origin, settings.site_origin],
        allow_credentials=True,
        allow_methods=["GET", "POST", "PATCH", "DELETE"],
        allow_headers=["Content-Type", "X-CSRF-Token"],
    )

    app.include_router(api_router)

    @app.get("/api/health", tags=["health"])
    async def health() -> dict[str, str]:
        try:
            async with engine.connect() as connection:
                await connection.execute(text("SELECT 1"))
        except Exception as exc:
            raise AppError(503, "DATABASE_DOWN", "The database is not reachable") from exc
        return {"status": "ok"}

    @app.get("/api/ready", tags=["health"])
    async def ready() -> dict[str, object]:
        """Fit to take traffic: the database answers, the schema is the one this
        build expects, and the key provider can be reached. A blue/green switch
        waits on this, where /api/health only says the process is up."""
        checks: dict[str, str] = {}
        try:
            async with engine.connect() as connection:
                version = (
                    await connection.execute(text("SELECT version_num FROM alembic_version"))
                ).scalar_one()
            checks["database"] = "ok"
            checks["schema"] = (
                "ok" if version == EXPECTED_SCHEMA else f"expected {EXPECTED_SCHEMA}, found {version}"
            )
        except Exception as exc:
            checks["database"] = type(exc).__name__
        try:
            kms = crypto.provider()
            if isinstance(kms, crypto.VaultTransit):
                await kms.latest_version()
            checks["kms"] = "ok"
        except Exception as exc:
            checks["kms"] = type(exc).__name__
        if any(value != "ok" for value in checks.values()):
            raise AppError(503, "NOT_READY", "The service is not ready", [checks])
        return {"status": "ready", "checks": checks}

    return app


app = create_app()
