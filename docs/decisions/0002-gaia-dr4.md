# 0002. Use Gaia DR4 for parallaxes

Date: 2026-11-29 · Status: Accepted

## Context
Our distances come from parallaxes. HYG's come from Hipparcos (1990s). Gaia measures far more stars,
far more precisely, except the very brightest (G ≲ 3), which saturate its detectors. ESA releases
Gaia DR4, based on 5.5 years of observations, on 2 December 2026. DR3 is based on 34 months. The demo
deadline is 15 December 2026.

## Decision
Use **Gaia DR4** in the data pipeline from the start. The Gaia release is one setting
(`GAIA_RELEASE`), so the archive tables are named in one place only.

## Alternatives considered
- **Gaia DR3 first, DR4 after the demo.** DR3 is stable, well-documented and supported by every tool
  today, so it's the safer path before a deadline. Rejected: DR4 is the newest and most precise data,
  and building on it from day one avoids migrating the pipeline later.
- **Hipparcos/HYG only.** Simplest, but far less precise for most stars, and it misses the point of
  using modern data.

## Consequences
- The Gaia step can't run until DR4 is public (2 Dec). The rest of the pipeline is built and tested
  first.
- On release day the archive may be slow, and the tables, `astroquery` support and the known issues
  are brand new. Every table and column name is checked against the live DR4 archive, and the
  pipeline still builds (and says so) if Gaia is unreachable.
- Bright stars still need Hipparcos: the quality rule (`parallax_over_error > 5` and `ruwe < 1.4`)
  applies whatever the release.
- Credits use the DR4 acknowledgement text.
