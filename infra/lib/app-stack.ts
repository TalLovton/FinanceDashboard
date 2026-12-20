import * as fs from 'fs';
import * as path from 'path';
import { CfnOutput, CfnParameter, Duration, RemovalPolicy, Stack, StackProps, Validations } from 'aws-cdk-lib';
import * as amplify from 'aws-cdk-lib/aws-amplify';
import * as apigwv2 from 'aws-cdk-lib/aws-apigatewayv2';
import { HttpJwtAuthorizer } from 'aws-cdk-lib/aws-apigatewayv2-authorizers';
import { HttpLambdaIntegration } from 'aws-cdk-lib/aws-apigatewayv2-integrations';
import * as budgets from 'aws-cdk-lib/aws-budgets';
import * as cognito from 'aws-cdk-lib/aws-cognito';
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as s3 from 'aws-cdk-lib/aws-s3';
import * as s3n from 'aws-cdk-lib/aws-s3-notifications';
import * as logs from 'aws-cdk-lib/aws-logs';
import { Construct } from 'constructs';
import { LOCAL_ORIGIN, StageConfig } from './config';

export interface AppStackProps extends StackProps {
  readonly cfg: StageConfig;
  readonly table: dynamodb.ITable;
  readonly bucketName: string;
  readonly bucketArn: string;
  readonly userPool: cognito.IUserPool;
  readonly userPoolClient: cognito.IUserPoolClient;
}

/** Presigned uploads land in inbox/<household>/<importId> (services/adapters/cloud_uploads.py). One prefix for everything. */
export const INBOX_PREFIX = 'inbox/';
/** Must equal OWNER_SUBS_PLACEHOLDER in services/config.py (asserted in infra/test): matches no user, real-data mode refuses it. */
export const OWNER_SUBS_PLACEHOLDER = 'unset-until-owner-user-exists';

const HTTP_METHODS: Record<string, apigwv2.HttpMethod> = {
  get: apigwv2.HttpMethod.GET,
  post: apigwv2.HttpMethod.POST,
  put: apigwv2.HttpMethod.PUT,
  patch: apigwv2.HttpMethod.PATCH,
  delete: apigwv2.HttpMethod.DELETE,
};

export function readOpenApiRoutes(file: string): { path: string; method: string }[] {
  const spec = JSON.parse(fs.readFileSync(file, 'utf-8')) as { paths: Record<string, Record<string, unknown>> };
  const routes: { path: string; method: string }[] = [];
  for (const [p, ops] of Object.entries(spec.paths)) {
    for (const method of Object.keys(ops)) {
      if (!(method in HTTP_METHODS)) throw new Error(`unsupported method ${method} on ${p}`);
      routes.push({ path: p, method });
    }
  }
  return routes;
}

const DYNAMO_RW = ['dynamodb:GetItem', 'dynamodb:Query', 'dynamodb:PutItem', 'dynamodb:DeleteItem', 'dynamodb:ConditionCheckItem'];
const DYNAMO_WRITE = ['dynamodb:PutItem', 'dynamodb:ConditionCheckItem'];

/** Lambdas, HTTP API, Amplify Hosting, Budgets. No VPC, no schedule, no secret (D6, D11). */
export class AppStack extends Stack {
  constructor(scope: Construct, id: string, props: AppStackProps) {
    super(scope, id, props);
    const { cfg, table } = props;
    const bucket = s3.Bucket.fromBucketAttributes(this, 'ImportBucket', {
      bucketName: props.bucketName,
      bucketArn: props.bucketArn,
    });

    // Deploy-time parameters: nothing personal in code. The owner sub exists only after the Cognito user is created;
    // until then the placeholder matches nobody and the Owner API answers 403 (fails closed).
    const ownerSubs = new CfnParameter(this, 'OwnerSubs', {
      type: 'String',
      default: OWNER_SUBS_PLACEHOLDER,
      description: 'Comma-separated Cognito sub values allowed to use the Owner API.',
    });
    const alertEmail = new CfnParameter(this, 'BudgetAlertEmail', {
      type: 'String',
      description: 'Email address for AWS Budgets alerts. Supply at deploy time only.',
      allowedPattern: '^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$',
    });

    const zip = (name: string): lambda.Code => {
      const file = path.join(cfg.lambdaDir, `${name}.zip`);
      if (!fs.existsSync(file)) throw new Error(`missing ${file}: run scripts/package_lambdas.sh first`);
      return lambda.Code.fromAsset(file);
    };
    const mk = (name: string, handler: string, opts: { memory: number; timeoutSec: number; env: Record<string, string>; concurrency?: number }) => {
      const logGroup = new logs.LogGroup(this, `${name}Logs`, {
        retention: logs.RetentionDays.TWO_WEEKS, // D9: 14 days
        removalPolicy: RemovalPolicy.DESTROY,
      });
      const role = new iam.Role(this, `${name}Role`, { assumedBy: new iam.ServicePrincipal('lambda.amazonaws.com') });
      logGroup.grantWrite(role); // CreateLogStream + PutLogEvents on this group only
      const fn = new lambda.Function(this, `${name}Fn`, {
        runtime: lambda.Runtime.PYTHON_3_12,
        architecture: lambda.Architecture.ARM_64,
        handler,
        code: zip(name.toLowerCase().replace('banksync', 'bank_sync')),
        memorySize: opts.memory,
        timeout: Duration.seconds(opts.timeoutSec),
        role,
        logGroup,
        reservedConcurrentExecutions: opts.concurrency,
        environment: { MOCK_MODE: String(cfg.mockMode), ...opts.env },
      });
      return { fn, role };
    };

    // --- Owner API: table read/write (no Scan). S3: presign (PutObject permission is what a presigned POST is signed
    // with), read the uploaded object for preview/commit, delete it once decided (D9). Only inbox/*. No secret access.
    const owner = mk('Owner', 'services.owner.lambda_handler.handler', {
      memory: 512,
      timeoutSec: 29,
      env: {
        TABLE_NAME: table.tableName,
        BUCKET_NAME: props.bucketName,
        OWNER_SUBS: ownerSubs.valueAsString,
        COGNITO_CLIENT_IDS: props.userPoolClient.userPoolClientId,
        COGNITO_ISSUER: `https://cognito-idp.${this.region}.amazonaws.com/${props.userPool.userPoolId}`,
      },
    });
    owner.role.addToPolicy(new iam.PolicyStatement({ actions: DYNAMO_RW, resources: [table.tableArn] }));
    owner.role.addToPolicy(new iam.PolicyStatement({
      actions: ['s3:PutObject', 's3:GetObject', 's3:DeleteObject'],
      resources: [`${props.bucketArn}/${INBOX_PREFIX}*`],
    }));

    // --- Ingest & Analytics: reads the inbox, writes the table. Reserved concurrency 1 (one import at a time).
    const ingest = mk('Ingest', 'services.ingest.handler.handler', {
      memory: 1024,
      timeoutSec: 300,
      concurrency: 1,
      env: { TABLE_NAME: table.tableName, BUCKET_NAME: props.bucketName },
    });
    ingest.role.addToPolicy(new iam.PolicyStatement({ actions: DYNAMO_RW, resources: [table.tableArn] }));
    ingest.role.addToPolicy(new iam.PolicyStatement({
      actions: ['s3:GetObject'], // preview only: it never writes or deletes; the owner's commit deletes, the 1-day lifecycle is the backstop (D9)
      resources: [`${props.bucketArn}/${INBOX_PREFIX}*`],
    }));
    bucket.addEventNotification(s3.EventType.OBJECT_CREATED, new s3n.LambdaDestination(ingest.fn), { prefix: INBOX_PREFIX });

    // --- Bank Sync: disabled. No trigger, no schedule, no secret permission, table write only.
    const bank = mk('BankSync', 'services.bank_sync.handler.handler', {
      memory: 256,
      timeoutSec: 60,
      env: { BANK_SYNC_ENABLED: 'false' },
    });
    bank.role.addToPolicy(new iam.PolicyStatement({ actions: DYNAMO_WRITE, resources: [table.tableArn] }));

    // --- HTTP API with JWT authorizer; routes come from the frozen OpenAPI file.
    const origins = [...(cfg.webOrigin ? [cfg.webOrigin] : []), ...(cfg.allowLocalhost ? [LOCAL_ORIGIN] : [])];
    const authorizer = new HttpJwtAuthorizer('Jwt', `https://cognito-idp.${this.region}.amazonaws.com/${props.userPool.userPoolId}`, {
      jwtAudience: [props.userPoolClient.userPoolClientId],
    });
    const api = new apigwv2.HttpApi(this, 'OwnerApi', {
      createDefaultStage: false,
      defaultAuthorizer: authorizer,
      corsPreflight: {
        allowOrigins: origins,
        allowMethods: [apigwv2.CorsHttpMethod.GET, apigwv2.CorsHttpMethod.POST, apigwv2.CorsHttpMethod.PUT,
          apigwv2.CorsHttpMethod.PATCH, apigwv2.CorsHttpMethod.OPTIONS],
        allowHeaders: ['authorization', 'content-type', 'idempotency-key', 'if-match'],
        maxAge: Duration.hours(1),
      },
    });
    new apigwv2.HttpStage(this, 'DefaultStage', {
      httpApi: api,
      stageName: '$default',
      autoDeploy: true,
      throttle: { rateLimit: 5, burstLimit: 10 }, // 02-Engineering, protection item 6
    });
    const integration = new HttpLambdaIntegration('OwnerIntegration', owner.fn);
    for (const r of readOpenApiRoutes(cfg.openApiPath)) {
      api.addRoutes({ path: r.path, methods: [HTTP_METHODS[r.method]], integration });
    }

    // --- Amplify Hosting: manual build upload, no repository connection, no auto build (D7).
    const web = new amplify.CfnApp(this, 'Web', {
      name: `finance-${cfg.stage}-web`,
      platform: 'WEB',
      customRules: [{
        source: '</^[^.]+$|\\.(?!(css|gif|ico|jpg|js|png|txt|svg|woff|woff2|ttf|map|json)$)([^.]+$)/>',
        target: '/index.html',
        status: '200',
      }],
      customHeaders: [
        'customHeaders:',
        '  - pattern: "**"',
        '    headers:',
        '      - { key: X-Content-Type-Options, value: nosniff }',
        '      - { key: Referrer-Policy, value: no-referrer }',
        '      - { key: X-Frame-Options, value: DENY }',
        '',
      ].join('\n'),
    });
    new amplify.CfnBranch(this, 'WebBranch', {
      appId: web.attrAppId,
      branchName: 'main',
      enableAutoBuild: false,
      enablePullRequestPreview: false,
      stage: cfg.isProd ? 'PRODUCTION' : 'DEVELOPMENT',
    });

    // --- AWS Budgets: the five alerts of 03-AWS (actual 3/5/10/15 USD, forecast 10 USD) on a 10 USD monthly budget.
    const notify = (type: 'ACTUAL' | 'FORECASTED', amount: number): budgets.CfnBudget.NotificationWithSubscribersProperty => ({
      notification: { notificationType: type, comparisonOperator: 'GREATER_THAN', thresholdType: 'ABSOLUTE_VALUE', threshold: amount },
      subscribers: [{ subscriptionType: 'EMAIL', address: alertEmail.valueAsString }],
    });
    new budgets.CfnBudget(this, 'MonthlyBudget', {
      budget: {
        budgetName: `finance-${cfg.stage}-monthly`,
        budgetType: 'COST',
        timeUnit: 'MONTHLY',
        budgetLimit: { amount: 10, unit: 'USD' },
      },
      notificationsWithSubscribers: [notify('ACTUAL', 3), notify('ACTUAL', 5), notify('ACTUAL', 10), notify('ACTUAL', 15), notify('FORECASTED', 10)],
    });

    new CfnOutput(this, 'ApiUrl', { value: api.apiEndpoint });
    new CfnOutput(this, 'AmplifyAppId', { value: web.attrAppId });

    // Findings acknowledged with a written reason (cdk-nag, AwsSolutions pack).
    Validations.of(this).acknowledge({
      id: 'AwsSolutions-IAM5',
      reason: 'Object-level S3 access is scoped to one key prefix (inbox/*) of one bucket; the S3 notification handler needs s3:PutBucketNotification on * because the API has no resource-level scoping.',
    });
    Validations.of(this).acknowledge({
      id: 'AwsSolutions-IAM4',
      reason: 'Only the CDK-managed S3-notification handler role uses AWSLambdaBasicExecutionRole; the three application functions use their own inline-scoped roles (asserted in infra/test).',
    });
    Validations.of(this).acknowledge({
      id: 'AwsSolutions-L1',
      reason: 'Python 3.12 is pinned deliberately to match the packaged wheels (scripts/package_lambdas.sh); the S3 notification handler runtime is managed by CDK.',
    });
    Validations.of(this).acknowledge({
      id: 'AwsSolutions-APIG1',
      reason: 'No access logs: the 02-Engineering log policy forbids request data in logs; Lambda logs carry operation id, status and timing only.',
    });
  }
}
