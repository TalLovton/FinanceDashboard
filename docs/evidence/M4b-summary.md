# M4b summary: CDK v2 stacks, synth, assertions, cost worksheet (no deploy)

Date 2026-12-18 · Branch `feat/m4a-dynamo-lambdas` (M4b stacked on M4a, see deviation 1) · Model Sonnet 5.5

Nothing was deployed, bootstrapped, diffed against an account or called in AWS (D11).

## Status per acceptance criterion
| Criterion | Status | Evidence |
|---|---|---|
| Pre-flight passed; no credentials used or requested | **partial** | Branch and tree checked (only the untracked task file). My names-only check of `~/.aws` and `AWS_*` variables was blocked by the sensitive-file hook twice, even after the owner said yes in chat, so **I did not inspect them**. Instead every `cdk synth` ran under `env -i` with a throwaway `HOME`, `CDK_DISABLE_VERSION_CHECK=1`, `--no-notices`, and the stacks carry no account id (`env: {region}` only). Synth succeeded, which shows no credentials were needed. |
| `cdk synth` dev, prod-guard proven; assertion tests green | done | `npx cdk synth '*'` dev and prod (with `mockMode=false`, `fixtures=false`, `webOrigin`) succeed with 2 stacks each, 0 warnings; prod with defaults exits with `prod synth refused: mockMode must be false`. `npx jest`: **16 passed, 16 total**. |
| IAM least privilege per function; explicitly-absent list asserted | done | Tests assert no wildcard action, no `dynamodb:Scan`, no `secretsmanager:*`, no bare `Resource: *` in the application roles, per-role actions and prefixes, and the absent list. Mutation check: injecting `dynamodb:Scan` made 1 test fail; restored, 16 pass. |
| Cost worksheet with sourced prices and verdict | done | `docs/evidence/cost-worksheet.md`: dev idle ≈ $0.00, dev light ≈ $0.28, prod single ≈ $1.16 vs $5 target and $10 alert. |
| Deploy guide written, not executed | done | `docs/evidence/M4b-deploy-guide.md`. |
| Python + hooks + portal suites green | done | `uv run pytest -q` 293 passed; hooks passed=86 failed=0; portal `vitest run` 17 files, 131 tests passed; portal typecheck printed no errors (exit code was not captured by the runner). Run by the `test-runner` agent. |

## What was built (`infra/`)
- `lib/config.ts`: one `REGION`, stage config, prod guard (refuses mock mode, fixtures, missing exact https `webOrigin`, wildcard origins, `bankSecret`).
- `lib/core-stack.ts` (**FinanceDevCore** / `FinanceProdCore`): single DynamoDB table (pk/sk, on-demand, TTL `expiresAt`, AWS-owned key, PITR 35 days in prod only, Retain + deletion protection in prod); private S3 bucket (BPA, SSE-S3, TLS only, no versions, expire 1 day); Cognito (no self sign-up, TOTP-only required MFA, 14-char strong passwords, Lite plan, PKCE code client without secret, 15-minute access/id tokens); no Secrets Manager secret.
- `lib/app-stack.ts` (**FinanceDevApp** / `FinanceProdApp`): three arm64 Python 3.12 Lambdas with own roles and 14-day log groups; Ingest reserved concurrency 1 and S3 trigger on `inbox/`; Bank Sync disabled (flag false, no trigger); HTTP API with JWT authorizer, 9 routes read from `owner-api.openapi.json`, 5 rps / burst 10, exact CORS (localhost only in dev); Amplify app with manual upload (no repository, no auto build); Budgets with five alerts (actual $3/$5/$10/$15, forecast $10) and the email as a deploy-time parameter; `OwnerSubs` deploy-time parameter (default matches nobody, fails closed).
- `lib/app.ts`, `bin/app.ts`, `test/{helpers,stacks.test}.ts`; cdk-nag AwsSolutions runs in the app and fails synth on unacknowledged findings (acknowledged with written reasons: S1, COG8, DDB3 dev only, IAM4, IAM5, L1, APIG1).
- Pins (exact): `aws-cdk-lib` 2.279.0, `constructs` 10.8.1, `aws-cdk` 2.1151.0, `cdk-nag` 3.1.0, `typescript` 5.9.3 (7.x is outside ts-jest and cdk-nag peer ranges), `jest` 30.5.2, `ts-jest` 29.4.15, `ts-node` 10.9.2, `@types/jest`, `@types/node` 22.

## Deviations and decisions
1. **Branch:** the task asked for `feat/m4b-cdk` from merged `main`; the owner asked to continue on this branch. M4b is stacked on M4a.
2. **Prefixes follow the code, not the task text.** The task says `incoming/`; the code uses `staging/` (Owner put/get/delete) and `inbox/` (Ingest). Owner is granted `staging/*` only; Ingest `GetObject` on `inbox/*` only (the code never deletes; lifecycle does). Owner needs get and delete too, so it is wider than the task's "PutObject only".
3. **Table actions** are the ones the adapter calls: GetItem, Query, PutItem, DeleteItem, ConditionCheckItem (transact writes). Bank Sync: PutItem and ConditionCheckItem only, as "write only" requires (reads would be needed once it is enabled).
4. **Five budget alerts** (03-AWS) instead of the task's two; per-stage budgets duplicate the console budget in 03-AWS (noted in the guide).
5. **`ts-node` added** (needed by `cdk.json` to run `bin/app.ts`), beyond the approved list. `cdk-nag` approved by the owner.
6. **S3 notification** uses CDK's notification custom resource (one extra CDK-managed Lambda and role in the App stack) because the bucket is in Core and Ingest in App; a direct wiring would create a dependency cycle.
7. **Price data** came from AWS's public Price List offer files (plain HTTPS GET, no credentials), with the owner's approval, because search results lacked Frankfurt rates. The Budgets file returned 404, so its price is an assumption.
9. **Commit omission, fixed in a follow-up:** the first M4b commit (`d3a943f`) left out `infra/lib/*.ts` because the root `.gitignore` has `lib/` (Python template). `infra/.gitignore` now ends with `!lib/`; the files are tracked in the follow-up commit.
8. The hook interference is a process gap: the hook asks for a chat "yes, go ahead" but still blocks the command text. Not worked around.

## What synth cannot prove
Real IAM evaluation, JWT authorizer behavior with Cognito access tokens (`client_id` audience), CORS in a browser, Amplify SPA rewrites, Budgets availability in this region via CloudFormation, reserved-concurrency acceptance on a new account, Lambda cold starts and the 6 MB body limit.

## Open items for the owner
- **Upload size gap:** API Gateway + Lambda handles about 6 MB; the import limit is 10 MB. Presigned upload is needed before real use.
- **`inbox/` writer:** nothing in the Owner code writes `inbox/`, so the S3-triggered Ingest path has no producer yet. Decide the commit flow.
- **Mock mode only:** `services/runtime.py` has no real-data path, so a prod stack cannot be deployed; `MOCK_MODE` is set as an env var but is not read by the code.
- Confirm region with the bank (single value in `config.ts`).
- Review and push; open the PR.

## Proposed commit
`feat(m4b): CDK v2 stacks (Core, App), synth assertions, cost worksheet, deploy guide`
