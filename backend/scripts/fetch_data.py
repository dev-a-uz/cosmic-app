"""Download the prebuilt database from the GitHub Release (used by the Render build).

    DATA_RELEASE_URL=https://github.com/<you>/<repo>/releases/download/data-latest \
        python scripts/fetch_data.py

Checks the SHA-256 checksum, unpacks it to DATABASE_PATH, and makes sure it opens and has data.
Only the standard library is used, so it runs before anything else is installed.
"""

import gzip
import hashlib
import os
import shutil
import sqlite3
import sys
import tempfile
import urllib.request
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]


def download(url: str, target: Path) -> None:
    with urllib.request.urlopen(url, timeout=300) as response, target.open("wb") as f:
        shutil.copyfileobj(response, f)


def main() -> int:
    base = os.environ.get("DATA_RELEASE_URL", "").rstrip("/")
    if not base:
        print("DATA_RELEASE_URL is not set", file=sys.stderr)
        return 1
    db_path = Path(os.environ.get("DATABASE_PATH", "data-pipeline/out/astro.sqlite"))
    db_path = db_path if db_path.is_absolute() else REPO_ROOT / db_path
    db_path.parent.mkdir(parents=True, exist_ok=True)

    with tempfile.TemporaryDirectory() as tmp:
        gz = Path(tmp) / "astro.sqlite.gz"
        sums = Path(tmp) / "SHA256SUMS"
        print(f"downloading {base}/astro.sqlite.gz")
        download(f"{base}/astro.sqlite.gz", gz)
        download(f"{base}/SHA256SUMS", sums)
        expected = next(
            line.split()[0]
            for line in sums.read_text().splitlines()
            if line.endswith("astro.sqlite.gz")
        )
        actual = hashlib.sha256(gz.read_bytes()).hexdigest()
        if actual != expected:
            print(f"checksum mismatch: {actual} != {expected}", file=sys.stderr)
            return 1
        unpacked = db_path.with_suffix(".download")
        with gzip.open(gz, "rb") as src, unpacked.open("wb") as dst:
            shutil.copyfileobj(src, dst)

    count = sqlite3.connect(unpacked).execute("SELECT count(*) FROM objects").fetchone()[0]
    if count < 1000:
        print(f"database looks empty ({count} objects)", file=sys.stderr)
        return 1
    unpacked.replace(db_path)
    print(f"database ready: {db_path} ({count:,} objects)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
