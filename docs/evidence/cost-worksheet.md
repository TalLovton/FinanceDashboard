# Cost worksheet (M4b) · eu-central-1 · USD per month

Accessed 2026-12-18. Nothing was deployed; these are estimates. **[V]** = read from an official AWS price list file; **[A]** = my assumption.
Free-tier allowances are listed separately and are **not** counted, so the totals are the post-free-tier cost.

## Sources (official, public, no credentials)
Per-region offer files from the AWS Price List bulk files, `https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/<Service>/current/eu-central-1/index.json`, plain HTTPS GET, no account:
`AWSLambda`, `AmazonDynamoDB`, `AmazonS3`, `AmazonApiGateway`, `AmazonCloudWatch`, `AWSAmplify`, `AmazonCognito`. `AWSBudgets` returned HTTP 404 (not fetched).
Cross-check pages: [Lambda](https://aws.amazon.com/lambda/pricing/), [DynamoDB](https://aws.amazon.com/dynamodb/pricing/), [API Gateway](https://aws.amazon.com/api-gateway/pricing/), [Cognito](https://aws.amazon.com/cognito/pricing/). The pricing pages did not show Frankfurt rates in the search tool, so the numbers below come from the offer files.

## Unit prices
| Item | Price | |
|---|---|---|
| Lambda arm64 compute (first 7.5 B GB-s) | $0.0000133334 / GB-s | [V] |
| Lambda requests | $0.20 / million | [V] |
| DynamoDB on-demand write | $0.7625 / million WRU | [V] |
| DynamoDB on-demand read | $0.1525 / million RRU | [V] |
| DynamoDB storage (beyond 25 GB free) | $0.306 / GB-month | [V] |
| DynamoDB PITR | $0.2448 / GB-month | [V] |
| API Gateway HTTP API | $1.20 / million (first 300 M) | [V] |
| S3 Standard storage | $0.0245 / GB-month | [V] |
| S3 PUT / GET | $0.0054 per 1,000 / $0.0043 per 10,000 | [V] |
| CloudWatch Logs ingestion (Standard) | $0.63 / GB | [V] |
| CloudWatch Logs storage | $0.0324 / GB-month | [V] |
| Cognito Lite, first 90,000 MAU | $0.0055 / MAU | [V] |
| Amplify data transfer out | $0.15 / GB | [V] |
| Amplify storage | $0.023 / GB-month | [V] |
| Amplify build minutes (standard) | $0.01 / minute (unused: manual upload, no build) | [V] |
| AWS Budgets, cost budget without actions | $0 | [A] (file 404, unverified; `03-AWS` plans no budget actions) |
| Other data transfer out to internet | not fetched, volume < 1 GB so ignored | [A] |

## Assumptions [A]
| | Dev idle | Dev light | Prod single user |
|---|---|---|---|
| API requests / month | 0 | 3,000 | 30,000 |
| Owner Lambda | n/a | 512 MB, 0.3 s | 512 MB, 0.4 s |
| Imports / month (Ingest 1 GB) | 0 | 10 × 30 s | 5 × 30 s |
| Rows per import | n/a | 2,000 | 2,000 |
| Write units per row (transact writes count double, 4 items per row) | n/a | 8 | 8 |
| Projection rebuild per import (pages × ~20 KB) | n/a | 720 WRU | 720 WRU |
| Read units per API call (strong reads, 4 KB) | n/a | 15 | 20 |
| Table size | 0.001 GB | 0.05 GB | 1 GB |
| PITR | off | off | on (size 1 GB) |
| Logs ingested | 0 | 0.05 GB | 0.25 GB (the sizing in `03-AWS`) |
| Site transfer out | 0.05 GB stored | 0.5 GB | 1 GB |
| Active Cognito users | 0 | 1 | 1 |

## Line items
| Service | Dev idle | Dev light | Prod single user |
|---|---:|---:|---:|
| Lambda | 0.000 | 0.011 | 0.088 |
| DynamoDB requests | 0.000 | 0.134 | 0.155 |
| DynamoDB storage | 0.000 | 0.015 | 0.306 |
| DynamoDB PITR | 0.000 | 0.000 | 0.245 |
| API Gateway | 0.000 | 0.004 | 0.036 |
| CloudWatch Logs | 0.000 | 0.033 | 0.166 |
| S3 | 0.000 | 0.001 | 0.001 |
| Cognito Lite | 0.000 | 0.006 | 0.006 |
| Amplify | 0.001 | 0.076 | 0.152 |
| **Total** | **≈ $0.00** | **≈ $0.28** | **≈ $1.16** |

A one-off month that also loads a 25,000-row history adds about $0.15 (≈ $1.31 total; assumes 25,000 rows × 8 WRU and a 120 s Ingest run) [A].

## Free tier (not counted)
Lambda 1 M requests + 400,000 GB-s per month [V]; DynamoDB first 25 GB storage [V]; Cognito first 10,000 MAU on Lite or Essentials (per the pricing page) [V]; API Gateway 1 M HTTP calls for 12 months (per the pricing page). With these the real first-year bill is lower; the verdict does not depend on them.

## Verdict
- **Target $5/month:** met with wide margin. Prod single user ≈ $1.2, dev ≈ $0.3. Even at 3× every assumption the total stays under $4.
- **$10 budget alert (and the 3/5/15 actual alerts in `03-AWS`):** not expected to fire from normal use. An alert at $3 or $5 would mean something is wrong.
- Not included: bank service fees, domain, taxes, Claude subscription (separate in `03-AWS`). VAT may apply to the AWS bill.

## Top 3 cost risks and mitigations
1. **CloudWatch Logs ingestion ($0.63/GB, the dearest unit here).** One debug-level logging mistake or an error loop can produce GBs. Mitigation: the handlers log only operation id, status and timing; 14-day retention; keep the $3 alert; never raise log level in prod.
2. **DynamoDB write amplification and PITR.** Every import rewrites all projection months (M4a note 3), and a full history re-import writes ~8 WRU per row. PITR cost scales with table size (not with writes). Mitigation: narrow `months_to_rebuild()` later; file-hash idempotency already blocks repeat imports; re-check size after the first real history load.
3. **Amplify data transfer ($0.15/GB) and a public URL.** The static site is reachable by anyone; crawlers or a leaked link can generate transfer. Mitigation: owner-only distribution, check the Amplify metric monthly; the API itself is JWT-protected and throttled at 5 rps (burst 10), which caps the worst case. Sustained saturation (5 rps ≈ 13 M requests/month) would cost roughly $15 for API Gateway plus about $35 for Lambda at 0.4 s and 512 MB [A]: tens of dollars, which the $10 and $15 alerts would flag within a day or two.

Also noted: reserved concurrency of 1 on Ingest has no cost but can be rejected by a new account with a low concurrency quota (see the deploy guide).
