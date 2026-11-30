# 0003. One distance per star: Gaia → Hipparcos → HYG

Date: 2026-11-29 · Status: Accepted

## Context
A star can have up to three distances: Gaia's parallax, Hipparcos' parallax (2007 re-reduction) and
HYG's stored distance. They disagree, they have different errors (HYG has none at all), and some
are wrong in known ways: Gaia saturates on stars brighter than about G ≈ 3, and its fit degrades for
unresolved binaries. The app must show one number, say where it came from, and never invent one.

## Decision
For each star, in this order:

1. **Gaia**, if `parallax / parallax_error > 5` **and** `ruwe < 1.4`.
2. **Hipparcos 2007**, if its parallax is positive. Marked *low-confidence* if
   `parallax / error ≤ 5`.
3. **HYG**, if it has a distance. Always low-confidence, because there's no error to check.
4. Otherwise **null** (shown as "unknown"), never 0.

Distance = 1000 / parallax (mas). Error to first order = 1000·σ/p². Implemented in
`data-pipeline/pipeline/distances.py`, using the shared math in `backend/app/astro/coordinates.py`.
Every star where Gaia existed but wasn't used gets a line in `changes.csv` with the reason.

## Alternatives considered
- **Always the smallest error.** Sounds objective, but a saturated Gaia measurement can report a
  small error that is wrong. RUWE is Gaia's own way of saying "don't trust this fit".
- **Average the sources (weighted by error).** Mixing a biased value into an average spreads the
  bias. It also makes "where did this number come from?" impossible to answer in one word.
- **Gaia only.** It would lose the brightest, most famous stars (Sirius, Alpha Centauri,
  Betelgeuse), exactly the ones people search for.

## Consequences
- With Gaia unavailable (as on 2026-11-29, archive down before DR4), all parallaxes come from
  Hipparcos. **46% of stars are then low-confidence**: Hipparcos simply can't measure distant
  faint stars well. Gaia DR4 should fix most of them.
- `parallax_over_error > 5` keeps the bias of 1/p small (a few percent). The user-facing
  uncertainty comes from a Monte Carlo over the parallax (Stage 3).
- The rule is written down in one function, with a test per branch.
