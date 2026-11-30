# Architecture decision records (ADRs)

One short file per major choice. Each one answers: what we had to decide, what we picked, what else we
considered, and what it costs us. They're numbered in the order the decisions were made and never
rewritten. If a decision changes, a new ADR replaces the old one and links back to it.

| # | Decision | Status |
|---|---|---|
| [0001](0001-monorepo-and-dev-tooling.md) | One repository, `make` as the single entry point, no extra process manager | Accepted |
| [0002](0002-gaia-dr4.md) | Use Gaia DR4 for parallaxes | Accepted |
| [0003](0003-distance-selection-rule.md) | One distance per star: Gaia → Hipparcos → HYG, with RUWE cut | Accepted |
| [0004](0004-sqlite-and-static-star-file.md) | SQLite (+FTS5) for objects, static binary file for the map | Accepted |
| [0005](0005-star-rendering.md) | Stars as one `THREE.Points` with a custom shader; a moving world | Accepted |
| [0006](0006-deployment.md) | Deployment: data built in CI as a GitHub Release; Vercel + Render | Accepted |

Template:

```markdown
# NNNN. Title

Date: YYYY-MM-DD · Status: Proposed | Accepted | Replaced by NNNN

## Context
What problem, what constraints.

## Decision
What we chose.

## Alternatives considered
What else, and why not.

## Consequences
What gets easier, what gets harder, what we'd watch for.
```
