"""Write the API's OpenAPI schema to a file (default: frontend/src/lib/openapi.json).

The frontend generates its TypeScript types from it (`make api-types`), so the two can't drift.
"""

import json
import sys
from pathlib import Path

from app.config import REPO_ROOT
from app.main import create_app

target = Path(sys.argv[1]) if len(sys.argv) > 1 else REPO_ROOT / "frontend/src/lib/openapi.json"
target.write_text(json.dumps(create_app().openapi(), indent=2, ensure_ascii=False) + "\n")
print(f"wrote {target}")
