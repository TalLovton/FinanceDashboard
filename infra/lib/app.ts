import { App, Validations } from 'aws-cdk-lib';
import { AwsSolutionsChecks } from 'cdk-nag';
import { AppStack } from './app-stack';
import { buildStageConfig, REGION, StageInput } from './config';
import { CoreStack } from './core-stack';

export interface BuiltApp {
  readonly app: App;
  readonly core: CoreStack;
  readonly appStack: AppStack;
}

/** Env-agnostic: only the region is fixed, there is no account id, so synth needs no credentials. */
export function buildApp(input: StageInput, opts: { app?: App; outdir?: string; nag?: boolean } = {}): BuiltApp {
  const cfg = buildStageConfig(input);
  const app = opts.app ?? new App({ outdir: opts.outdir });
  const env = { region: REGION };
  const core = new CoreStack(app, cfg.coreStackName, { env, cfg });
  const appStack = new AppStack(app, cfg.appStackName, {
    env,
    cfg,
    table: core.table,
    bucketName: core.bucket.bucketName,
    bucketArn: core.bucket.bucketArn,
    userPool: core.userPool,
    userPoolClient: core.userPoolClient,
  });
  if (opts.nag !== false) Validations.of(app).addPlugins(new AwsSolutionsChecks(app));
  return { app, core, appStack };
}
