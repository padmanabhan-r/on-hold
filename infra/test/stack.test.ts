// The synthesized stack holds what tasks 17 and 18 ask for, on one small EC2
// instance inside the account's free credits. `pnpm test` in infra/.
import { App } from 'aws-cdk-lib';
import { Match, Template } from 'aws-cdk-lib/assertions';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  CONFIG_PATH,
  DEPLOY_PATH,
  INSTANCE_TYPE,
  KEYS_PATH,
  OnHoldStack,
  REQUIRED_KEYS,
  SECRET_KEYS,
  startScript,
  TABLE_CAPACITY,
} from '../lib/on-hold-stack.ts';

const stack = new OnHoldStack(new App(), 'Test', {
  env: { region: 'us-east-1' },
  domain: 'call.example.com',
  amiId: 'ami-0123456789abcdef0',
  availabilityZone: 'us-east-1a',
  dailyTwilioLimitUsd: '1.00',
  serviceMinutesPerDay: '60',
  repoRoot: fileURLToPath(new URL('../../', import.meta.url)),
});
const template = Template.fromStack(stack);
const json = JSON.stringify(template.toJSON());

const configParams = (): Record<string, unknown> =>
  Object.fromEntries(
    Object.values(template.findResources('AWS::SSM::Parameter'))
      .map((r) => (r as { Properties: { Name: string; Value: unknown } }).Properties)
      .filter((p) => p.Name.startsWith(CONFIG_PATH))
      .map((p) => [p.Name.slice(CONFIG_PATH.length), p.Value]),
  );

test('one t4g.micro instance in us-east-1, on the pinned image, never billed past its CPU baseline', () => {
  assert.equal(stack.region, 'us-east-1');
  assert.equal(INSTANCE_TYPE, 't4g.micro');
  template.resourceCountIs('AWS::EC2::Instance', 1);

  template.hasResourceProperties('AWS::EC2::Instance', {
    InstanceType: 't4g.micro',
    ImageId: 'ami-0123456789abcdef0',
    AvailabilityZone: 'us-east-1a',
    CreditSpecification: { CPUCredits: 'standard' },
    BlockDeviceMappings: [{ DeviceName: '/dev/xvda', Ebs: { VolumeSize: 8, VolumeType: 'gp3', Encrypted: true } }],
  });
});

test('nothing that bills by the hour beyond the instance and its address: no load balancer, NAT gateway, Fargate or Secrets Manager', () => {
  for (const type of [
    'AWS::ElasticLoadBalancingV2::LoadBalancer',
    'AWS::EC2::NatGateway',
    'AWS::ECS::Service',
    'AWS::ECS::Cluster',
    'AWS::SecretsManager::Secret',
    'AWS::CertificateManager::Certificate',
  ]) {
    template.resourceCountIs(type, 0);
  }
  assert.ok(!json.includes('secretsmanager:'), 'a Secrets Manager permission');
});

test('only HTTP and HTTPS come in: no SSH', () => {
  const groups = Object.values(template.findResources('AWS::EC2::SecurityGroup')) as {
    Properties: { SecurityGroupIngress?: { FromPort: number; ToPort: number; IpProtocol: string; CidrIp: string }[] };
  }[];
  const ingress = groups.flatMap((g) => g.Properties.SecurityGroupIngress ?? []);
  assert.deepEqual(ingress.map((r) => [r.IpProtocol, r.FromPort, r.ToPort, r.CidrIp]).sort(), [
    ['tcp', 443, 443, '0.0.0.0/0'],
    ['tcp', 80, 80, '0.0.0.0/0'],
  ]);
  template.resourceCountIs('AWS::EC2::SecurityGroupIngress', 0);
});

test('IMDSv2 only, with two hops so the server container can reach the instance role', () => {
  template.hasResourceProperties('AWS::EC2::Instance', { MetadataOptions: { HttpTokens: 'required', HttpPutResponseHopLimit: 2 } });
});

test('an Elastic IP on the instance, so the one DNS record never changes', () => {
  template.resourceCountIs('AWS::EC2::EIP', 1);
  template.resourceCountIs('AWS::EC2::EIPAssociation', 1);
  template.hasOutput('ElasticIp', {});
});

test('four DynamoDB tables inside the always-free 25 read and 25 write units, TTL on the counters and the call records', () => {
  template.resourceCountIs('AWS::DynamoDB::Table', 4);
  const tables = Object.values(template.findResources('AWS::DynamoDB::Table')) as {
    Properties: { ProvisionedThroughput?: { ReadCapacityUnits: number; WriteCapacityUnits: number }; TimeToLiveSpecification?: { Enabled: boolean } };
  }[];
  const read = tables.reduce((s, t) => s + (t.Properties.ProvisionedThroughput?.ReadCapacityUnits ?? 999), 0);
  const write = tables.reduce((s, t) => s + (t.Properties.ProvisionedThroughput?.WriteCapacityUnits ?? 999), 0);
  assert.ok(read <= 25 && write <= 25, `${read} read and ${write} write units`);
  assert.equal(Object.keys(TABLE_CAPACITY).length, 4);
  assert.equal(tables.filter((t) => t.Properties.TimeToLiveSpecification?.Enabled === true).length, 2);
});

test('the server may scan, read and write the menu and call tables, as it does', () => {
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

test('the keys stay in Parameter Store: the stack writes only plain settings, and the role reads only the three On Hold paths', () => {
  const config = configParams();
  for (const key of SECRET_KEYS) assert.ok(!(key in config), `${key} is written as a plain setting`);
  assert.equal(config.TRUSTED_PROXY, 'proxy');
  assert.equal(config.LISTEN_HOST, '0.0.0.0');
  assert.equal(config.PUBLIC_BASE_URL, 'https://call.example.com');
  const statements = (Object.values(template.findResources('AWS::IAM::Policy')) as {
    Properties: { PolicyDocument: { Statement: { Action: string | string[]; Resource: unknown }[] } };
  }[]).flatMap((p) => p.Properties.PolicyDocument.Statement);
  const ssmRead = statements.find((st) => JSON.stringify(st.Action).includes('ssm:GetParametersByPath'));
  assert.ok(ssmRead !== undefined);
  const resources = JSON.stringify(ssmRead.Resource);
  for (const path of [KEYS_PATH, CONFIG_PATH, DEPLOY_PATH]) assert.ok(resources.includes(`parameter${path.replace(/\/$/, '')}`), path);
  assert.ok(!resources.includes('parameter/*'), 'every parameter in the account');
});

test("the deployed server is never part of the Real_Call_Run's spend gate", () => {
  assert.ok(!('REAL_CALL_RUN' in configParams()), 'REAL_CALL_RUN is set on the deployed server');
  assert.ok(!json.includes('REAL_CALL_RUN'));
});

test('the image to run and the domain are parameters, so the user data holds no reference and never changes between deploys', () => {
  template.hasResourceProperties('AWS::SSM::Parameter', { Name: `${DEPLOY_PATH}server-image` });
  template.hasResourceProperties('AWS::SSM::Parameter', { Name: `${DEPLOY_PATH}domain`, Value: 'call.example.com' });
  const instance = Object.values(template.findResources('AWS::EC2::Instance'))[0] as { Properties: { UserData: unknown } };
  const userData = JSON.stringify(instance.Properties.UserData);
  assert.ok(!userData.includes('"Ref"') && !userData.includes('Fn::GetAtt') && !userData.includes('Fn::Join'), 'the user data holds a reference');
});

test("Caddy refuses the server's internal paths, keeps its certificates on a volume, and the start script prints no value", () => {
  const script = startScript('us-east-1');
  assert.match(script, /@internal path \/internal\/\*/);
  assert.match(script, /respond @internal 404/);
  assert.match(script, /-v caddy_data:\/data/);
  assert.match(script, /--env-file "\$DIR\/server\.env"/);
  assert.match(script, /os\.open\(path, os\.O_WRONLY \| os\.O_CREAT \| os\.O_TRUNC, 0o600\)/);
  assert.ok(!/echo .*\$(IMAGE|DOMAIN|LOG_GROUP)/.test(script), 'the script echoes a value');
  assert.ok(!/set -x/.test(script));
});

test('every variable the server requires is either a key in Parameter Store or a setting the stack writes', () => {
  const source = readFileSync(new URL('../../apps/server/src/config.ts', import.meta.url), 'utf8');
  const body = source.slice(source.indexOf('export function loadServerConfig'));
  const required = [...(body.slice(0, body.indexOf('],')).matchAll(/'([A-Z_]+)'/g))].map((m) => m[1]);
  assert.ok(required.length >= 10, 'the required list was not found');
  const config = configParams();
  for (const name of required) assert.ok((REQUIRED_KEYS as readonly string[]).includes(name ?? '') || name! in config, `${name} is never set`);
});

test('logs mask phone numbers', () => {
  template.hasResourceProperties('AWS::Logs::LogGroup', { DataProtectionPolicy: Match.objectLike({ Name: 'mask-phone-numbers' }) });
});
