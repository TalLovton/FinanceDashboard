import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { Template } from 'aws-cdk-lib/assertions';
import { buildApp, BuiltApp } from '../lib/app';

/** Stub zips: synth only needs the files to exist (the real ones come from scripts/package_lambdas.sh). */
export function stubLambdaDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'finance-lambda-stub-'));
  for (const n of ['owner', 'ingest', 'bank_sync']) fs.writeFileSync(path.join(dir, `${n}.zip`), `stub-${n}`);
  return dir;
}

export const DEV = { stage: 'dev', webOrigin: 'https://dev.example.com' };
export const PROD = { stage: 'prod', mockMode: 'false', fixtures: 'false', webOrigin: 'https://app.example.com' };

export interface Built extends BuiltApp {
  readonly outdir: string;
  readonly core: BuiltApp['core'];
  readonly coreT: Template;
  readonly appT: Template;
}

export function build(input: Record<string, unknown>, nag = true): Built {
  const outdir = fs.mkdtempSync(path.join(os.tmpdir(), 'finance-cdk-out-'));
  const built = buildApp({ lambdaDir: stubLambdaDir(), ...input }, { outdir, nag });
  return {
    ...built,
    outdir,
    coreT: Template.fromStack(built.core),
    appT: Template.fromStack(built.appStack),
  };
}

type Statement = { Effect: string; Action: string | string[]; Resource: unknown };

/** All policy statements per role logical-id prefix (Owner, Ingest, BankSync, ...). */
export function statementsByRole(t: Template): Record<string, Statement[]> {
  const out: Record<string, Statement[]> = {};
  for (const res of Object.values(t.findResources('AWS::IAM::Policy'))) {
    const props = res.Properties as { PolicyDocument: { Statement: Statement[] }; Roles: { Ref: string }[] };
    for (const role of props.Roles) {
      (out[role.Ref] ??= []).push(...props.PolicyDocument.Statement);
    }
  }
  return out;
}

export function actionsOf(statements: Statement[]): string[] {
  return statements.flatMap((s) => (Array.isArray(s.Action) ? s.Action : [s.Action]));
}
