import json
from pathlib import Path

CONTRACT = Path(__file__).resolve().parents[2] / "docs" / "contracts" / "owner-api.openapi.json"


def test_openapi_is_31(app):
    assert app.openapi()["openapi"].startswith("3.1")


def test_openapi_snapshot_is_frozen(app):
    assert CONTRACT.exists(), "run: uv run python -m services.owner.export_openapi"
    assert json.loads(CONTRACT.read_text(encoding="utf-8")) == app.openapi()


def test_money_fields_are_bounded_integers(app):
    schemas = app.openapi().get("components", {}).get("schemas", {})
    seen = 0
    for name, sch in schemas.items():
        for prop, spec in sch.get("properties", {}).items():
            if prop.endswith("Agorot"):
                seen += 1
                variants = spec.get("anyOf", [spec])
                ints = [v for v in variants if v.get("type") == "integer"]
                assert ints and all(v.get("maximum") == 9007199254740991 for v in ints), (name, prop)
    assert seen > 0
