# M4b owner deploy guide (future, not executed)

> **Do not execute until D11 is lifted.** Nothing here was run. No AWS account exists for this project yet. This guide only orders the steps; `docs/03-AWS.md` stays the detailed source. Do it yourself in a personal terminal, outside Claude Code and the chat, and never paste account ids, profile output or emails into the repository or the chat.

## Preconditions
- D11 lifted by the owner, and the bank documents received (region `eu-central-1` confirmed or changed in `infra/lib/config.ts`, single `REGION` value).
- `docs/evidence/cost-worksheet.md` read; target $5/month, alert $10.
- Real source and coverage definitions replace mock mode first. **Today the Lambdas only run in mock mode** (`services/runtime.py` reads the synthetic fixture manifest). A prod stack refuses `mockMode=true`, so prod cannot be deployed until a real source path exists.

## Ordered steps
1. **Account** (03-AWS day 1): new personal account, private email, root MFA, no root access keys. Store the 12-digit account id in a password manager only.
2. **Budget first** (03-AWS day 1, steps 3 to 5): create the console budget `finance-personal-monthly` with the five alerts before any resource. The CDK App stack also creates a per-stage budget `finance-<stage>-monthly` with the same five alerts, so consider keeping only one of the two to avoid duplicate emails.
3. **Identity Center user** (03-AWS "זהות פיתוח נפרדת"): personal user, group `FinanceBuilders`, MFA, a deploy-scoped permission set. Verify with `aws sts get-caller-identity --profile finance-dev` that the account is the new personal one and not root or a work profile.
4. **Build artifacts** on your Mac: `bash scripts/package_lambdas.sh` (produces `build/lambda/*.zip`; needs only the package index).
5. **Review locally**: `cd infra && npm ci && npm test`, then `npx cdk synth '*' -c stage=dev -c webOrigin=https://example.com`. Read the templates and the `cdk.out/validation-report.json`.
6. **Bootstrap once** (creates real IAM roles and an asset bucket): review the bootstrap policy first, then `npx cdk bootstrap aws://<ACCOUNT>/eu-central-1`. Replace `<ACCOUNT>` yourself.
7. **Deploy Core**: `npx cdk diff FinanceDevCore -c stage=dev` and read it, then `npx cdk deploy FinanceDevCore -c stage=dev --require-approval any-change`.
8. **Deploy App**: `npx cdk deploy FinanceDevApp -c stage=dev --parameters BudgetAlertEmail=<your private email>`. The email goes in only as this parameter. If the account's Lambda concurrency quota is too low, the Ingest reserved concurrency of 1 can be rejected (the account must keep at least 10 unreserved executions); request a quota increase or drop the setting after review.
9. **Create the single Cognito user** in the console (invitation, no self sign-up), set a password, enrol TOTP. Read its `sub`.
10. **Allow the owner**: redeploy App with `--parameters OwnerSubs=<sub>` (until then every call gets 403).
11. **Callbacks and CORS**: after Amplify gives the site URL, redeploy Core and App with `-c webOrigin=https://<exact amplify origin>` (exact origin, no wildcard, no path). Localhost is allowed only in dev.
12. **Upload the portal build manually**: `cd portal && npm ci && npm run build`, then upload `dist/` in the Amplify console (manual deploy of branch `main`). There is no repository connection or auto build.
13. **Smoke checks**: request without a token returns 401; with a token and a non-allowlisted sub returns 403; throttle at 5 rps; log lines contain no transaction data; a test file in `inbox/` is gone after a day.
14. **Prod** later, separately: `-c stage=prod -c mockMode=false -c fixtures=false -c webOrigin=...`, after the bank decision. Separate OAuth client (created by that stack), PITR on, Retain policies.

## Known gaps to resolve before step 12
- **Upload size:** a Lambda behind API Gateway accepts a request body of about 6 MB, but the import limit is 10 MB (`02-Engineering`). The multipart upload through the Owner Lambda will fail for files between 6 and 10 MB. Plan presigned upload (a later task; M4a deliberately left it out).
- **Who writes `inbox/`:** the Ingest trigger listens on `inbox/<source>/<file>`, but nothing in the Owner API writes there yet (the Owner stages in `staging/`). The Owner role is therefore granted only `staging/*`. If the commit flow should hand a file to Ingest through S3, the Owner role needs `s3:PutObject` on `inbox/*` and a code change; decide first.
- **Budgets file** was unavailable in the price list; confirm Budgets pricing in the console.
