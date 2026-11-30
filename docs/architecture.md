# Architecture

_Stage 1 version. This grows with each stage._

## Components

| Folder | What it is | Runs where |
|---|---|---|
| `data-pipeline/` | Offline Python scripts. Download HYG, cross-match Gaia DR3, pull exoplanets, write SQLite and the binary star file. | Your machine or CI, on demand |
| `backend/` | FastAPI app. Reads the SQLite file and calls SIMBAD/Horizons (cached). Pure astronomy math lives in `backend/app/astro/`. | Render (or similar) |
| `frontend/` | React + TypeScript single-page app. 3D map with three.js. | Vercel (static) |
| `docs/` | This documentation and the decision records. | — |

## Data flow

1. **Offline:** `data-pipeline` → `astro.sqlite` (objects, aliases, FTS5 index, API cache table) and
   `stars.bin` (compact Float32 star positions for the map).
2. **Request time:** the browser loads the static app and `stars.bin` straight from the CDN. Search,
   object details, distances and Solar System positions go through `/api/...` to FastAPI.
3. **External APIs** (SIMBAD, Horizons) are only called by the backend, never by the browser, and every
   response is cached in SQLite with a time-to-live.

## Development wiring (Stage 1)

- `make dev` starts Uvicorn on port 8000 and Vite on port 5173.
- The frontend always calls `/api/...`. In development, Vite's proxy strips `/api` and forwards to
  `localhost:8000`, so there's no CORS setup locally. In production, `VITE_API_BASE_URL` points at the
  deployed backend and FastAPI's CORS middleware allows the frontend's origin (`CORS_ORIGINS`).
- UI text lives only in `frontend/src/locales/{en,uz,ru}.json`. A unit test fails if the three files
  don't have exactly the same keys.

## Backend layers (Stage 3)

```
backend/app/
  api/routes.py        HTTP endpoints: parse input, call services and math, shape output
  api/models.py        Pydantic response models = the OpenAPI schema = the frontend's TS types
  api/convert.py       database row → API model, and → Location for the distance math
  services/search.py   exact → prefix (FTS5) → trigram (FTS5) candidates, ranked with rapidfuzz
  services/horizons.py planet positions from JPL Horizons, cached 24 h, stale-on-outage
  services/simbad.py   name fallback via SIMBAD, cached 30 days
  data/repository.py   the ONLY code that touches SQL (ObjectRepository + ResponseCache protocols)
  data/schema.sql      the one schema, also used by the data pipeline
  astro/               pure math, no I/O: coordinates, distance + Monte Carlo, units, physical
```

Dependencies only point downwards: routes → services → repository / astro. `astro/` imports
nothing from the rest of the app, which is why it can be tested exhaustively against astropy and
reused by the pipeline. External services (database, Horizons, SIMBAD, clock) are passed in through
`Services` in `create_app`, so the tests run fully offline with fakes.
