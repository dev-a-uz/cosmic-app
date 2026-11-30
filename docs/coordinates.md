# Coordinates, units and the distance method

Code: `backend/app/astro/coordinates.py` (pure functions, shared by the API and the pipeline).
Every function is checked against `astropy` in `backend/tests/astro/test_coordinates.py`.
Sections 5–8 are filled in during Stage 3.

## 1. Frame

Stars use **ICRS** (International Celestial Reference System) axes: the celestial equator and the
direction of RA 0h, fixed relative to distant quasars. Positions are at epoch J2000 (HYG) and J2016
(Gaia). Solar System positions from JPL Horizons are in ICRF, the same axes, and must be requested on
the **equatorial** plane (`refplane='earth'`). Horizons' usual default is the ecliptic, which is
tilted 23.4° from these axes.

## 2. Origin

**The Sun.** Strictly, ICRS is centred on the Solar System *barycentre* (the centre of mass), which
the Sun circles at up to ~0.01 AU (≈ 5 × 10⁻⁸ pc). That's about a million times smaller than the
best stellar distance error in the catalogue (Proxima: ±0.004 pc), so for stars the two origins are
the same. For planets (Stage 3) we use heliocentric vectors explicitly.

## 3. Parallax → distance

As Earth orbits the Sun, a nearby star appears to shift against distant ones. Half that annual
shift is the **parallax** p. A star at 1 parsec has p = 1 arcsecond, by definition of the parsec,
and the angle shrinks in proportion to distance:

    d [pc] = 1 / p [arcsec] = 1000 / p [milliarcseconds]

- `parallax_to_distance_pc`: zero, negative or missing parallax → **NaN** ("unknown"), never 0 or
  ∞. (Negative parallaxes are real measurements of very distant stars, scattered by noise below 0.)
- **Trust rule:** only when p / σ_p > 5 (`is_parallax_trustworthy`). Below that, 1/p is noticeably
  biased, and the distance is marked low-confidence. Which source is used for each star:
  [ADR 0003](decisions/0003-distance-selection-rule.md).
- **Error (first order):** the derivative of 1000/p is −1000/p², so σ_d ≈ 1000·σ_p / p².
  Example: Sirius, p = 379.21 ± 1.58 mas → d = 2.637 ± 0.011 pc.

## 4. Spherical → Cartesian

With RA α and Dec δ converted to radians:

    x = d · cos δ · cos α     (towards RA 0h on the celestial equator)
    y = d · cos δ · sin α     (towards RA 6h on the celestial equator)
    z = d · sin δ             (towards the north celestial pole)

Why: at declination δ, a star lies on a circle of radius d·cos δ, at height d·sin δ above the
equatorial plane. α is the angle around that circle. The tests check that √(x²+y²+z²) = d and that
the result matches `astropy.coordinates.SkyCoord(...).cartesian` to 1 part in 10¹².

**Watch out:** HYG stores RA in **hours**. 1 h = 15°, because the sky turns 360° in 24 h
(`ra_hours_to_degrees`).

Check on real data: for stars that keep HYG's distance, our x/y/z match HYG's own to a median of
3 × 10⁻⁵ (relative). The largest difference, 3 × 10⁻⁴ (about 1 arcminute), comes from a few HYG rows
whose stored x/y/z don't quite match HYG's own RA/Dec. We always compute from RA/Dec.

## 5. Distance between two objects

Code: `backend/app/astro/distance.py`.

    |r_A − r_B| = √((x_A−x_B)² + (y_A−y_B)² + (z_A−z_B)²)

Each object becomes a `Location` that says *how* its position is known:

| Object | Position | Error |
|---|---|---|
| The Sun | origin (0, 0, 0) | none |
| Planets, Moon, Pluto | JPL Horizons vector for the date (AU → pc) | negligible (km-level) |
| Star with Gaia/Hipparcos parallax | RA, Dec, 1000/p | σ_p (in parallax) |
| Exoplanet-archive host star | RA, Dec, distance | σ_d (in distance) |
| HYG-only star | RA, Dec, distance | **unknown** → no uncertainty shown |
| No distance at all | — | the API answers "distance unknown" (HTTP 422), never 0 |

Checked against astropy's `SkyCoord.separation_3d`, and Earth–Mars against JPL Horizons' own
geocentric range (agreement within 0.01%; the spec asks for 0.1%).

## 6. Uncertainty: Monte Carlo over the parallax

1. Draw 1,000 parallaxes for each star from a normal distribution N(p, σ_p). The measurement error
   is Gaussian *in parallax*, so this is the honest model.
2. Turn each draw into a distance (1000/p) and a position (along the star's fixed direction).
   Draws with p ≤ 0 have no distance; they're rejected and counted.
3. Compute the 1,000 distances between the A and B samples.
4. Report the nominal distance with the 16th and 84th percentiles as −minus / +plus. That's ±1σ
   for a normal distribution, but it stays correct when 1/p makes the spread lopsided (the far
   side longer).

The seed is fixed (2026), so the same question always gives the same answer.

Worked example, Proxima → Alpha Centauri A (Hipparcos): **11,904 −720 / +~800 AU**. Only part of each
star's distance error lies along the line joining them (the stars are 2.2° apart on the sky), so
the separation error (~800 AU) is smaller than either distance error (~900 and ~1,500 AU). The
literature value (~12,950 AU) is 1.3σ away, so it's consistent.

## 7. Units

All derived from their definitions in `distance.py`, and checked against astropy:

- 1 AU = 149 597 870.7 km (exact, IAU 2012)
- 1 pc = 648 000/π AU = 206 264.806 AU (IAU 2015)
- 1 ly = c × 1 Julian year = 299 792.458 km/s × 365.25 × 86 400 s → 1 pc = 3.261 56 ly

Default unit (`default_unit`): **km** below 0.01 AU (covers Earth–Moon, 0.0026 AU), **AU** below
50,000 AU (the Solar System out to the inner Oort cloud, and wide binaries like Proxima–Alpha Cen),
**light-years** beyond.

Light-travel time t = d / c. "Light left it in year X" = observation year − distance in ly.

## 8. Known approximations

- No proper motion is applied: positions are at the catalogue epoch (J2000/J2016), not today. The
  fastest-moving nearby star (Barnard's) shifts ~10″ a year, which is negligible for distances.
- Exoplanets are placed at their host star's position. A planet's distance from its star (≤ a few
  AU, ~10⁻⁵ pc) is far below any distance uncertainty.
- Absolute magnitudes ignore interstellar dust (no extinction correction): M = m − 5·log10(d/10 pc).
