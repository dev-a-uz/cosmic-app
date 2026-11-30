# 0001. One repository, `make` as the entry point

Date: 2026-11-29 · Status: Accepted

## Context
The project has three parts in two languages: a Python data pipeline, a Python API and a TypeScript
frontend. A reviewer (or a university interviewer) should be able to clone it and run everything
without learning three toolchains. CI should check all parts on every push.

## Decision
- **One repository** with `frontend/`, `backend/`, `data-pipeline/` and `docs/`.
- **A `Makefile` at the root** is the only entry point: `make setup`, `make dev`, `make lint`,
  `make test`, `make e2e`. Each target just calls the native tool (`npm`, `pip`, `pytest`, `ruff`), so
  nothing is hidden.
- **`make dev` runs both servers with plain shell job control** (`&` and `wait`, with a `trap` that
  stops both on Ctrl-C) instead of adding a process-manager package such as `concurrently`.
- **Python environment: the standard library's `venv` + `pip`**, with dependencies in
  `backend/pyproject.toml`. No extra tool to install.
- **The frontend calls `/api/...`** and Vite's dev proxy forwards to the backend, so local development
  needs no CORS setup.

## Alternatives considered
- **Two repositories.** Cleaner separation, but every API change becomes two pull requests, and the
  shared docs have no obvious home.
- **npm/pnpm workspaces as the root runner.** Natural for JavaScript, awkward for driving Python.
- **`uv` or Poetry for Python.** Faster and with lockfiles, but one more tool to install and explain.
  We can switch later without touching the code.
- **Docker Compose.** Reproducible, but heavy for a student laptop and slower to iterate on.

## Consequences
- `make` is standard on macOS and Linux; on Windows it needs WSL or Git Bash.
- Python dependencies aren't locked to exact versions yet (only lower bounds). If a release breaks us,
  we pin it, or move to `uv` with a lockfile.
