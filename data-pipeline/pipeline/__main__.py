"""Command line: `python -m pipeline build [--refresh] [--offline] [--no-gaia]`."""

import argparse
import sys

from pipeline.build import build, live_sources
from pipeline.config import Settings


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="cosmic-pipeline", description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    b = commands.add_parser("build", help="rebuild out/astro.sqlite and out/stars.bin")
    b.add_argument("--refresh", action="store_true", help="re-download every source")
    b.add_argument("--offline", action="store_true", help="use only cached downloads in raw/")
    b.add_argument("--no-gaia", action="store_true", help="skip Gaia (Hipparcos/HYG distances)")
    args = parser.parse_args(argv)

    build(
        Settings(),
        live_sources(),
        refresh=args.refresh,
        offline=args.offline,
        use_gaia=not args.no_gaia,
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
