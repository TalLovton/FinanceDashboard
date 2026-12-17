# Contracts

- `dashboard-snapshot.schema.json`: JSON Schema of the dashboard snapshot (M1c). Money is integer agorot.
- `owner-api.openapi.json`: OpenAPI 3.1 of the Owner API (M2), generated from `services/owner`. Frozen: `tests/contract/test_openapi.py` fails on any difference.

## Regenerate the OpenAPI file

```
uv run python -m services.owner.export_openapi
```

Only do this for an intended contract change, then review the diff. M3 (portal) generates its TypeScript types from this file; do not hand-write API types in the client.

## Run the API locally

Set a local dev token in the environment (any value, never committed), then:

```
OWNER_SEED_DEMO=1 uv run uvicorn services.owner.app:app --reload
```

`OWNER_DB=<path>` keeps the data in a SQLite file; without it the database is in memory. Tests generate their own tokens.
