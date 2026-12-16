"""File limits (docs/02-Engineering.md: up to 10MB and 25,000 rows)."""

MAX_BYTES = 10 * 1024 * 1024
MAX_ROWS = 25_000
MAX_UNCOMPRESSED_BYTES = 100 * 1024 * 1024  # zip-bomb guard for xlsx
