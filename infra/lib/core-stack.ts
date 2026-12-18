import { Duration, RemovalPolicy, Stack, StackProps, CfnOutput, Validations } from 'aws-cdk-lib';
import * as cognito from 'aws-cdk-lib/aws-cognito';
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import * as s3 from 'aws-cdk-lib/aws-s3';
import { Construct } from 'constructs';
import { LOCAL_ORIGIN, StageConfig } from './config';

export interface CoreStackProps extends StackProps {
  readonly cfg: StageConfig;
}

/** Stateful resources: table, import bucket, Cognito. RETAIN in prod; DESTROY only in dev. */
export class CoreStack extends Stack {
  readonly table: dynamodb.Table;
  readonly bucket: s3.Bucket;
  readonly userPool: cognito.UserPool;
  readonly userPoolClient: cognito.UserPoolClient;

  constructor(scope: Construct, id: string, props: CoreStackProps) {
    super(scope, id, props);
    const { cfg } = props;
    const removal = cfg.isProd ? RemovalPolicy.RETAIN : RemovalPolicy.DESTROY;

    // Key map: docs/contracts/dynamodb-keys.md; mirrors create_table() in services/adapters/dynamo_table.py.
    // Encryption: AWS-owned key (no per-request or monthly key cost); data is encrypted at rest.
    this.table = new dynamodb.Table(this, 'Table', {
      partitionKey: { name: 'pk', type: dynamodb.AttributeType.STRING },
      sortKey: { name: 'sk', type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      timeToLiveAttribute: 'expiresAt',
      encryption: dynamodb.TableEncryption.DEFAULT,
      // PITR 35 days in prod (D9); off in dev because it bills per GB-month of table size and dev holds demo data only.
      pointInTimeRecoverySpecification: cfg.pitr
        ? { pointInTimeRecoveryEnabled: true, recoveryPeriodInDays: 35 }
        : { pointInTimeRecoveryEnabled: false },
      deletionProtection: cfg.isProd,
      removalPolicy: removal,
    });

    // Temporary import files only (D9): private, encrypted, TLS only, expire after 1 day, no versions.
    this.bucket = new s3.Bucket(this, 'ImportBucket', {
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      encryption: s3.BucketEncryption.S3_MANAGED,
      enforceSSL: true,
      versioned: false,
      objectOwnership: s3.ObjectOwnership.BUCKET_OWNER_ENFORCED,
      lifecycleRules: [
        {
          id: 'expire-after-1-day',
          enabled: true,
          expiration: Duration.days(1),
          abortIncompleteMultipartUploadAfter: Duration.days(1),
        },
      ],
      // Browser upload with a presigned POST needs CORS on the bucket: exact origins only, POST only.
      cors: [{
        allowedMethods: [s3.HttpMethods.POST],
        allowedOrigins: [...(cfg.webOrigin ? [cfg.webOrigin] : []), ...(cfg.allowLocalhost ? [LOCAL_ORIGIN] : [])],
        allowedHeaders: ['*'],
        maxAge: 3600,
      }],
      removalPolicy: removal, // no autoDeleteObjects: it would add a custom-resource Lambda; lifecycle empties the bucket
    });

    this.userPool = new cognito.UserPool(this, 'UserPool', {
      selfSignUpEnabled: false, // invitation only (02: הגנות)
      signInAliases: { email: true },
      mfa: cognito.Mfa.REQUIRED,
      mfaSecondFactor: { otp: true, sms: false }, // TOTP only: no SMS (cost and security)
      passwordPolicy: {
        minLength: 14,
        requireLowercase: true,
        requireUppercase: true,
        requireDigits: true,
        requireSymbols: true,
        tempPasswordValidity: Duration.days(1),
      },
      accountRecovery: cognito.AccountRecovery.EMAIL_ONLY,
      featurePlan: cognito.FeaturePlan.LITE, // no paid advanced-security features
      removalPolicy: removal,
      deletionProtection: cfg.isProd,
    });

    const callbackUrls: string[] = [];
    if (cfg.webOrigin) callbackUrls.push(`${cfg.webOrigin}/`);
    if (cfg.allowLocalhost) callbackUrls.push(`${LOCAL_ORIGIN}/`);
    // Public SPA client: no client secret, authorization code + PKCE. Short-lived access and id tokens.
    this.userPoolClient = this.userPool.addClient('WebClient', {
      generateSecret: false,
      authFlows: { userSrp: true },
      oAuth: {
        flows: { authorizationCodeGrant: true },
        scopes: [cognito.OAuthScope.OPENID, cognito.OAuthScope.EMAIL],
        callbackUrls,
        logoutUrls: callbackUrls,
      },
      accessTokenValidity: Duration.minutes(15),
      idTokenValidity: Duration.minutes(15),
      refreshTokenValidity: Duration.days(1),
      enableTokenRevocation: true,
      preventUserExistenceErrors: true,
    });

    if (cfg.cognitoDomainPrefix) {
      // Cognito-provided domain only: no custom domain, no certificate.
      this.userPool.addDomain('HostedUi', { cognitoDomain: { domainPrefix: cfg.cognitoDomainPrefix } });
    }

    // Findings acknowledged with a written reason (cdk-nag, AwsSolutions pack).
    Validations.of(this.bucket).acknowledge({
      id: 'AwsSolutions-S1',
      reason: 'Temporary import files that expire after 1 day; a separate access-log bucket would add a stateful resource and cost, and the 02-Engineering log policy keeps request detail out of logs.',
    });
    Validations.of(this.userPool).acknowledge({
      id: 'AwsSolutions-COG8',
      reason: 'Cognito Plus feature plan is a paid tier. One invited owner, required TOTP MFA and no self sign-up cover the threat model within the $5/month target.',
    });
    if (!cfg.pitr) {
      Validations.of(this.table).acknowledge({
        id: 'AwsSolutions-DDB3',
        reason: 'Dev only: PITR bills per GB-month and dev holds synthetic data (D7). Prod enables PITR for 35 days (D9).',
      });
    }

    new CfnOutput(this, 'UserPoolId', { value: this.userPool.userPoolId });
    new CfnOutput(this, 'UserPoolClientId', { value: this.userPoolClient.userPoolClientId });
    new CfnOutput(this, 'UserPoolIssuer', { value: this.userPool.userPoolProviderUrl });
  }
}
