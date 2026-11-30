# Cosmic App

An interactive astronomy web app: search stars, planets and exoplanets, compare them, measure the
distance between any two objects, and fly through a 3D map of our stellar neighbourhood. It grew out of
one childhood question: **why is the night sky dark if there are so many stars?** (Olbers' paradox).

> Status: **Stage 5: comparison, "Why is the night sky dark?", deploy configuration.** Ready to
> deploy: see [DEPLOY.md](DEPLOY.md). See [the stages](#roadmap).

Demo: _not deployed yet: follow [DEPLOY.md](DEPLOY.md), then put the link here_

## Features (planned)

- Search with typo tolerance across names, HIP/HD/Gaia IDs and aliases
- Object panel where every number shows its source
- Distance between any two objects, with uncertainty and light-travel time
- 3D map of ~120,000 stars, coloured by temperature
- Comparison of 2–4 objects, drawn to scale
- "Why is the night sky dark?": an interactive Olbers' paradox simulation
- Sky above you (default: Tashkent), sky from another star, scale journey
- UI in English, Uzbek (Latin) and Russian

## Run locally

Requirements: Node 24+, Python 3.12, `make`, `git`.

```bash
make setup   # creates the Python environments and installs frontend packages
make data    # builds the star database and star file (~30 s; downloads ~30 MB the first time)
make dev     # backend on http://localhost:8000, frontend on http://localhost:5173
```

See [data-pipeline/README.md](data-pipeline/README.md) for what `make data` does.

## API

Interactive docs at http://localhost:8000/docs while `make dev` runs.

| Endpoint | What it does |
|---|---|
| `GET /search?q=betelguese` | Typo-tolerant search over names, aliases and catalogue IDs; SIMBAD fallback |
| `GET /objects/{id}` | Everything about one object, with the source of every field |
| `GET /distance?a=star:hip:70890&b=star:hip:71683` | Distance, Monte Carlo uncertainty, auto unit, light-travel time |
| `GET /compare?ids=planet:sol:earth,planet:sol:jupiter,star:sol` | 2–4 objects side by side in common units |
| `GET /solar-system?date=2026-12-01` | Planet, Moon and Pluto positions from JPL Horizons (cached 24 h) |

How distances and their uncertainties are computed: [docs/coordinates.md](docs/coordinates.md).
After changing the API, run `make api-types` to regenerate the frontend's TypeScript types.

Other targets: `make lint`, `make format`, `make test`, `make e2e`.

## Architecture

```mermaid
flowchart LR
  subgraph Offline
    P[data-pipeline] -->|HYG, Gaia DR3, Exoplanet Archive| DB[(SQLite + FTS5)]
    P --> BIN[stars.bin]
  end
  subgraph Server
    API[FastAPI] --> DB
    API -->|cached| EXT[SIMBAD / JPL Horizons]
  end
  subgraph Browser
    UI[React + three.js] -->|/api| API
    UI -->|static| BIN
  end
```

More detail: [docs/architecture.md](docs/architecture.md), [docs/coordinates.md](docs/coordinates.md),
[decision records](docs/decisions/).

## Roadmap

1. Skeleton ✓
2. Data pipeline ✓
3. Distance math + API ✓
4. 3D map + search + object panel ✓
5. Comparison + Olbers' paradox page + deploy ← _current_ (deploy steps are yours: DEPLOY.md)
6. Sky above you + sky from another star
7. Scale journey + polish

## Data credits

- **HYG Database v4.4** by David Nash / astronexus, licensed
  [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Because of its share-alike term,
  the star data this project derives from it (`astro.sqlite`, `stars.bin`) is also CC BY-SA 4.0.
- **Hipparcos, the New Reduction**: van Leeuwen, F. 2007, A&A 474, 653, accessed through NASA's
  HEASARC.
- **Gaia**: This work has made use of data from the European Space Agency (ESA) mission
  [Gaia](https://www.cosmos.esa.int/gaia), processed by the Gaia Data Processing and Analysis
  Consortium ([DPAC](https://www.cosmos.esa.int/web/gaia/dpac/consortium)). Funding for the DPAC has
  been provided by national institutions, in particular the institutions participating in the Gaia
  Multilateral Agreement. _(Credit: ESA/Gaia/DPAC. Used from Gaia DR4 once it is released.)_
- **NASA Exoplanet Archive**: This research has made use of the NASA Exoplanet Archive, which is
  operated by the California Institute of Technology, under contract with the National Aeronautics
  and Space Administration under the Exoplanet Exploration Program.
- **SIMBAD** _(name resolution, from Stage 3)_: This research has made use of the SIMBAD database,
  operated at CDS, Strasbourg, France (Wenger et al. 2000, A&AS 143, 9).
- **JPL Horizons** _(planet positions, from Stage 3)_: NASA/JPL-Caltech Solar System Dynamics.
- **Planetary data**: NASA NSSDCA Planetary Fact Sheet (D. R. Williams).
- **Solar values**: IAU 2015 Resolution B3.

The same credits will appear on the app's "About / Data" page.

## License

Code: [MIT](LICENSE). Data stays under its own licences: the derived star data is CC BY-SA 4.0 (because HYG is); see [docs/spec-review.md](docs/spec-review.md#g-data-licences-checked-online-29-nov-2026).
Original 2025 prototype team: see [CONTRIBUTORS.md](CONTRIBUTORS.md).
