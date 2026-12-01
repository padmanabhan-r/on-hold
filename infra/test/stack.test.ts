// The synthesized stack holds what task 17 asks for. `pnpm test` in infra/.
import { App } from 'aws-cdk-lib';
import { Match, Template } from 'aws-cdk-lib/assertions';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { IDLE_TIMEOUT_S, OnHoldStack, SECRET_KEYS } from '../lib/on-hold-stack.ts';

const stack = new OnHoldStack(new App(), 'Test', {
  env: { region: 'us-east-1' },
  domain: 'call.example.com',
  secretName: 'on-hold/server',
  dailyTwilioLimitUsd: '1.00',
  serviceMinutesPerDay: '60',
  repoRoot: fileURLToPath(new URL('../../', import.meta.url)),
});
const template = Template.fromStack(stack);

test('one always-on Fargate task in us-east-1', () => {
  assert.equal(stack.region, 'us-east-1');
  template.resourceCountIs('AWS::ECS::Service', 1);
  template.hasResourceProperties('AWS::ECS::Service', { DesiredCount: 1, LaunchType: 'FARGATE' });
});

test("the load balancer's idle timeout is above the 45-minute call cap", () => {
  assert.ok(IDLE_TIMEOUT_S > 2700 && IDLE_TIMEOUT_S <= 4000);
  template.hasResourceProperties('AWS::ElasticLoadBalancingV2::LoadBalancer', {
    LoadBalancerAttributes: Match.arrayWith([{ Key: 'idle_timeout.timeout_seconds', Value: String(IDLE_TIMEOUT_S) }]),
  });
});

test('DynamoDB tables, with TTL on the counters and the call records', () => {
  template.resourceCountIs('AWS::DynamoDB::Table', 4);
  const withTtl = Object.values(template.findResources('AWS::DynamoDB::Table')).filter(
    (t) => (t as { Properties: { TimeToLiveSpecification?: { Enabled: boolean } } }).Properties.TimeToLiveSpecification?.Enabled === true,
  );
  assert.equal(withTtl.length, 2);
});

test('the keys come from Secrets Manager, never from plain environment values', () => {
  const task = Object.values(template.findResources('AWS::ECS::TaskDefinition'))[0] as {
    Properties: { ContainerDefinitions: { Environment: { Name: string }[]; Secrets: { Name: string }[] }[] };
  };
  const container = task.Properties.ContainerDefinitions[0];
  assert.ok(container !== undefined);
  assert.deepEqual(container.Secrets.map((s) => s.Name).sort(), [...SECRET_KEYS].sort());
  for (const env of container.Environment) assert.ok(!(SECRET_KEYS as readonly string[]).includes(env.Name), `${env.Name} is a plain value`);
});

test('the task may scan, read and write the menu and call tables, as the server does', () => {
  const policies = Object.values(template.findResources('AWS::IAM::Policy')) as {
    Properties: { PolicyDocument: { Statement: { Action: string | string[]; Resource: unknown }[] } };
  }[];
  const tables = template.findResources('AWS::DynamoDB::Table');
  for (const logicalId of ['Menus', 'Calls']) {
    const id = Object.keys(tables).find((k) => k.startsWith(logicalId));
    assert.ok(id !== undefined, `no ${logicalId} table`);
    const granted = policies
      .flatMap((p) => p.Properties.PolicyDocument.Statement)
      .filter((st) => JSON.stringify(st.Resource).includes(id))
      .flatMap((st) => (Array.isArray(st.Action) ? st.Action : [st.Action]));
    for (const action of ['dynamodb:Scan', 'dynamodb:GetItem', 'dynamodb:PutItem', 'dynamodb:UpdateItem']) {
      assert.ok(granted.includes(action), `${action} on ${logicalId}`);
    }
  }
});

test("the deployed server is never part of the Real_Call_Run's spend gate", () => {
  const task = Object.values(template.findResources('AWS::ECS::TaskDefinition'))[0] as {
    Properties: { ContainerDefinitions: { Environment: { Name: string }[]; Secrets: { Name: string }[] }[] };
  };
  const container = task.Properties.ContainerDefinitions[0];
  assert.ok(container !== undefined);
  const names = [...container.Environment.map((e) => e.Name), ...container.Secrets.map((s) => s.Name)];
  assert.ok(!names.includes('REAL_CALL_RUN'), 'REAL_CALL_RUN is set on the deployed server');
});

test('an ACM certificate for the subdomain, validated by DNS', () => {
  template.hasResourceProperties('AWS::CertificateManager::Certificate', { DomainName: 'call.example.com', ValidationMethod: 'DNS' });
  template.hasResourceProperties('AWS::ElasticLoadBalancingV2::Listener', { Port: 443, Protocol: 'HTTPS' });
});

test('logs mask phone numbers', () => {
  template.hasResourceProperties('AWS::Logs::LogGroup', { DataProtectionPolicy: Match.objectLike({ Name: 'mask-phone-numbers' }) });
});
