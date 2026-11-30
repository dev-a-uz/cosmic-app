"""Records every row the pipeline drops or changes, and why (spec section 3, step 6).

Each entry is one line in out/changes.csv. Counts per (step, action) go into the summary.
"""

import csv
from collections import Counter
from dataclasses import dataclass, field
from pathlib import Path


@dataclass(frozen=True)
class Change:
    step: str  # e.g. "hyg", "distances", "exoplanets"
    action: str  # "dropped", "changed", "set_null", "added", "skipped"
    object_id: str
    reason: str
    detail: str = ""


@dataclass
class ChangeLog:
    entries: list[Change] = field(default_factory=list)
    notes: list[str] = field(default_factory=list)  # whole-step messages, e.g. "Gaia unavailable"

    def add(self, step: str, action: str, object_id: str, reason: str, detail: str = "") -> None:
        self.entries.append(Change(step, action, object_id, reason, detail))

    def note(self, message: str) -> None:
        self.notes.append(message)

    def counts(self) -> Counter[tuple[str, str, str]]:
        """How many entries per (step, action, reason)."""
        return Counter((c.step, c.action, c.reason) for c in self.entries)

    def write_csv(self, path: Path) -> None:
        path.parent.mkdir(parents=True, exist_ok=True)
        with path.open("w", newline="", encoding="utf-8") as f:
            writer = csv.writer(f)
            writer.writerow(["step", "action", "object_id", "reason", "detail"])
            for c in self.entries:
                writer.writerow([c.step, c.action, c.object_id, c.reason, c.detail])
