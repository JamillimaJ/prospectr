# Prospectr public site: SolidStart server build (Nitro) on Node 22.
#
# Build context is this directory, plus the shared design tokens as a named context:
#   docker build -t prospectr-site \
#     --build-context ui=packages/prospectr-ui apps/prospectr-site
#
# Two values are fixed at build time, because Vite and Nitro compile them in:
#   VITE_SITE_URL         the canonical public origin (canonical links, sitemap, Open Graph)
#   PROSPECTR_API_ORIGIN  where the built-in /api proxy forwards. Behind the production
#                         front door /api never reaches this container, so this is a fallback.

# ---- build ----
FROM node:22-bookworm-slim@sha256:be979e5523c76fa4d5ca4ebd3099078f220aa47ec39c48ad5b5df9314debd6eb AS build

ARG VITE_SITE_URL=https://prospectr.example
ARG PROSPECTR_API_ORIGIN=http://api:8000

ENV CI=true \
    NPM_CONFIG_UPDATE_NOTIFIER=false \
    NPM_CONFIG_FUND=false \
    VITE_SITE_URL=$VITE_SITE_URL \
    PROSPECTR_API_ORIGIN=$PROSPECTR_API_ORIGIN

WORKDIR /repo/apps/prospectr-site

COPY package.json package-lock.json ./
RUN npm ci --no-audit

COPY --from=ui . /repo/packages/prospectr-ui
COPY . .

RUN npm run build

# ---- runtime: the self-contained .output directory, nothing else ----
FROM node:22-bookworm-slim@sha256:be979e5523c76fa4d5ca4ebd3099078f220aa47ec39c48ad5b5df9314debd6eb AS runtime

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3000

WORKDIR /app
COPY --from=build --chown=node:node /repo/apps/prospectr-site/.output ./.output

# The official image ships an unprivileged "node" user (uid 1000).
USER node
EXPOSE 3000

HEALTHCHECK --interval=10s --timeout=4s --start-period=10s --retries=3 \
    CMD ["node", "-e", "fetch('http://127.0.0.1:' + (process.env.PORT || 3000) + '/').then(r => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]

CMD ["node", ".output/server/index.mjs"]
