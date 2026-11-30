# Cosmic App

An interactive astronomy web app: search stars, planets and exoplanets, compare them, measure the
distance between any two objects, and fly through a 3D map of our stellar neighbourhood. It grew out of
one childhood question: **why is the night sky dark if there are so many stars?** (Olbers' paradox).

> Status: **all 7 stages built and tested.** Next: deploy (see [DEPLOY.md](DEPLOY.md)) and checks on
> real devices. See [the stages](#roadmap).

Demo: _not deployed yet: follow [DEPLOY.md](DEPLOY.md), then put the link here_

## Features

- Search with typo tolerance across names, HIP/HD/Gaia IDs and aliases
- Object panel where every number shows its source
- Distance between any two objects, with uncertainty and light-travel time
- 3D map of ~120,000 stars, coloured by temperature, with a Milky Way band, a sky grid, a
  "show fainter stars" slider and a guided tour
- Comparison of 2–4 objects, drawn to scale
- "Why is the night sky dark?": an interactive Olbers' paradox simulation
- **Sky above you**: the sky dome for any place and time on Earth (default: Tashkent), and the sky
  as seen from Mercury, Venus, Mars and the other planets
- **Sky from a star**: stand on Proxima Centauri, Betelgeuse or any other star and look back for
  the Sun
- **Scale journey**: one zoom from Earth to the Milky Way, everything to true scale
- UI in English, Uzbek (Latin) and Russian; search also understands Russian and Uzbek names
  ("Бетельгейзе", "Qutb yulduzi")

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
    P[data-pipeline] -->|HYG, Hipparcos, Gaia DR4, Exoplanet Archive| DB[(SQLite + FTS5)]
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
5. Comparison + Olbers' paradox page + deploy configuration ✓
6. Sky above you + sky from another star ✓
7. Scale journey + polish ✓

Next: deploy ([DEPLOY.md](DEPLOY.md)), frame-rate checks on real phones, constellation lines, city
search for "Sky above you".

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
- **SIMBAD** _(name resolution)_: This research has made use of the SIMBAD database,
  operated at CDS, Strasbourg, France (Wenger et al. 2000, A&AS 143, 9).
- **JPL Horizons** _(planet positions for the API)_: NASA/JPL-Caltech Solar System Dynamics.
- **Astronomy Engine** by Don Cross ([MIT licence](https://github.com/cosinekitty/astronomy)):
  Sun, Moon and planet positions in the browser (sky views and the scale journey).
- **Planetary data**: NASA NSSDCA Planetary Fact Sheet (D. R. Williams).
- **Solar values**: IAU 2015 Resolution B3.

The same credits will appear on the app's "About / Data" page.

## License

Code: [MIT](LICENSE). Data stays under its own licences: the derived star data is CC BY-SA 4.0 (because HYG is); see [docs/spec-review.md](docs/spec-review.md#g-data-licences-checked-online-29-nov-2026).
Original 2025 prototype team: see [CONTRIBUTORS.md](CONTRIBUTORS.md).
