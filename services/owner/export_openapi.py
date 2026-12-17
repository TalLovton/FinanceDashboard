"""Regenerate the frozen contract: uv run python -m services.owner.export_openapi"""
import json
from pathlib import Path

from services.owner.app import app

TARGET = Path(__file__).resolve().parents[2] / "docs" / "contracts" / "owner-api.openapi.json"

if __name__ == "__main__":
    TARGET.write_text(json.dumps(app.openapi(), ensure_ascii=False, indent=2, sort_keys=True) + "\n",
                      encoding="utf-8")
    print(f"wrote {TARGET}")
