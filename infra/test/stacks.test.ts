import * as fs from 'fs';
import * as path from 'path';
import { Match, Template } from 'aws-cdk-lib/assertions';
import { OWNER_SUBS_PLACEHOLDER } from '../lib/app-stack';
import { buildStageConfig } from '../lib/config';
import { build, Built, DEV, PROD, actionsOf, statementsByRole } from './helpers';

const count = (t: Template, type: string) => Object.keys(t.findResources(type)).length;

describe('FinanceDevCore', () => {
  let b: Built;
  beforeAll(() => { b = build(DEV); });

  test('single on-demand table with pk/sk and TTL, dev has PITR off and is destroyable', () => {
    b.coreT.resourceCountIs('AWS::DynamoDB::Table', 1);
    b.coreT.hasResourceProperties('AWS::DynamoDB::Table', {
      KeySchema: [{ AttributeName: 'pk', KeyType: 'HASH' }, { AttributeName: 'sk', KeyType: 'RANGE' }],
      BillingMode: 'PAY_PER_REQUEST',
      TimeToLiveSpecification: { AttributeName: 'expiresAt', Enabled: true },
      PointInTimeRecoverySpecification: { PointInTimeRecoveryEnabled: false },
    });
    b.coreT.hasResource('AWS::DynamoDB::Table', { DeletionPolicy: 'Delete' });
    // AWS-owned key (encrypted at rest, no key cost): SSEEnabled=false means "not a KMS key", and no KMS key exists
    expect(count(b.coreT, 'AWS::KMS::Key')).toBe(0);
    const table = Object.values(b.coreT.findResources('AWS::DynamoDB::Table'))[0];
    expect(table.Properties.SSESpecification).toEqual({ SSEEnabled: false });
  });

  test('import bucket is private, encrypted, TLS only, unversioned, expires after 1 day', () => {
    b.coreT.hasResourceProperties('AWS::S3::Bucket', {
      PublicAccessBlockConfiguration: {
        BlockPublicAcls: true, BlockPublicPolicy: true, IgnorePublicAcls: true, RestrictPublicBuckets: true,
      },
      BucketEncryption: { ServerSideEncryptionConfiguration: [Match.objectLike({ ServerSideEncryptionByDefault: { SSEAlgorithm: 'AES256' } })] },
      LifecycleConfiguration: { Rules: [Match.objectLike({ ExpirationInDays: 1, Status: 'Enabled' })] },
    });
    const bucket = Object.values(b.coreT.findResources('AWS::S3::Bucket'))[0];
    expect(bucket.Properties.VersioningConfiguration).toBeUndefined();
    expect(bucket.Properties.NotificationConfiguration).toBeUndefined(); // wired in the App stack, to Ingest only
    b.coreT.hasResourceProperties('AWS::S3::BucketPolicy', {
      PolicyDocument: { Statement: Match.arrayWith([Match.objectLike({ Effect: 'Deny', Condition: { Bool: { 'aws:SecureTransport': 'false' } } })]) },
    });
  });

  test('Cognito: invitation only, TOTP-only required MFA, strong passwords, public PKCE client without secret', () => {
    b.coreT.hasResourceProperties('AWS::Cognito::UserPool', {
      AdminCreateUserConfig: { AllowAdminCreateUserOnly: true },
      MfaConfiguration: 'ON',
      EnabledMfas: ['SOFTWARE_TOKEN_MFA'],
      Policies: { PasswordPolicy: Match.objectLike({ MinimumLength: 14, RequireLowercase: true, RequireUppercase: true, RequireNumbers: true, RequireSymbols: true }) },
    });
    const pool = Object.values(b.coreT.findResources('AWS::Cognito::UserPool'))[0];
    // No SMS delivery: no SmsConfiguration (no SNS role) and SMS is not an enabled MFA factor
    expect(pool.Properties.SmsConfiguration).toBeUndefined();
    expect(pool.Properties.EnabledMfas).not.toContain('SMS_MFA');
    expect(count(b.coreT, 'AWS::IAM::Role')).toBe(0);
    b.coreT.hasResourceProperties('AWS::Cognito::UserPoolClient', {
      GenerateSecret: false,
      AllowedOAuthFlows: ['code'],
      AllowedOAuthFlowsUserPoolClient: true,
      AccessTokenValidity: 15,
      TokenValidityUnits: Match.objectLike({ AccessToken: 'minutes' }),
      CallbackURLs: ['https://dev.example.com/', 'http://localhost:5173/'],
      PreventUserExistenceErrors: 'ENABLED',
    });
    expect(count(b.coreT, 'AWS::Cognito::UserPoolDomain')).toBe(0);
  });

  test('bucket CORS for the browser POST: exact origins, POST only (dev adds localhost)', () => {
    b.coreT.hasResourceProperties('AWS::S3::Bucket', {
      CorsConfiguration: { CorsRules: [Match.objectLike({ AllowedMethods: ['POST'], AllowedOrigins: ['https://dev.example.com', 'http://localhost:5173'] })] },
    });
    const rules = Object.values(b.coreT.findResources('AWS::S3::Bucket'))[0].Properties.CorsConfiguration.CorsRules;
    expect(JSON.stringify(rules)).not.toMatch(/"AllowedOrigins":\[[^\]]*\*/);
  });

  test('no Secrets Manager secret in v1', () => {
    expect(count(b.coreT, 'AWS::SecretsManager::Secret')).toBe(0);
  });
});

describe('FinanceDevApp', () => {
  let b: Built;
  beforeAll(() => { b = build(DEV); });
  const fn = (handler: string) => {
    const hit = Object.entries(b.appT.findResources('AWS::Lambda::Function')).filter(([, r]) => r.Properties.Handler === handler);
    expect(hit).toHaveLength(1);
    return hit[0][1].Properties;
  };

  test('three arm64 Python 3.12 functions, each with its own role and a 14-day log group', () => {
    for (const h of ['services.owner.lambda_handler.handler', 'services.ingest.handler.handler', 'services.bank_sync.handler.handler']) {
      expect(fn(h)).toMatchObject({ Runtime: 'python3.12', Architectures: ['arm64'] });
    }
    const roles = ['Owner', 'Ingest', 'BankSync'].map((n) => Object.keys(b.appT.findResources('AWS::IAM::Role')).find((k) => k.startsWith(`${n}Role`)));
    expect(new Set(roles).size).toBe(3);
    expect(roles.every(Boolean)).toBe(true);
    const groups = b.appT.findResources('AWS::Logs::LogGroup');
    expect(Object.keys(groups)).toHaveLength(3);
    for (const g of Object.values(groups)) expect(g.Properties.RetentionInDays).toBe(14);
    for (const n of ['Owner', 'Ingest', 'BankSync']) {
      const props = Object.entries(b.appT.findResources('AWS::Lambda::Function')).find(([k]) => k.startsWith(`${n}Fn`))![1].Properties;
      expect(props.LoggingConfig.LogGroup).toBeDefined();
    }
  });

  test('Ingest: reserved concurrency 1, S3 trigger on inbox/ only; Bank Sync disabled with no trigger', () => {
    expect(fn('services.ingest.handler.handler').ReservedConcurrentExecutions).toBe(1);
    expect(fn('services.bank_sync.handler.handler').Environment.Variables.BANK_SYNC_ENABLED).toBe('false');
    expect(count(b.appT, 'AWS::Lambda::EventSourceMapping')).toBe(0);
    expect(count(b.appT, 'AWS::Lambda::Url')).toBe(0);
    const perms = Object.values(b.appT.findResources('AWS::Lambda::Permission')).map((p) => p.Properties.Principal);
    expect(perms.filter((p) => p === 's3.amazonaws.com')).toHaveLength(1); // only the Ingest function is invoked by S3
    expect(perms.every((p) => p === 's3.amazonaws.com' || p === 'apigateway.amazonaws.com')).toBe(true);
    b.appT.hasResourceProperties('Custom::S3BucketNotifications', {
      NotificationConfiguration: {
        LambdaFunctionConfigurations: [Match.objectLike({
          Events: ['s3:ObjectCreated:*'],
          Filter: { Key: { FilterRules: [{ Name: 'prefix', Value: 'inbox/' }] } },
        })],
      },
    });
  });

  test('HTTP API: JWT authorizer on every route, routes equal the OpenAPI paths, 5 rps / burst 10, exact CORS', () => {
    b.appT.resourceCountIs('AWS::ApiGatewayV2::Api', 1);
    b.appT.hasResourceProperties('AWS::ApiGatewayV2::Authorizer', {
      AuthorizerType: 'JWT',
      IdentitySource: ['$request.header.Authorization'],
      JwtConfiguration: Match.objectLike({ Audience: [Match.anyValue()], Issuer: Match.anyValue() }),
    });
    const spec = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'docs', 'contracts', 'owner-api.openapi.json'), 'utf-8'));
    const expected = Object.entries(spec.paths).flatMap(([p, ops]) => Object.keys(ops as object).map((m) => `${m.toUpperCase()} ${p}`)).sort();
    expect(expected).toHaveLength(12); // 9 + POST /v1/imports/uploads (M4c) + GET /v1/export and GET /v1/plan/{month} (M5)
    expect(expected).toContain('POST /v1/imports/uploads');
    expect(expected).toEqual(expect.arrayContaining(['GET /v1/export', 'GET /v1/plan/{month}']));
    const routes = Object.values(b.appT.findResources('AWS::ApiGatewayV2::Route'));
    expect(routes.map((r) => r.Properties.RouteKey).sort()).toEqual(expected);
    for (const r of routes) expect(r.Properties.AuthorizationType).toBe('JWT');
    b.appT.hasResourceProperties('AWS::ApiGatewayV2::Stage', {
      StageName: '$default',
      DefaultRouteSettings: { ThrottlingRateLimit: 5, ThrottlingBurstLimit: 10 },
    });
    b.appT.hasResourceProperties('AWS::ApiGatewayV2::Api', {
      CorsConfiguration: Match.objectLike({ AllowOrigins: ['https://dev.example.com', 'http://localhost:5173'] }),
    });
    const api = Object.values(b.appT.findResources('AWS::ApiGatewayV2::Api'))[0].Properties;
    expect(api.CorsConfiguration.AllowOrigins).not.toContain('*');
  });

  test('CORS preflight allows every method and every header the contract uses (a browser on another origin)', () => {
    const spec = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'docs', 'contracts', 'owner-api.openapi.json'), 'utf-8'));
    const methods = new Set<string>();
    const headers = new Set<string>(['authorization', 'content-type']);
    for (const ops of Object.values(spec.paths) as Record<string, any>[]) {
      for (const [m, op] of Object.entries(ops)) {
        methods.add(m.toUpperCase());
        for (const prm of (op as any).parameters ?? []) if (prm.in === 'header') headers.add(String(prm.name).toLowerCase());
      }
    }
    expect([...headers]).toEqual(expect.arrayContaining(['if-match', 'idempotency-key']));
    const api = Object.values(b.appT.findResources('AWS::ApiGatewayV2::Api'))[0].Properties.CorsConfiguration;
    const allowedHeaders = (api.AllowHeaders as string[]).map((h) => h.toLowerCase());
    for (const h of headers) expect(allowedHeaders).toContain(h);
    for (const m of methods) expect(api.AllowMethods).toContain(m);
  });

  test('least privilege per function: no wildcard actions, no Scan, no secret access, scoped resources', () => {
    const roles = statementsByRole(b.appT);
    const key = (n: string) => Object.keys(roles).find((k) => k.startsWith(`${n}Role`))!;
    for (const [role, statements] of Object.entries(roles)) {
      for (const a of actionsOf(statements)) {
        expect(a).not.toMatch(/\*/);
        expect(a).not.toBe('dynamodb:Scan');
        expect(a).not.toMatch(/^secretsmanager:/);
      }
      for (const s of statements) expect(JSON.stringify(s.Resource)).not.toBe('"*"'); // no bare Resource: *
      expect(role).toMatch(/Role/);
    }
    const owner = actionsOf(roles[key('Owner')]);
    expect(owner).toEqual(expect.arrayContaining(['dynamodb:Query', 'dynamodb:GetItem', 's3:PutObject']));
    // Owner: presign (PutObject), read for preview/commit, delete once decided. inbox/* only; no staging prefix any more.
    expect(owner).toEqual(expect.arrayContaining(['s3:PutObject', 's3:GetObject', 's3:DeleteObject']));
    expect(JSON.stringify(roles[key('Owner')])).toContain('/inbox/*');
    expect(JSON.stringify(roles[key('Owner')])).not.toContain('staging');
    const ingest = actionsOf(roles[key('Ingest')]);
    expect(ingest.filter((a) => a.startsWith('s3:'))).toEqual(['s3:GetObject']); // preview only: read, nothing else
    expect(JSON.stringify(roles[key('Ingest')])).toContain('/inbox/*');
    const bank = actionsOf(roles[key('BankSync')]);
    expect(bank.filter((a) => a.startsWith('s3:'))).toEqual([]);
    expect(bank.filter((a) => a.startsWith('dynamodb:'))).toEqual(['dynamodb:PutItem', 'dynamodb:ConditionCheckItem']);
  });

  test('every table statement targets exactly the table ARN (no index, no wildcard)', () => {
    const roles = statementsByRole(b.appT);
    for (const statements of Object.values(roles)) {
      for (const s of statements.filter((x) => actionsOf([x]).some((a) => a.startsWith('dynamodb:')))) {
        expect(JSON.stringify(s.Resource)).not.toMatch(/index|\*/);
      }
    }
  });

  test('Amplify: manual upload only (no repository, no auto build); Budgets: five alerts, email is a parameter', () => {
    b.appT.resourceCountIs('AWS::Amplify::App', 1);
    const app = Object.values(b.appT.findResources('AWS::Amplify::App'))[0];
    for (const k of ['Repository', 'OauthToken', 'AccessToken', 'BuildSpec']) expect(app.Properties[k]).toBeUndefined();
    b.appT.hasResourceProperties('AWS::Amplify::Branch', { EnableAutoBuild: false, EnablePullRequestPreview: false });
    const budget = Object.values(b.appT.findResources('AWS::Budgets::Budget'))[0].Properties;
    expect(budget.Budget).toMatchObject({ BudgetType: 'COST', TimeUnit: 'MONTHLY', BudgetLimit: { Amount: 10, Unit: 'USD' } });
    const n = budget.NotificationsWithSubscribers;
    expect(n.map((x: any) => `${x.Notification.NotificationType}:${x.Notification.Threshold}`)).toEqual(
      ['ACTUAL:3', 'ACTUAL:5', 'ACTUAL:10', 'ACTUAL:15', 'FORECASTED:10']);
    for (const x of n) expect(x.Subscribers[0].Address).toEqual({ Ref: 'BudgetAlertEmail' });
    expect(JSON.stringify(b.appT.toJSON())).not.toMatch(/[A-Za-z0-9._-]+@[A-Za-z0-9-]+\.[a-z]{2,}/);
  });

  test('explicitly absent resources', () => {
    const all = [b.coreT, b.appT];
    for (const type of ['AWS::EC2::NatGateway', 'AWS::EC2::VPC', 'AWS::EC2::EIP', 'AWS::Events::Rule', 'AWS::Scheduler::Schedule',
      'AWS::SecretsManager::Secret', 'AWS::CloudFront::Distribution', 'AWS::Lambda::Url', 'AWS::Lambda::EventSourceMapping',
      'AWS::ApplicationAutoScaling::ScalableTarget', 'AWS::Route53::HostedZone', 'AWS::WAFv2::WebACL']) {
      for (const t of all) expect(count(t, type)).toBe(0);
    }
    expect(count(b.coreT, 'AWS::DynamoDB::Table') + count(b.appT, 'AWS::DynamoDB::Table')).toBe(1); // no projection table
    for (const f of Object.values(b.appT.findResources('AWS::Lambda::Function'))) {
      expect(f.Properties.VpcConfig).toBeUndefined();
    }
    expect(count(b.appT, 'AWS::Lambda::Version')).toBe(0); // no provisioned concurrency
    expect(count(b.appT, 'AWS::Lambda::Alias')).toBe(0);
    const text = JSON.stringify([b.coreT.toJSON(), b.appT.toJSON()]);
    expect(text).not.toMatch(/ProvisionedConcurrenc/);
    expect(text).not.toMatch(/secretsmanager:/);
    expect(text).not.toMatch(/\b\d{12}\b/); // no account id
  });

  test('cdk-nag (AwsSolutions): no unacknowledged errors', () => {
    b.app.synth();
    const report = path.join(b.outdir, 'policy-validation-report.json');
    if (fs.existsSync(report)) {
      const text = fs.readFileSync(report, 'utf-8');
      expect(text).not.toMatch(/"severity":\s*"error"/i);
    }
  });
});

describe('M4c wiring', () => {
  test('the OwnerSubs placeholder equals the one real-data mode refuses (services/config.py)', () => {
    const py = fs.readFileSync(path.join(__dirname, '..', '..', 'services', 'config.py'), 'utf-8');
    const m = /OWNER_SUBS_PLACEHOLDER = "([^"]+)"/.exec(py);
    expect(m).not.toBeNull();
    expect(OWNER_SUBS_PLACEHOLDER).toBe(m![1]);
    const b = build(DEV);
    const params = b.appT.toJSON().Parameters;
    expect(params.OwnerSubs.Default).toBe(m![1]);
  });

  test('real-data stacks use the zips packaged without fixtures; mock stacks use the ones with fixtures', () => {
    expect(buildStageConfig({ ...DEV }).lambdaDir).toMatch(/build[\\/]lambda$/);
    expect(buildStageConfig({ ...PROD }).lambdaDir).toMatch(/build[\\/]lambda-prod$/);
    expect(buildStageConfig({ stage: 'dev', fixtures: 'false' }).lambdaDir).toMatch(/lambda-prod$/);
  });

  test('every function runs with MOCK_MODE from the stage and none is given a fixture path', () => {
    const dev = build(DEV), prod = build(PROD);
    for (const [b, mock] of [[dev, 'true'], [prod, 'false']] as const) {
      for (const f of Object.values(b.appT.findResources('AWS::Lambda::Function'))) {
        if (!f.Properties.Handler?.startsWith('services.')) continue;
        expect(f.Properties.Environment.Variables.MOCK_MODE).toBe(mock);
        expect(JSON.stringify(f.Properties.Environment.Variables)).not.toMatch(/FIXTURES/);
      }
    }
  });
});

describe('prod stage', () => {
  test('refuses mock mode, fixtures, and a missing web origin', () => {
    expect(() => build({ stage: 'prod', webOrigin: 'https://app.example.com' })).toThrow(/mockMode must be false/);
    expect(() => build({ ...PROD, fixtures: 'true' })).toThrow(/fixtures must be false/);
    expect(() => build({ ...PROD, webOrigin: undefined })).toThrow(/webOrigin/);
    expect(() => build({ ...PROD, mockMode: 'true' })).toThrow(/mockMode/);
  });

  test('refuses wildcard or non-https web origins and the bank secret flag', () => {
    expect(() => buildStageConfig({ ...DEV, webOrigin: 'https://*.example.com' })).toThrow(/wildcard|exact/);
    expect(() => buildStageConfig({ ...DEV, webOrigin: 'http://example.com' })).toThrow(/https/);
    expect(() => buildStageConfig({ ...DEV, bankSecret: 'true' })).toThrow(/bankSecret/);
    expect(() => buildStageConfig({ stage: 'qa' })).toThrow(/stage/);
  });

  test('valid prod: retain, PITR 35 days, deletion protection, no localhost anywhere', () => {
    const b = build(PROD);
    b.coreT.hasResource('AWS::DynamoDB::Table', {
      DeletionPolicy: 'Retain',
      Properties: Match.objectLike({
        PointInTimeRecoverySpecification: { PointInTimeRecoveryEnabled: true, RecoveryPeriodInDays: 35 },
        DeletionProtectionEnabled: true,
      }),
    });
    b.coreT.hasResource('AWS::S3::Bucket', { DeletionPolicy: 'Retain' });
    b.coreT.hasResource('AWS::Cognito::UserPool', { DeletionPolicy: 'Retain' });
    expect(JSON.stringify([b.coreT.toJSON(), b.appT.toJSON()])).not.toContain('localhost');
    b.appT.hasResourceProperties('AWS::ApiGatewayV2::Api', { CorsConfiguration: Match.objectLike({ AllowOrigins: ['https://app.example.com'] }) });
    b.appT.hasResourceProperties('AWS::Amplify::Branch', { Stage: 'PRODUCTION' });
  });

  test('stack names follow 03-AWS', () => {
    expect(build(DEV).core.stackName).toBe('FinanceDevCore');
    expect(build(PROD).appStack.stackName).toBe('FinanceProdApp');
  });
});
