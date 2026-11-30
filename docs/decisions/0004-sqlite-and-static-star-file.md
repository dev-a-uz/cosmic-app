# 0004. SQLite for objects, a static binary file for the map

Date: 2026-11-29 · Status: Accepted

## Context
~130,000 objects (stars, exoplanets, Solar System bodies) need two very different kinds of access:

- **Lookups and search**: "find Betelgeuse", "give me object X with all its fields and sources".
  Small answers, many fields, text search.
- **The 3D map**: every star's position, magnitude and colour, all at once, as fast as possible.

The data changes only when the pipeline is re-run. Nobody writes to it while the app is running.

## Decision
- **SQLite** file (`astro.sqlite`) for objects, aliases, an **FTS5** full-text index over names, and
  the API's response cache. Read-only at runtime. The API reaches it through a repository
  interface (Stage 3), so moving to PostgreSQL later only touches that layer.
- **A static binary file** (`stars.bin`, ~3 MB) for the map, served from the CDN and loaded
  straight into GPU buffers. See `docs/star-file-format.md`.

## Alternatives considered
- **PostgreSQL.** More powerful, but a separate server to run and pay for, for data that never
  changes at runtime. SQLite is one file that ships with the app.
- **Map data through the API as JSON.** 120,000 rows of JSON is ~15 MB, slow to parse, and would make
  the first screen depend on a free-tier backend that may be asleep (spec review D1).
- **Everything in static JSON, no database.** Fine for the map, but text search and per-object
  sources would have to be reinvented in the browser.

## Consequences
- The database is ~106 MB uncompressed (mostly per-field source labels). It's rebuilt by
  `make data`, never committed. It could shrink later by storing repeated source labels once.
- Search is exact-token for now (FTS5 `unicode61`). Typo tolerance is a Stage 3 decision (review
  item C1).
- The map works even when the API is down.
