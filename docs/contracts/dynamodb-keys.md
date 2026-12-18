# DynamoDB key map (single table, D6)

One table, partition key `pk` (S), sort key `sk` (S), on-demand, TTL on `expiresAt`. `H#h` is the household (`h` in v1, derived server-side from the verified `sub`, never from the client). Implemented in `services/adapters/{dynamo_table,dynamo_repo,projection_store,dynamo_owner_store}.py`; the schema helper is `create_table()` (CDK mirrors it in M4b).

Rules: **Query only, never Scan.** Strongly consistent reads, `LastEvaluatedKey` pagination. Money is DynamoDB `N` holding integer agorot; floats are rejected by the serializer and `Decimal` is converted to `int` inside the adapter. Every item written by an import also carries `opId`.

| Entity | pk | sk | Main attributes |
|---|---|---|---|
| Transaction | `H#h#M#yyyy-mm` | `TX#yyyy-mm-dd#<uuid>` | txnId, sourceId, sourceRefHash, date, kind, merchantAlias, merchantNorm, sourceCategory?, category, categoryOrigin, amountAgorot, currency, status, cycle?, revision, importId?, duplicateCandidate |
| Month registry | `H#h#MONTHS` | `M#yyyy-mm` | (empty) so `list_all` is one Query per known month |
| Id pointer | `H#h#ID` | `T#<uuid>` | tpk, tsk (where the transaction lives) |
| Identity | `H#h#S#<source>` | `EXT#<sourceRefHash>` | txnId. Written first, conditional: the uniqueness of (source, external ref) |
| Weak fingerprint | `H#h#S#<source>` | `FP#<merchantNorm>#<date>#<amount>#<uuid>` | txnId. Query by prefix for weak-match candidates |
| File idempotency | `H#h#S#<source>` | `FILE#<sha256>` | importId. Written last: the commit marker of an import |
| Import | `H#h#IMPORTS` | `IMP#<importId>` | sourceId, sha256, importedAt, new, updated, unchanged, rejected, pendingReview. `importId` = uuid5(household, source, sha256) |
| Review item | `H#h#REVIEW` | `R#<importId>#<row 8 digits>` | reviewId, sourceId, rowNumber, reason, merchantNorm, date, amountAgorot |
| Rule | `H#h#RULES` | `MERCHANT#<norm>` | category, origin |
| Duplicate flag | `H#h#DUP` | `T#<uuid>` | (empty) the set of currently flagged transactions |
| Plan | `H#h#PLAN` | `MONTH#yyyy-mm` | effectiveMonth, plannedIncomeAgorot, savingsTargetAgorot, allowDeficit. `plan_for_month` = Query `sk <= MONTH#m`, descending, Limit 1 |
| Job | `H#h#JOBS` | `JOB#<uuid>` (a presigned upload's preview job uses its importId: status `needs_review`, stage `preview`) | status, stage, dataVersion?, counts?, errorCode?, createdAt |
| Ingest delivery | `H#h#JOBS` | `OBJ#<s3 key>#<etag>` | jobId. Conditional put: a re-delivered S3 event is a no-op |
| Idempotency key | `H#h#IDEM` | `KEY#<key>` | requestHash, status, response, expiresAt (TTL) |
| Staged upload | `H#h#STAGED` | `UP#<uuid>` | sourceId, ext, size, createdAt, expiresAt (the bytes live in private S3). Presigned uploads (M4c) also carry `sha256` and `key` = `inbox/<h>/<importId>`; multipart staging has no `key` (bytes at `staging/<id>.bin`) |
| Source (real-data mode) | `H#h#SOURCES` | `SRC#<sourceId>` | kind (`checking`\|`card`), name, currency, coverageStart, coverageEnd. Read at cold start when `MOCK_MODE=false`; the owner defines these (no API yet) |
| Projection page | `H#h#V#<version>#M#yyyy-mm` | `SUMMARY#<all\|sourceId>` | dataVersion, body (JSON string of the dashboard snapshot) |
| Projection manifest | `H#h#VERS` | `V#<version>` | dataVersion, pageCount, pages (`month\|filter`) |
| Projection pointer | `H#h#VERS` | `CURRENT` | ver. Swapped with a condition on the previous value |

## Write protocol
1. `atomic()` buffers all writes of one operation. Reads in it see the buffered writes. An error before the flush writes nothing.
2. The flush applies them in small `TransactWriteItems` chunks (25), ordered: identity, transaction, indexes, markers (`FILE#`, `IMP#`), deletes. Inserts are conditional: `attribute_not_exists(pk) OR opId = :op`.
3. The operation id of an import is the file's sha256, and the ids minted while committing derive from it. A crashed import is repeated with the same file: identity items already point at the right transaction ids, so it converges; `has_file` is false until the last marker is written.
4. Known limit: after a crash-and-retry the recorded counts of an import can show an update as "unchanged" (the first run had already applied it).

## Versioned projection
Ingest builds every page from one ledger state (all months x all + each source), writes pages and the manifest, then swaps `CURRENT` with a condition on the previous version. Readers follow `CURRENT` -> manifest -> page and refuse a page whose `dataVersion` differs from the manifest's (mixed versions). Old versions are left in place (cleanup is a later task).
