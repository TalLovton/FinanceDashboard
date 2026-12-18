import { App } from 'aws-cdk-lib';
import { buildApp } from '../lib/app';

// One App only: context (-c key=value) is read from it, and it is the app that gets synthesized.
const app = new App();
const get = (k: string): unknown => app.node.tryGetContext(k);
buildApp({
  stage: get('stage'),
  mockMode: get('mockMode'),
  fixtures: get('fixtures'),
  webOrigin: get('webOrigin'),
  cognitoDomainPrefix: get('cognitoDomainPrefix'),
  bankSecret: get('bankSecret'),
  lambdaDir: get('lambdaDir'),
}, { app });
app.synth();
