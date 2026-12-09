# Prospectr developer commands. Run `make help` for the list.
# Everything binds to 127.0.0.1. Nothing here touches git or any remote.

BACKEND := apps/prospectr-backend
ADMIN   := apps/prospectr-admin
SITE    := apps/prospectr-site
COMPOSE := docker compose -f docker-compose.dev.yml

.DEFAULT_GOAL := help
.PHONY: help setup db-up db-down db-reset migrate secret-key bootstrap-admin api worker admin site \
        test test-backend test-e2e lint typecheck check

help: ## Show this list
	@grep -E "^[a-zA-Z0-9_-]+:.*## " $(MAKEFILE_LIST) | awk -F ":.*## " '{printf "  %-18s %s\n", $$1, $$2}'

setup: ## Install every dependency, the audit browser, and create .env files
	cd $(BACKEND) && uv sync && uv run playwright install chromium
	cd $(ADMIN) && npm install
	cd $(SITE) && npm install
	@test -f $(BACKEND)/.env || (cp $(BACKEND)/.env.example $(BACKEND)/.env && echo "Created $(BACKEND)/.env - run: make secret-key")

db-up: ## Start Postgres on 127.0.0.1:5544
	$(COMPOSE) up -d --wait

db-down: ## Stop Postgres, keeping its data
	$(COMPOSE) down

db-reset: ## Destroy the dev database and build it again (asks first)
	@printf "This deletes ALL local Prospectr data. Type yes to continue: " && read answer && [ "$$answer" = "yes" ]
	$(COMPOSE) down -v
	$(MAKE) db-up migrate

migrate: ## Apply database migrations as the owner role
	cd $(BACKEND) && uv run alembic upgrade head

secret-key: ## Print a fresh DATA_ENCRYPTION_KEY for .env
	@cd $(BACKEND) && uv run python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"

bootstrap-admin: ## Create the first Super Admin: make bootstrap-admin EMAIL=you@company.com NAME="Your Name"
	@test -n "$(EMAIL)" || (echo "Usage: make bootstrap-admin EMAIL=you@company.com NAME=\"Your Name\"" && exit 2)
	cd $(BACKEND) && uv run python -m app.cli bootstrap-admin "$(EMAIL)" $(NAME)

api: ## Run the API on 127.0.0.1:8010 with reload
	cd $(BACKEND) && uv run uvicorn app.main:app --port 8010 --reload --reload-dir src

worker: ## Run one background worker (audits)
	cd $(BACKEND) && uv run python -m app.worker

admin: ## Run the admin app on http://localhost:5174
	cd $(ADMIN) && npm run dev

site: ## Run the public site on http://localhost:5175
	cd $(SITE) && npm run dev

test: test-backend test-e2e ## Run every test

test-backend: ## Backend tests, against a throwaway prospectr_test database
	cd $(BACKEND) && uv run pytest -q

test-e2e: ## Browser tests for the admin app (needs db-up, api and worker running)
	cd $(ADMIN) && npx playwright test

lint: ## Ruff lint and format check
	cd $(BACKEND) && uv run ruff check src tests && uv run ruff format --check src tests

typecheck: ## mypy for the backend, tsc for the front ends
	cd $(BACKEND) && uv run mypy
	cd $(ADMIN) && npm run typecheck
	cd $(SITE) && npm run typecheck --if-present

check: lint typecheck test-backend ## Everything that must pass before a change is done

# ---- operations and supply chain (docs/OPERATIONS.md) ----
.PHONY: images sbom deps-scan sign-rehearsal ops-lint deploy-rehearsal backup restore-drill

# Where `make backup` reads from and writes to. The connection defaults are the public
# development values from docker-compose.dev.yml; anywhere else, set PGHOST, PGPORT,
# PGUSER, PGPASSWORD and PGDATABASE in the environment and they win.
BACKUP_DIR   ?= ops/var/backups
EVIDENCE_DIR ?= $(BACKEND)/var/evidence
DEV_PG := PGHOST=$${PGHOST:-127.0.0.1} PGPORT=$${PGPORT:-5544} PGUSER=$${PGUSER:-prospectr_owner} \
          PGPASSWORD=$${PGPASSWORD:-prospectr_owner_dev} PGDATABASE=$${PGDATABASE:-prospectr}

images: ## Build the three production images as prospectr-{backend,admin,site}:local
	docker build -t prospectr-backend:local $(BACKEND)
	docker build -t prospectr-admin:local --build-context ui=packages/prospectr-ui $(ADMIN)
	docker build -t prospectr-site:local --build-context ui=packages/prospectr-ui $(SITE)

sbom: ## Write CycloneDX SBOMs for the backend and both front ends into ops/sbom
	ops/supply-chain/sbom.sh

deps-scan: ## Scan locked dependencies: pip-audit and npm audit, failing on high or critical
	ops/supply-chain/deps-scan.sh

sign-rehearsal: ## Sign and verify an image offline with a throwaway key and local registry (needs images, sbom)
	ops/supply-chain/sign-rehearsal.sh

ops-lint: ## Lint workflows, compose files, the Caddyfile and the ops scripts
	ops/supply-chain/lint.sh

deploy-rehearsal: ## Rehearse blue/green switch and rollback under load on spare ports (needs images)
	ops/deploy/rehearse.sh

backup: ## Back up the database and evidence into BACKUP_DIR (default ops/var/backups)
	$(DEV_PG) BACKUP_DIR="$(BACKUP_DIR)" EVIDENCE_DIR="$(EVIDENCE_DIR)" ops/backup/backup.sh

restore-drill: ## Disaster-recovery drill: back up, restore into a scratch database, verify, time it, drop it
	$(DEV_PG) EVIDENCE_DIR="$(EVIDENCE_DIR)" ops/backup/restore-drill.sh
