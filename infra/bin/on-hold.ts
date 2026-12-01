// The CDK app: `pnpm synth` (or `npx cdk synth`) in infra/. Settings come
// from cdk.json's context, and can be overridden: `-c domain=call.example.com`.
import { App } from 'aws-cdk-lib';
import { fileURLToPath } from 'node:url';
import { OnHoldStack } from '../lib/on-hold-stack.ts';

const app = new App();
const context = (key: string): string => {
  const value: unknown = app.node.tryGetContext(key);
  if (typeof value !== 'string' || value === '') throw new Error(`cdk.json context "${key}" is missing`);
  return value;
};

new OnHoldStack(app, 'OnHold', {
  // us-east-1, next to Twilio's US1 region (tech.md).
  env: { region: 'us-east-1', ...(process.env.CDK_DEFAULT_ACCOUNT === undefined ? {} : { account: process.env.CDK_DEFAULT_ACCOUNT }) },
  domain: context('domain'),
  amiId: context('amiId'),
  availabilityZone: context('availabilityZone'),
  dailyTwilioLimitUsd: context('dailyTwilioLimitUsd'),
  serviceMinutesPerDay: context('serviceMinutesPerDay'),
  repoRoot: fileURLToPath(new URL('../../', import.meta.url)),
  description: 'On Hold: the call server on one small EC2 instance with Caddy, DynamoDB and Parameter Store.',
});
