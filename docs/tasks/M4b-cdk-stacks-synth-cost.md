# Task M4b · CDK v2 stacks, `cdk synth` + assertions, cost worksheet (no deploy)

Status: **Ready to run** · Milestone: M4 (P3), part 2 of 2 · Team: Backend (infra role) + Unit Testing
Skills: `senior-backend-dev`, `unit-testing` · Model: **Opus in Plan mode** (security + IAM design), then **Sonnet** to execute. `test-runner` for Python runs.
**D11, hard rule:** no AWS account, no credentials, no `cdk bootstrap`, no `cdk deploy`, no `cdk diff` against an account, no AWS API calls. Only `cdk synth` to local files. If any command asks for credentials, stop and report.

## Pre-flight (owner, before starting this task)
1. M4a committed, pushed, PR merged to `main`.
2. `git switch main && git pull`
3. `git switch -c feat/m4b-cdk`
4. Claude Code: `/clear`. First action: `git status` + `git branch --show-current`; **stop and report** if not clean or wrong branch.

Read first: `docs/00-Decisions.md` (D6, D7, D9, D11), `docs/02-Engineering.md` "רכיבי המערכת" + "הגנות, פרטיות ותפעול", `docs/03-AWS.md` (whole), `docs/contracts/dynamodb-keys.md`, `docs/evidence/M4a-summary.md` ("What moto could not prove"), `services/config.py`, `scripts/package_lambdas.sh`.

## Scope

### 1. Project `infra/` (TypeScript strict, CDK v2, npm, Node 22)
- Pin `aws-cdk-lib`, `constructs`, `aws-cdk` (CLI) exactly. Check the **current official CDK v2 docs** for each construct used; cite URLs in the summary.
- Region `eu-central-1` (D-pending bank confirmation: make it a single config value). **No account id anywhere in code**; env-agnostic synth. `cdk.context.json` stays git-ignored.
- Stage-parametrized: `dev` now; `prod` definable but its synth must fail if mock mode or fixtures are enabled.

### 2. Stacks (names from 02/03)
**FinanceDevCore** (stateful, `RemovalPolicy.RETAIN` in prod, `DESTROY` allowed in dev only):
- DynamoDB single table per `dynamodb-keys.md`: on-demand, encryption (AWS-owned key is fine for cost; state it), TTL attribute, **PITR on in prod (35 days, D9)**, dev: off (state cost reason).
- S3 import bucket: private, Block Public Access all on, SSE, `enforceSSL`, versioning off, lifecycle **expire after 1 day** (D9), EventBridge/S3 notification only to Ingest.
- Cognito User Pool: **self sign-up disabled**, MFA **required TOTP only** (no SMS, cost + security), strong password policy, advanced security off unless free; app client without secret (SPA, PKCE), short access token lifetime; no hosted-UI custom domain.
- No Secrets Manager secret in v1 (Bank Sync is FakeBank; avoids $0.40/month). Leave a documented placeholder construct flag, off.

**FinanceDevApp**:
- Three Lambdas (arm64, Python 3.12, assets from `scripts/package_lambdas.sh` output), each with its **own** role:
  - Owner API: table read/write limited to the table ARN (no Scan action granted), import bucket `PutObject` on the `incoming/` prefix only, **no** secret access.
  - Ingest: bucket `GetObject`/`DeleteObject` on `incoming/` only, table read/write; triggered by S3 events; reserved concurrency 1.
  - Bank Sync: table write only; **disabled** (env flag off, no trigger, no schedule); no secret permissions in v1.
- HTTP API with **JWT authorizer** (Cognito issuer + audience), routes from `owner-api.openapi.json`, default stage throttling **5 rps / burst 10** (02 item 6), CORS limited to the Amplify origin + `http://localhost:5173` in dev only.
- Log groups per function with **14-day retention** (D9); no data in logs (handlers already enforce it).
- Amplify Hosting app for **manual build upload** (no repo connection, no auto-build, D7).
- **AWS Budgets**: monthly cost budget with alert at **$10** (actual) and forecast alert; notification email is a **deploy-time parameter**, never in code.
- Explicitly absent (assert in tests): NAT gateway, VPC, EventBridge Scheduler/rules, projection table, MCP endpoint, Secrets Manager secret, provisioned concurrency, CloudFront custom distributions beyond Amplify's.

### 3. Tests (`infra/test/`, Jest or Vitest — pick the one CDK docs show; dev dep only)
- `Template.fromStack` assertions for every item in §2, including the "explicitly absent" list and IAM: no `*` actions, no `dynamodb:Scan`, no `secretsmanager:*`, resource ARNs scoped.
- Prod synth with mock mode on → throws. Dev synth succeeds.
- Optional: `cdk-nag` (AwsSolutions pack) as a dev dependency; fix or suppress with written reasons. Ask before adding anything else.
- `npx cdk synth --all` (both stages) succeeds; output stays in git-ignored `cdk.out/`.

### 4. Cost worksheet `docs/evidence/cost-worksheet.md`
- Line items per service for **dev idle**, **dev light use**, **prod single user** (assumptions stated: requests/month, storage GB, imports/month, log volume).
- Prices from the **official AWS pricing pages for eu-central-1**, each with URL and access date; label every number [V] (from the page) or [A] (assumption). Note free-tier items separately and do not rely on them for the $5 target.
- Verdict vs target **$5/month** and the **$10 budget alert**; list the top 3 cost risks (e.g. Cognito MAU tier, CloudWatch logs, PITR) and mitigations.

### 5. Owner deploy guide (doc only, not executed)
`docs/evidence/M4b-deploy-guide.md`: the ordered owner steps for the future (account per 03-AWS, MFA root, budget first, Identity Center user, bootstrap, deploy dev, create the single Cognito user, upload portal build). Marked **"Do not execute until D11 is lifted"**.

## Acceptance criteria
- [ ] Pre-flight passed; no AWS credentials used or requested (state how verified, e.g. no `~/.aws`, env unset).
- [ ] `cdk synth` for dev and prod-guard behaviour proven; assertion tests green (counts shown).
- [ ] IAM least privilege asserted per function; explicitly-absent list asserted.
- [ ] Cost worksheet with sourced prices and a clear verdict vs $5 / $10.
- [ ] Deploy guide written, not executed.
- [ ] Python + hooks + portal suites still green.

## Definition of Done
Evidence in `docs/evidence/M4b-summary.md`; owner commits, pushes, PR. P3 complete (code side). Next: M5 QA (local acceptance + Playwright), then the deploy decision with the bank docs.
