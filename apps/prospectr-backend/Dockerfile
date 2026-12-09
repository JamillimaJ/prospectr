# Prospectr backend: one image, two commands.
#   API     (default)  uvicorn app.main:app --host 0.0.0.0 --port 8000
#   worker             python -m app.worker
#   migrate            alembic upgrade head   (needs MIGRATION_DATABASE_URL and APP_DB_PASSWORD)
#
# Build context is this directory:
#   docker build -t prospectr-backend apps/prospectr-backend
#
# Base images are pinned by digest. Dependabot (docker ecosystem) proposes the bumps.
# No secret is baked in: every setting arrives through the environment at run time.

# ---- uv binary (0.11.26) ----
FROM ghcr.io/astral-sh/uv:0.11.26@sha256:3d868e555f8f1dbc324afa005066cd11e1053fc4743b9808ca8025283e65efa5 AS uv

# ---- builder: resolve the frozen lockfile into /opt/venv ----
FROM python:3.13-slim-bookworm@sha256:f0fa218d5b06f9b9235024fa061cde2cb141f726de52134471053d2d9b5324a3 AS builder

COPY --from=uv /uv /usr/local/bin/uv

ENV UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy \
    UV_PYTHON_DOWNLOADS=never \
    UV_PROJECT_ENVIRONMENT=/opt/venv \
    UV_NO_CACHE=1

WORKDIR /app

# Third-party dependencies first, so a source change does not rebuild this layer.
COPY pyproject.toml uv.lock ./
RUN uv sync --frozen --no-dev --no-install-project

# Then the application itself, installed as a real package (not editable).
COPY src ./src
RUN uv sync --frozen --no-dev --no-editable

# ---- runtime ----
FROM python:3.13-slim-bookworm@sha256:f0fa218d5b06f9b9235024fa061cde2cb141f726de52134471053d2d9b5324a3 AS runtime

ENV PATH=/opt/venv/bin:$PATH \
    PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    PLAYWRIGHT_BROWSERS_PATH=/opt/ms-playwright \
    EVIDENCE_DIR=/data/evidence

COPY --from=builder /opt/venv /opt/venv

# The worker renders pages in headless Chromium. Playwright installs the browser build
# that matches the locked playwright version, plus the system libraries it links against.
# libatomic1 comes first: Playwright's bundled Node driver links it and slim images lack it.
RUN apt-get update \
    && apt-get install -y --no-install-recommends libatomic1 \
    && playwright install --with-deps --only-shell chromium \
    && rm -rf /var/lib/apt/lists/* /var/cache/apt/archives/* /root/.cache

RUN groupadd --gid 10001 prospectr \
    && useradd --uid 10001 --gid 10001 --no-create-home --home-dir /app --shell /usr/sbin/nologin prospectr \
    && mkdir -p /app /data/evidence \
    && chown -R 10001:10001 /data

WORKDIR /app
COPY alembic.ini ./
COPY migrations ./migrations

USER 10001:10001
EXPOSE 8000
VOLUME ["/data/evidence"]

# Liveness of the API process and its database connection. The worker has no port:
# compose overrides this check for the worker service.
HEALTHCHECK --interval=10s --timeout=4s --start-period=20s --retries=3 \
    CMD ["python", "-c", "import sys,urllib.request; sys.exit(0 if urllib.request.urlopen('http://127.0.0.1:8000/api/health', timeout=3).status == 200 else 1)"]

# Exec form, so SIGTERM reaches uvicorn (and the worker) directly and both drain gracefully.
# uvicorn reads FORWARDED_ALLOW_IPS from the environment: set it to the front door's address.
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--proxy-headers", "--timeout-graceful-shutdown", "30"]
