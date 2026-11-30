# 0006. Deployment: data built in CI, published as a GitHub Release; Vercel + Render

Date: 2026-11-30 · Status: Accepted (your choice, 2026-11-30)

## Context
The live site needs two built artefacts that shouldn't live in git: the 126 MB SQLite database (30 MB
gzipped) for the API, and ~5 MB of map files for the frontend. Both hosts are free tier: Render's
disk is temporary and its service sleeps when idle; Vercel serves static files from a CDN.

## Decision
- A manual GitHub Actions workflow (**Build data**) runs `make data` and uploads the outputs to a
  fixed release, `data-latest`, with a `SHA256SUMS` file.
- **Render** (backend) downloads `astro.sqlite.gz` during its build (`backend/scripts/fetch_data.py`),
  checks the checksum, unpacks it and checks that it opens and has objects.
- **Vercel** (frontend) downloads the map files during its build (`frontend/scripts/fetch-map-data.mjs`),
  also checking checksums, and serves them as static files with the app.
- The frontend talks to the backend through `VITE_API_BASE_URL`; the backend allows the frontend's
  origin through `CORS_ORIGINS`.

## Alternatives considered
- **Rebuild data on each server** (Render runs `make data`): every deploy would query five
  archives, take minutes, and fail whenever one is down (as CDS VizieR was on 2026-11-29).
- **Commit the data** (Git LFS for the database): simplest to deploy, but a heavy repository and
  GitHub's LFS bandwidth limits on the free plan.

## Consequences
- Deploys are fast and don't depend on the archives being up; the data only changes when someone
  runs **Build data**, so what's live is always a known, reproducible build.
- Updating the data is two steps: run the workflow, then redeploy both services.
- Checksums mean a half-uploaded or tampered file fails the build instead of going live (tested on
  2026-11-30 with a deliberately changed file).
- The map, the comparison table's layout and the Olbers page work even while the free Render backend
  is asleep; search and object details wait for it to wake (up to about a minute).
