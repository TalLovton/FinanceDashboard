import * as path from 'path';

/** Single region value (open item: confirm with the bank before real data). No account id anywhere (D11). */
export const REGION = 'eu-central-1';
export const LOCAL_ORIGIN = 'http://localhost:5173';

export type Stage = 'dev' | 'prod';

export interface StageConfig {
  readonly stage: Stage;
  readonly isProd: boolean;
  readonly coreStackName: string;
  readonly appStackName: string;
  /** Mock mode: Lambdas read sources and as-of date from the synthetic fixture manifest (services/runtime.py). */
  readonly mockMode: boolean;
  /** Synthetic fixtures are shipped inside the Lambda zips. */
  readonly fixtures: boolean;
  /** Point-in-time recovery, 35 days (D9). Off in dev to save cost. */
  readonly pitr: boolean;
  /** Exact HTTPS origin of the Amplify site; unknown until the first deploy, then set via -c webOrigin=... */
  readonly webOrigin?: string;
  /** Optional Cognito hosted-UI domain prefix (the prefix is not secret, but must be globally unique). */
  readonly cognitoDomainPrefix?: string;
  /** Allow http://localhost:5173 in CORS and in the app client callbacks: dev only. */
  readonly allowLocalhost: boolean;
  /** Secrets Manager secret for the bank: no secret in v1. Placeholder flag, must stay false. */
  readonly bankSecret: boolean;
  readonly lambdaDir: string;
  readonly openApiPath: string;
}

export interface StageInput {
  stage?: unknown;
  mockMode?: unknown;
  fixtures?: unknown;
  webOrigin?: unknown;
  cognitoDomainPrefix?: unknown;
  bankSecret?: unknown;
  lambdaDir?: unknown;
}

const REPO_ROOT = path.resolve(__dirname, '..', '..');

function flag(value: unknown, name: string, fallback: boolean): boolean {
  if (value === undefined || value === null || value === '') return fallback;
  if (value === true || value === 'true') return true;
  if (value === false || value === 'false') return false;
  throw new Error(`context ${name} must be true or false`);
}

function text(value: unknown, name: string): string | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  if (typeof value !== 'string') throw new Error(`context ${name} must be a string`);
  return value;
}

function checkOrigin(origin: string): string {
  let url: URL;
  try {
    url = new URL(origin);
  } catch {
    throw new Error('webOrigin must be an absolute URL');
  }
  if (url.protocol !== 'https:' || origin.includes('*') || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('webOrigin must be an exact https origin with no wildcard and no path');
  }
  return url.origin;
}

/** Builds the stage configuration. Prod refuses mock mode, fixtures and localhost (D7, 03-AWS). */
export function buildStageConfig(input: StageInput): StageConfig {
  const stage = input.stage === undefined || input.stage === '' ? 'dev' : input.stage;
  if (stage !== 'dev' && stage !== 'prod') throw new Error('context stage must be dev or prod');
  const isProd = stage === 'prod';
  const mockMode = flag(input.mockMode, 'mockMode', true); // mock mode stays on by default (CLAUDE.md)
  const fixtures = flag(input.fixtures, 'fixtures', true);
  const bankSecret = flag(input.bankSecret, 'bankSecret', false);
  if (bankSecret) throw new Error('bankSecret is not available in v1 (no Secrets Manager secret, D6)');
  const webOriginRaw = text(input.webOrigin, 'webOrigin');
  const webOrigin = webOriginRaw === undefined ? undefined : checkOrigin(webOriginRaw);
  if (isProd) {
    if (mockMode) throw new Error('prod synth refused: mockMode must be false');
    if (fixtures) throw new Error('prod synth refused: fixtures must be false');
    if (webOrigin === undefined) throw new Error('prod synth refused: webOrigin (exact https origin) is required');
  }
  const cap = isProd ? 'Prod' : 'Dev';
  // Zips with fixtures (scripts/package_lambdas.sh) for mock mode; without them (--no-fixtures) for real-data mode.
  const lambdaDir = text(input.lambdaDir, 'lambdaDir') ?? path.join(REPO_ROOT, 'build', fixtures ? 'lambda' : 'lambda-prod');
  return {
    stage,
    isProd,
    coreStackName: `Finance${cap}Core`,
    appStackName: `Finance${cap}App`,
    mockMode,
    fixtures,
    pitr: isProd,
    webOrigin,
    cognitoDomainPrefix: text(input.cognitoDomainPrefix, 'cognitoDomainPrefix'),
    allowLocalhost: !isProd,
    bankSecret,
    lambdaDir,
    openApiPath: path.join(REPO_ROOT, 'docs', 'contracts', 'owner-api.openapi.json'),
  };
}
