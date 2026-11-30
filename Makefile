# Single entry point for the whole repo. Every target just calls the native tool,
# so you can always run the same command by hand. See docs/decisions/0001.

PYTHON ?= python3.12
VENV := backend/.venv
PIPE_VENV := data-pipeline/.venv
PY_STAMP := $(VENV)/.installed
PIPE_STAMP := $(PIPE_VENV)/.installed
NODE_STAMP := frontend/node_modules/.installed
# The map loads these as static files, served by Vite (dev) or the CDN (production).
MAP_FILES_COPY = mkdir -p frontend/public/data && cp data-pipeline/out/stars.bin data-pipeline/out/stars-ids.json data-pipeline/out/stars-labels.json data-pipeline/out/names-localized.json frontend/public/data/

.DEFAULT_GOAL := help
.PHONY: help setup dev data data-fresh data-offline api-types lint format test e2e clean

help: ## List the available targets
	@grep -E '^[a-z0-9-]+:.*## ' $(MAKEFILE_LIST) | awk 'BEGIN {FS = ":.*## "} {printf "  make %-13s %s\n", $$1, $$2}'

# The stamp files make `setup` re-run only when pyproject.toml / package.json change.
$(PY_STAMP): backend/pyproject.toml
	$(PYTHON) -m venv $(VENV)
	$(VENV)/bin/python -m pip install --upgrade pip
	$(VENV)/bin/python -m pip install -e "./backend[dev]"
	touch $@

# The pipeline imports the coordinate math from the backend package, so both go in its venv.
$(PIPE_STAMP): data-pipeline/pyproject.toml backend/pyproject.toml
	$(PYTHON) -m venv $(PIPE_VENV)
	$(PIPE_VENV)/bin/python -m pip install --upgrade pip
	$(PIPE_VENV)/bin/python -m pip install -e ./backend -e "./data-pipeline[dev]"
	touch $@

$(NODE_STAMP): frontend/package.json
	cd frontend && npm install
	touch $@

setup: $(PY_STAMP) $(PIPE_STAMP) $(NODE_STAMP) ## Install all dependencies

# Both servers run as background jobs of one shell. `trap ... kill 0` stops the whole
# process group (both servers) when you press Ctrl-C or either one exits.
dev: setup ## Run backend (:8000) and frontend (:5173) together; Ctrl-C stops both
	@trap 'kill 0' INT TERM EXIT; \
	(cd backend && .venv/bin/uvicorn app.main:app --reload --port 8000) & \
	(cd frontend && npm run dev) & \
	wait

data: $(PIPE_STAMP) ## Rebuild all data from scratch (downloads; reuses raw/ cache)
	cd data-pipeline && .venv/bin/python -m pipeline build
	$(MAP_FILES_COPY)

data-fresh: $(PIPE_STAMP) ## Rebuild all data, re-downloading every source (ignores raw/)
	cd data-pipeline && .venv/bin/python -m pipeline build --refresh
	$(MAP_FILES_COPY)

data-offline: $(PIPE_STAMP) ## Rebuild data from the raw/ cache only, no network
	cd data-pipeline && .venv/bin/python -m pipeline build --offline
	$(MAP_FILES_COPY)

api-types: $(PY_STAMP) $(NODE_STAMP) ## Regenerate frontend TypeScript types from the API schema
	cd backend && .venv/bin/python scripts/export_openapi.py
	cd frontend && npm run gen:api

lint: setup ## Check style and types (Ruff, Black, ESLint, Prettier, tsc)
	cd backend && .venv/bin/ruff check . && .venv/bin/black --check .
	cd data-pipeline && .venv/bin/ruff check . && .venv/bin/black --check .
	cd frontend && npm run lint && npm run format:check && npm run typecheck

format: setup ## Auto-fix formatting everywhere
	cd backend && .venv/bin/ruff check --fix . && .venv/bin/black .
	cd data-pipeline && .venv/bin/ruff check --fix . && .venv/bin/black .
	cd frontend && npm run format

test: setup ## Run unit tests (pytest x2, vitest)
	cd backend && .venv/bin/pytest --cov=app.astro --cov-fail-under=90 -p no:warnings
	cd data-pipeline && .venv/bin/pytest
	cd frontend && npm test

e2e: setup ## Run the Playwright smoke test against a production build
	cd frontend && npx playwright install chromium && npm run e2e

clean: ## Remove installed dependencies and build output (keeps the raw/ download cache)
	rm -rf $(VENV) $(PIPE_VENV) frontend/node_modules frontend/dist data-pipeline/out
