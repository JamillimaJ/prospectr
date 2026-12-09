# Prospectr admin app: a static Vite build served by unprivileged nginx.
#
# Build context is this directory, plus the shared design tokens as a named context:
#   docker build -t prospectr-admin \
#     --build-context ui=packages/prospectr-ui apps/prospectr-admin
#
# The app imports ../../../packages/prospectr-ui/theme.css, so the build stage
# recreates the monorepo layout under /repo.
# This image serves files only. /api is answered by the front door, never here.

# ---- build ----
FROM node:26-bookworm-slim@sha256:c54438ba7af5c051f986abcbd084d07111a0c442343f3c27941806a4dddcb57c AS build

ENV CI=true \
    NPM_CONFIG_UPDATE_NOTIFIER=false \
    NPM_CONFIG_FUND=false

WORKDIR /repo/apps/prospectr-admin

COPY package.json package-lock.json ./
RUN npm ci --no-audit

COPY --from=ui . /repo/packages/prospectr-ui
COPY . .

# Source maps are built (vite.config.ts) but not shipped: keep them as a build
# artefact for error triage instead of publishing the source to every visitor.
RUN npm run build \
    && find dist -name '*.map' -delete

# ---- runtime: nginx 1.30 (stable), runs as uid 101, listens on 8080 ----
FROM nginxinc/nginx-unprivileged:stable-alpine@sha256:f5116ed4606f3eb015dd4a8e28cb9b351476dc0ad4bc6e9f93b19cec130cdf03 AS runtime

# The whole server configuration, inline so the image needs no file outside this Dockerfile.
# nginx drops inherited add_header lines in any block that sets its own, so each
# location carries the full set it needs.
COPY <<'NGINX' /etc/nginx/conf.d/default.conf
server {
    listen 8080;
    listen [::]:8080;
    server_name _;

    root /usr/share/nginx/html;
    index index.html;

    server_tokens off;
    absolute_redirect off;

    gzip on;
    gzip_types text/css application/javascript application/json image/svg+xml;
    gzip_min_length 1024;

    # Liveness for the container health check and the deploy script.
    location = /healthz {
        access_log off;
        default_type text/plain;
        return 200 "ok\n";
    }

    # The API is never served from this container. The front door routes /api to
    # the backend; a request that reaches here is a routing mistake, so say so.
    location /api {
        return 404;
    }

    # Fingerprinted build output: safe to cache for a year. A missing asset is a
    # real 404, never the index.html fallback.
    location /assets/ {
        try_files $uri =404;
        add_header Cache-Control "public, max-age=31536000, immutable" always;
        add_header X-Content-Type-Options "nosniff" always;
        add_header Cross-Origin-Resource-Policy "same-origin" always;
    }

    # Everything else falls back to index.html so client-side routes survive a reload.
    # The document itself is revalidated on every load, so a deploy shows at once.
    location / {
        try_files $uri $uri/ /index.html;
        add_header Cache-Control "no-cache" always;
        add_header X-Content-Type-Options "nosniff" always;
        add_header X-Frame-Options "DENY" always;
        add_header Referrer-Policy "strict-origin-when-cross-origin" always;
        add_header Cross-Origin-Opener-Policy "same-origin" always;
        add_header Cross-Origin-Resource-Policy "same-origin" always;
        add_header Permissions-Policy "camera=(), microphone=(), geolocation=(), publickey-credentials-get=(self), publickey-credentials-create=(self)" always;
        add_header X-Robots-Tag "noindex, nofollow" always;
        add_header Content-Security-Policy "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'" always;
    }
}
NGINX
COPY --from=build /repo/apps/prospectr-admin/dist /usr/share/nginx/html

USER 101:101
EXPOSE 8080

HEALTHCHECK --interval=10s --timeout=3s --start-period=5s --retries=3 \
    CMD ["wget", "-q", "-O", "/dev/null", "http://127.0.0.1:8080/healthz"]
