# Spec review (before Stage 1)

This lists the parts of the build prompt I think are wrong, risky or unclear. I wrote it before any code.
Each item gives my recommendation. Items marked **[decide]** need your answer before the stage named in
brackets. Items marked **[note]** need no change to the spec, only care when we build it.

---

## A. Data gaps (the biggest risk)

### A1. Star radius, mass and temperature have no source. **Decided 2026-11-29: Gaia astrophysical parameters + curated tables**
HYG has no radius, mass or effective temperature. Gaia DR3 (`astrophysical_parameters`: GSP-Phot,
FLAME) has them for many stars, but **not for the brightest ones**, because Gaia saturates on them.
Betelgeuse, Rigel and Sirius are the examples the comparison view is built around, and they would show
"unknown".

Options:
- (a) Gaia DR3 astrophysical parameters where they exist.
- (b) Radius derived from a measured angular diameter (SIMBAD `mesDiameter`) times distance, labelled
  "derived".
- (c) A small hand-curated table (~30–50 famous stars) with a literature citation on every row.

**Recommendation:** (a) + (c), and every value shows its source. A temperature computed from B–V with
Ballesteros' formula is an estimate, so it must be labelled "estimated from colour", not stored as a
measurement.

### A2. Solar System physical data has no structured source. **Decided: NASA Planetary Fact Sheet table (done) + IAU 2015 solar values**
None of the five sources gives planet or moon masses and radii as clean data. Horizons only has them in
a free-text header that changes format between bodies.
**Recommendation:** a hand-written YAML file in `/data-pipeline` with values from the NASA NSSDCA
Planetary Fact Sheet, plus IAU 2015 nominal solar values (available in `astropy.constants`), with a
citation on each row. That adds a sixth source.

### A3. HYG has no parallax errors. **Decided: add Hipparcos 2007 (done, via NASA HEASARC; see H)**
HYG stores distances but no parallax or distance errors. So for every star without a good Gaia match,
the "`parallax_over_error > 5`" rule and the Monte Carlo uncertainty can't run. That includes the
brightest stars (see A4).
**Recommendation:** add the Hipparcos new reduction (van Leeuwen 2007, VizieR `I/311`, through
`astroquery.vizier`). It's a single table that joins exactly on HIP number and gives parallax and
parallax error. Without it, those stars show "uncertainty unknown".

### A4. Gaia is unreliable for very bright stars. **Decided: add RUWE < 1.4 (ADR 0003)**
For stars brighter than about G ≈ 3–4, Gaia DR3 parallaxes are missing or have underestimated errors.
`parallax_over_error > 5` alone can then wrongly prefer a bad Gaia value.
**Recommendation:** prefer Gaia only when `parallax_over_error > 5` **and** `ruwe < 1.4` (Gaia's own
astrometric-quality flag). Otherwise fall back to Hipparcos. The pipeline log will list every star
where this rule changed the choice.

### A4b. Gaia DR4 comes out on 2 December 2026. **Decided: use DR4** (see ADR 0002)
ESA announced Gaia DR4 (the first 5.5 years of observations) for **2 December 2026**, the week we
build the pipeline. DR4 parallaxes will be better, but on release day the archive tables, `astroquery`
support and the known issues will all be brand new, with 13 days to the deadline.
I recommended DR3 first; **you chose DR4.** Consequences for Stage 2:
- The Gaia step can't run before DR4 is public. Until then I build and test the rest of the pipeline
  (HYG, Hipparcos, exoplanets, SQLite, `stars.bin`) and write the Gaia step against ESA's published
  DR4 data model, then run it once the archive is live.
- Table and column names (`gaiadr4.*`, the Hipparcos best-neighbour table, RUWE) are checked against
  the real DR4 archive before use, not assumed from DR3.
- The release name stays in one setting (`GAIA_RELEASE`). If the archive is overloaded on release day,
  the pipeline still builds without Gaia, and the summary says so.
- Data model: `distance_source` gets the value `"gaia_dr4"` instead of `"gaia_dr3"` (spec section 4).

Cross-match note [note]: HYG has no Gaia IDs. The clean route is Gaia's own
`gaiadr3.hipparcos2_best_neighbour` table (HIP → Gaia source_id). Cone search should be a last resort,
because in binaries it can pick the wrong component.

### A5. Most exoplanet host stars are not in HYG. **Decided: create missing hosts from the archive**
HYG goes down to roughly V ≈ 9 (Hipparcos plus Gliese). Most of the ~6,000 known planets orbit fainter
stars found by Kepler and TESS. "Link to host when possible" would leave most planets unlinked, and the
map would highlight only a few hundred hosts.
**Recommendation:** for unmatched hosts, create star objects from `pscomppars` itself (`ra`, `dec`,
`sy_dist` with its errors, `distance_source = "exoplanet_archive"`) and put them in the star file as a
separate layer. The data model already allows this, but it changes what the star file contains, so I'm
asking.

Archive details to keep [note]:
- `pl_bmasse` / `pl_bmassj` is often a **minimum mass** (M·sin i); `pl_bmassprov` says which
  ("Mass", "Msini" or "sin(i)"). The UI must show "minimum mass" when that's the case.
- When no mass or radius is published, PSCompPars **fills it in from a mass–radius relation**. Those
  values are model estimates, not measurements, and must be labelled "calculated" (their `_reflink`
  column marks them), or stored as `null` if you prefer. **Decided: keep, labelled "calculated (model)"** (3,035 of 6,473 masses)
- `pscomppars` mixes references column by column (the archive warns that a row may not be internally
  consistent), so sources must be stored per field, not per row.
- I'll confirm the exact column names (e.g. `sy_dist`) against the archive's column list before
  writing the query.

### A6. Constellation lines and city search have no data source. [decide, Stage 4 / 6]
- Constellation lines: `d3-celestial` line data (BSD-3) or Stellarium's "modern" sky culture (I'll
  check its licence first). Either one is keyed by HIP number, so it joins with our catalog.
- City search: Nominatim (OpenStreetMap)'s usage policy forbids autocomplete. **Recommendation:** an
  offline GeoNames `cities15000` list (CC BY 4.0), trimmed and shipped as a static file.

---

## B. Math and physics

### B1. Monte Carlo should sample parallax, not distance. **Done (Stage 3): parallax-space Monte Carlo, 16th–84th percentiles**
The measured error is Gaussian in **parallax**. Distance = 1/parallax has a skewed distribution.
**Recommendation:** draw parallaxes from N(ϖ, σϖ), invert each one, and report the median with 16th and
84th percentiles. When the error is asymmetric, show it as `+a / −b` instead of `±`. Use a fixed random
seed so tests and screenshots are reproducible. With `parallax_over_error > 5` the difference from your
version is small, but it's the version you can defend.

### B2. The Proxima → Alpha Centauri A test needs a realistic tolerance. **Result: 11,904 −720/+~800 AU; literature value is 1.3σ away**
The literature value is about 12,950–13,000 AU. Proxima is currently near the far point of its orbit
around A+B; the closest approach is about 4,300 AU. Alpha Cen A and B have **no Gaia DR3 parallax**,
so A's distance comes from Hipparcos. The result is dominated by the difference in line-of-sight
distance, and its uncertainty depends on A's Hipparcos parallax error, which is of order 1–4 mas, so a
few hundred to ~1,500 AU. The exact error bar comes out of the Monte Carlo once the data is loaded. I'd
set the test tolerance to about ±10% and show the honest uncertainty in the UI. It also makes a good
interview point. I'll also check whether HYG's row for Alpha Cen A uses the combined A+B parallax.

### B3. "Earth–Mars matches Horizons within 0.1%" is partly circular. **Done: recorded Horizons fixture, two independent checks, agree to 0.01%**
If both positions come from Horizons, the test only checks subtraction.
**Recommendation:** compute the distance from two heliocentric vectors, then compare it with an
*independent* Horizons query made from Earth as the observer (`delta`). `delta` is light-time
corrected, so it differs by about 0.03% at most, which is inside 0.1%. Save the Horizons response as a
test fixture so CI never needs the network.

### B4. Horizons vectors: request the equatorial plane explicitly. [note, Stage 3]
HYG x/y/z use equatorial axes. `astroquery`'s `refplane` accepts `'ecliptic'` or `'earth'`
(equatorial), and the usual default is the ecliptic. I'll confirm the default against the installed
version in Stage 3; either way the code will always pass `refplane='earth'` explicitly. Getting this
wrong gives a 23.4° tilt that is easy to miss.

### B5. Epochs, and where Solar System positions belong. **Done: separate `Position` with epoch, for Solar System bodies**
Star positions are at epoch J2000 (HYG) or J2016 (Gaia); planet positions are for a chosen date. We
apply no proper motion. That's fine for distances (the fastest nearby star moves about 10″ a year), and
`docs/coordinates.md` will say so.
But a planet's `xyz_pc` depends on the date, so it doesn't fit as a fixed field on `CelestialObject`.
**Recommendation:** add a separate `Position { xyz_pc, epoch, frame }` in API responses, and leave
`xyz_pc` on the object only for stars. This changes the data model.

### B6. Point size from *apparent* magnitude is only right near the Sun. [decide, Stage 4]
When the camera flies to Betelgeuse, stars near it should get brighter and the Sun should fade.
**Recommendation:** the shader computes magnitude from **absolute** magnitude and the distance to the
camera, `m = M + 5·log10(d / 10 pc)`. The same shader then gives "Sky from another star" almost for
free. The star file stores `absolute_mag`. Stars with unknown distance can't be placed in 3D. They stay
searchable, and the pipeline logs how many there are.

### B7. Colour conversion details. [note, Stage 4]
Ballesteros (2012, EPL 97, 34008) derives the formula from a blackbody spectrum and the B and V filter
curves. I couldn't confirm its exact validity range online. I'll read it from the original paper before
choosing a clamp. (My earlier "−0.4 < B–V < 2.0" was from memory.)
For temperature → RGB, I'll precompute a blackbody → sRGB lookup table (CIE 1931 colour matching) in
the pipeline instead of using a curve fit in the shader. That's easier to explain.

---

## C. Search

### C1. SQLite FTS5 is not typo-tolerant. **Done: FTS5 prefix + trigram index, ranked with rapidfuzz**
With the default tokenizer, "Betelguese" finds nothing.
**Recommendation:** FTS5's built-in `trigram` tokenizer (SQLite ≥ 3.34) to find candidates, plus
`rapidfuzz` (a new Python dependency) to rank them. Without the new dependency, Python's `difflib` can
do the ranking. It's slower but acceptable on a few hundred candidates.

---

## D. Product and deploy

### D1. Free-tier backend cold starts. [decide, Stage 5]
Render's free web services go to sleep after about 15 minutes idle and take 30–60 s to wake up. An
admissions officer with two minutes may land on a frozen app. As far as I know, Fly.io no longer has a
free tier for new accounts.
**Recommendation:** the first screen doesn't depend on the backend. The star file and a small static
JSON of famous stars are served from Vercel's CDN. The page wakes the backend in the background on
first load. The SQLite file is read-only and built in CI, so Render's temporary disk is fine. The API
cache table resets when the server restarts, which is acceptable.

### D2. Timeline. [note]
Today is 29 November and the deadline is 15 December: 16 days for 12 planned days of work. The
riskiest parts are Gaia TAP jobs (asynchronous, sometimes slow or down) and the 3D precision work.
Mitigation: the pipeline caches raw downloads on disk, and if Gaia is unreachable it still builds with
HYG/Hipparcos distances.

### D3. Bundle and Lighthouse targets. [note]
three.js + r3f + drei + astronomy-engine + i18n fit in 500 KB gzipped only with route-level code
splitting (the Olbers page and "Sky above you" load lazily). Lighthouse ≥ 80 on a WebGL home page:
load the star file after first paint, show the ~5,000 brightest stars first and stream the rest.

---

## E. Tooling (affects Stage 1)

### E1. Ruff + Black overlap. [decide, any time]
`ruff format` does the same job as Black. Running both is redundant, though harmless once configured to
agree. **Stage 1 follows the spec** (Ruff for lint, Black for formatting, same line length).
Recommendation: drop Black later and use Ruff for both.

### E2. Generated TypeScript types. **Done: `openapi-typescript`, `make api-types`**
To generate frontend types from the OpenAPI schema I'd add `openapi-typescript` as a dev dependency.

### E3. This machine has no developer tools. [blocker for Stage 1 "done"]
No Xcode Command Line Tools (so no working `git`/`make`), no Node, no Python 3.12. Stage 1 files are
written but can't be run or committed until these are installed.

---

## F. Unclear

1. **App name.** Decided: **Cosmic App** (display) / `cosmic-app` (repository and package names).
2. **Copyright holder** in `LICENSE`: currently a placeholder.
3. **Uzbek apostrophe.** I used the official ʻ (U+02BB) in oʻ and gʻ. Many sites use a plain `'`.
   Search must accept both, and I'll normalise them in Stage 3.
4. **"Distance from Earth" for stars.** It's the same as "from the Sun" well within the error. I plan
   to label it "from the Sun (≈ Earth)" for stars and use true geocentric distance for Solar System
   bodies.
5. **IDs for stars without a HIP number.** HYG's own `id` isn't stable between versions. Proposed
   fallback order: HIP → HD → Gliese → Gaia DR3 source_id → `hyg:<id>` as a last resort, with the
   last case logged.

---

## G. Data licences (checked online, 29 Nov 2026)

| Source | Licence / terms | What we must do |
|---|---|---|
| HYG v4.2 | CC BY-SA 4.0 | Credit HYG. **Share-alike:** our derived database and `stars.bin` must also be published under CC BY-SA 4.0. The code stays MIT; only the data files carry CC BY-SA. |
| Gaia DR4 | Open and free to use, with credit to "ESA/Gaia/DPAC" | Use the standard Gaia acknowledgement text (from the DR4 credit page once it is published). |
| SIMBAD | Free, acknowledgement requested | "This research has made use of the SIMBAD database, operated at CDS, Strasbourg, France", citing Wenger et al. 2000, A&AS 143, 9. |
| NASA Exoplanet Archive | Free, acknowledgement requested | Standard statement (archive operated by Caltech under contract with NASA, Exoplanet Exploration Program). The current citation is Christiansen et al. 2025, which replaces Akeson et al. 2013. |
| JPL Horizons | Free public service | Credit "JPL Horizons, NASA/JPL-Caltech". I found no formal required wording. |
| Hipparcos 2007 (if A3 is approved) | Via CDS/VizieR | Cite van Leeuwen 2007, A&A 474, 653. |
| d3-celestial lines (if A6 is approved) | BSD-3-Clause (© Olaf Frohn); the lines are based on IAU data | Keep the copyright notice. |
| GeoNames cities15000 (if A6 is approved) | CC BY 4.0 | Credit GeoNames. |

The exact acknowledgement paragraphs go into `README.md` and the in-app "About / Data" page in Stage 2,
copied from each source's credit page for the release we actually use.

## H. Fact-check log (29 Nov 2026)

What I re-checked online after writing this review, and what changed.

| Claim | Result |
|---|---|
| HYG `dist ≥ 100000` means missing/dubious parallax; current version is v4.2 (~120k stars) | Confirmed (field notes from the v3 era; I'll re-check against the v4.2 file itself in Stage 2) |
| HYG has no parallax-error column | Not contradicted; confirmed in Stage 2 by reading the CSV header |
| Gaia DR3 is incomplete or poor for the brightest stars (G ≲ 3) | Confirmed; e.g. Spica and Saiph lack DR3 astrometry, and Alpha Cen A and B have **no DR3 parallax** |
| RUWE < 1.4 as a quality cut | Confirmed as the standard threshold (Lindegren 2018) |
| `gaiadr3.hipparcos2_best_neighbour` exists | Confirmed (Gaia DR3 docs, §20.4.10) |
| Hipparcos 2007 (VizieR I/311) has parallax errors (`e_Plx`) | Confirmed |
| PSCompPars: `pl_bmassprov` = Mass / Msini / sin(i); some values come from a mass–radius relation | Confirmed. **New:** the calculated values need labelling (A5) |
| Proxima–Alpha Cen AB ≈ 13,000 AU | Confirmed (≈12,950 AU, near the far point of the orbit). **Corrected:** my error estimate in B2 |
| Horizons `refplane` options are `ecliptic`/`earth`; usual default is ecliptic | Options confirmed; default to be confirmed against the installed `astroquery` |
| FTS5 `trigram` tokenizer needs SQLite ≥ 3.34.0 | Confirmed (December 2020) |
| Ballesteros formula range | **Not confirmed.** Removed my number from B7 |
| Nominatim's public server forbids autocomplete | Confirmed (OSMF usage policy) |
| d3-celestial is BSD-3; GeoNames is CC BY 4.0 | Confirmed |
| Render free tier sleeps after 15 min idle; wake-up up to ~1 min | Confirmed (Render docs) |
| Fly.io has no free plan for new customers | Confirmed (plans discontinued for new customers since 7 Oct 2024; only a short trial) |
| Gaia DR4 release | **New:** 2 Dec 2026 (A4b). Decided: use DR4 |
| Uzbek "yorugʻlik yili", "parsek" | Used in Uzbek educational texts; still to be confirmed by you |

Sources: astronexus.com/hyg · gea.esac.esa.int (Gaia DR3 docs: cross-matches, credit page) ·
cosmos.esa.int/web/gaia (licence, DR4 news) · arXiv 2412.04921 (Alpha Cen without DR3 parallax) ·
arXiv 2508.14875 (bright OB stars missing in DR3) · cdsarc.cds.unistra.fr/viz-bin/ReadMe/I/311 ·
exoplanetarchive.ipac.caltech.edu/docs/pscp_about.html and /docs/acknowledge.html ·
simbad.cds.unistra.fr/guide · astroquery.readthedocs.io (jplhorizons) · sqlite.org/fts5.html ·
operations.osmfoundation.org/policies/nominatim · github.com/ofrohn/d3-celestial ·
geonames.org/export · render.com/docs/free · fly.io/docs/about/discontinued-plans ·
en.wikipedia.org/wiki/Proxima_Centauri

### Stage 2 findings (29 Nov 2026, from the live build)

| Finding | Effect |
|---|---|
| HYG's current release is **v4.4** (July 2026), not v4.2 | Pipeline uses v4.4. Confirmed from the file itself: 119,614 stars, no parallax-error column, `ra` in **hours**, 10,224 rows with the `dist ≥ 100000` placeholder |
| CDS VizieR was failing (404s, DNS errors for `cdsarc.cds.unistra.fr`, TAP timeouts) | Hipparcos 2007 is taken from **NASA HEASARC** (`hipnewcat`), the same catalogue (117,955 rows, matching I/311). HEASARC caps replies at 100,000 rows, so it's fetched in two halves with a row-count check |
| ESA Gaia archive: "down for maintenance" (before DR4) | Build ran without Gaia, as designed; rerun `make data` once DR4 is live |
| Exoplanet Archive: 47% of masses come from a mass–radius model (`pl_bmassprov = "M-R relationship"`) | Labelled `calculated_mass` |
| Proxima → Alpha Cen A from Hipparcos distances: **11,904 AU** vs ~12,950 AU in the literature | Monte Carlo: 11,904 −720/+~800 AU, so the literature value is 1.3σ away (my earlier ±1,700 AU guess was too pessimistic); see B2 |
| 46% of stars have low-confidence distances without Gaia | Expected from Hipparcos' limits; DR4 should fix most |

### Stage 3 findings (29 Nov 2026)

| Finding | Effect |
|---|---|
| astroquery's `Horizons.vectors()` really does default to `refplane='ecliptic'` (checked in astroquery 0.4.11) | We always pass `refplane='earth'`. The fixture shows Earth at z = 0.365 AU, i.e. equatorial axes |
| Earth–Mars on 2026-12-01: our subtraction 1.17758 AU vs Horizons geometric 1.17756 AU and observer 1.17749 AU | Agreement 0.002–0.008%, inside the spec's 0.1% |
| SIMBAD (also at CDS) returned 404s, like VizieR | The search fallback degrades gracefully (no SIMBAD results, everything else works); tested with an offline fake |
| HYG-only and "unknown distance" objects | The distance API returns "uncertainty unknown" with the reason, or HTTP 422 "distance unknown", never 0 |

### Stage 4 findings (29 Nov 2026)

| Finding | Effect |
|---|---|
| B6 done: brightness is computed from absolute magnitude and the distance to the camera | Flying to Betelgeuse makes it bright and the Sun faint ([ADR 0005](decisions/0005-star-rendering.md)) |
| React 18 constrains the 3D libraries: `@react-three/fiber` 8, `drei` 9, three.js pinned to 0.171 | Newer three.js removed APIs that drei 9 uses; moving to React 19 + fiber 9 is possible later |
| Bug found while testing: SQLite connections opened in one worker thread and used in another (HTTP 500 under concurrent requests) | Fixed in `repository.py`, regression test added (fails without the fix) |
| Bug found by the e2e test: tapping out of search and straight back in could close the results list | Fixed in `SearchBar.tsx` (pending close cancelled on refocus) |
| Phones: the bottom sheet hid the selected star | The view is shifted up while the sheet is open; framing two stars steps back further |
| Initial JavaScript is 93 KB gzipped (budget 500 KB); the map code (238 KB) and star file (2.9 MB) load after first paint | Spec section 11 bundle target met |
| Frame rate can't be measured in the development browser pane: even an empty WebGL canvas runs at 24 fps there | 60 fps / 30 fps targets still **unverified**; check on real devices in Stage 7 |
| Not in Stage 4: constellation lines (A6) and the Solar System layer | Planned with "Sky above you" / "Sky from a star" (Stage 6), which need them most |

### Stage 5 findings (30 Nov 2026)

| Finding | Effect |
|---|---|
| A1 done: literature values for 7 famous stars, one row per value with its paper and errors (`data-pipeline/curated/famous_stars.csv`) | Comparison shows Betelgeuse 764 +116/−62 R☉ (Joyce et al. 2020) etc. Every value was checked online; volume/page numbers I couldn't confirm were removed from citations |
| Checking against papers caught 3 values from memory: α Cen A mass (1.0788 → the paper says **1.1055**), Proxima 3042 K (no source → 2980 ± 80 K, Ribas et al. 2017), Rigel 21 M☉ (no single primary source) | Corrected / left as "unknown" (Rigel's mass, Proxima's radius) |
| Size picture: a true-scale picture can't show Earth and Betelgeuse together legibly | Always exactly to scale, user picks which object fills the frame; giants appear as a labelled "wall", too-small ones as dots listed below |
| Olbers simulation: each pixel's first-star distance is exponential; static surface brightness is distance-independent; expansion → T/(1+z) and (1+z)⁻⁴ | Unit tests check the simulation against the exact formulas 1 − e^(−ct/λ) and 1/(1 + 4λ/D_H). Toy parameters stated on the page |
| Deployment (D1, your choice): data built in GitHub Actions → release `data-latest`; Render and Vercel download it with checksums ([ADR 0006](decisions/0006-deployment.md)) | Dry-run tested locally, including a tampered file being rejected. Actual deploy needs your accounts ([DEPLOY.md](../DEPLOY.md)) |
| Pages linked by URL hash (`#/compare?ids=…`, `#/why-dark`) | Shareable links without a router library or server configuration |

### Stage 6 findings: the three new modes (30 Nov 2026)

| Finding | Effect |
|---|---|
| "Sky from a star" reuses the map: the camera flies *into* the star (radius 10⁻⁵ pc ≈ 2 AU) and can only turn, not move | On arrival the camera turns to face the Sun (it lies at −position from the star), so home is the first thing you see |
| From far stars the Sun is too faint to draw (from Betelgeuse: apparent magnitude ≈ 10.8, invisible to the eye) | Not hidden and not faked as visible: its label stays and says "too faint to see (mag 10.8)", the magnitude computed with the same m = M + 5 log₁₀(d/10 pc) as every star |
| "Sky above you" from Earth: positions from astronomy-engine (VSOP87, ~1′), checked in tests against Polaris' altitude ≈ latitude, the equinox noon Sun, and the Earth–Mars range from our Horizons fixture (1.17756 AU) | Planet brightness as seen from *other* planets isn't computed (it needs phase functions per planet), so they're drawn the same size there; the page says so |
| From Mercury and Venus the Sun is *bigger*, so the wording "N× smaller" was wrong for them | Separate sentence for planets inside Earth's orbit |
| Scale journey stops placed by geometry: at "Earth and the Moon" the view must be wider than 2 × 384 400 km; at "nearest stars" wider than 2 × 4.2 ly | Both stops moved (10^8.7 m and 10^16.9 m); unit test still pins the captions |
| The Milky Way at the end of the scale journey is an illustration, not data (we have no 3D map of the whole galaxy) | Labelled "illustration" on the canvas |
| Overlapping labels on the 2D canvases (Saturn/Neptune from Mars, the α Centauri triple) | One shared placement helper tries spots around each dot in priority order and stays inside the canvas (unit-tested) |
| The development browser pane stops calling `requestAnimationFrame`, so its screenshots of the 3D map were stale | Verified with headless Chromium (Playwright) instead; 3 new e2e tests (desktop + phone) cover the three modes |
| Still not done: constellation lines (needs a data source you approve), city search for "Sky above you" (GeoNames needs approval; lat/lon fields and "My location" work meanwhile) | Listed as open items |
