// The call server on AWS (tech.md, "Hosting"; call-engine tasks 17 and 18):
// one small always-on EC2 instance in us-east-1, sized to run on the
// account's free credits.
//
// - One t4g.micro (ARM64, Amazon Linux 2023) in a public subnet with an
//   Elastic IP, so the domain's one DNS record never changes. No NAT gateway
//   and no load balancer: Caddy on the instance terminates HTTPS with a
//   Let's Encrypt certificate and proxies HTTP and WebSockets to the server's
//   container on a private Docker network. A call's WebSockets live in one
//   process for up to the 45-minute Call_Length_Cap, and Caddy keeps a
//   proxied WebSocket open for as long as both ends do.
// - Only ports 80 and 443 are open. There is no SSH: the owner reaches the
//   instance through SSM Session Manager, and deploys through SSM Run Command.
// - The keys are SecureString parameters under /on-hold/server/ (Parameter
//   Store's free standard tier), put there by infra/scripts/put-params.ts. The
//   server's other settings, the image to run and the domain are plain
//   parameters this stack writes under /on-hold/config/ and /on-hold/deploy/.
//   The instance's start script reads them all at every start, so its user
//   data never changes between deploys: a deploy never replaces the
//   instance, and Caddy's certificate, kept on a Docker volume, is never
//   issued again.
// - DynamoDB with provisioned capacity inside the always-free 25 read and 25
//   write units in all. Cap counters and transcripts expire by TTL (safety.md).
// - Logs: the server masks every phone number itself; the log group's data
//   protection policy masks US numbers again as a second guard.
//   https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/mask-sensitive-log-data.html
import { CfnOutput, RemovalPolicy, Stack, type StackProps } from 'aws-cdk-lib';
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import * as ec2 from 'aws-cdk-lib/aws-ec2';
import * as ecrAssets from 'aws-cdk-lib/aws-ecr-assets';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as logs from 'aws-cdk-lib/aws-logs';
import * as ssm from 'aws-cdk-lib/aws-ssm';
import type { Construct } from 'constructs';

export const SERVER_PORT = 8787;
export const VOICE_ID = '6WwXjDDEMyNmFG95zycZ';
export const INSTANCE_TYPE = 't4g.micro';

// Parameter Store paths. The keys are SecureStrings the owner puts; the rest this stack writes.
export const KEYS_PATH = '/on-hold/server/';
export const CONFIG_PATH = '/on-hold/config/';
export const DEPLOY_PATH = '/on-hold/deploy/';

// The keys the deployed server reads (apps/server/src/config.ts), each a
// SecureString at KEYS_PATH + name. The first eight are required; the rest
// turn on sign-in, the reviewer's and owner's accounts and the company list.
export const REQUIRED_KEYS = [
  'TWILIO_ACCOUNT_SID',
  'TWILIO_AUTH_TOKEN',
  'TWILIO_API_KEY_SID',
  'TWILIO_API_KEY_SECRET',
  'ASSISTANT_PHONE_NUMBER',
  'DEMO_HELPLINE_PHONE_NUMBER',
  'ELEVENLABS_API_KEY',
  'ANTHROPIC_API_KEY',
] as const;
export const OPTIONAL_KEYS = [
  'SESSION_SECRET',
  'TWILIO_VERIFY_SERVICE_SID',
  'REVIEWER_PHONE_NUMBER',
  'REVIEWER_CODE',
  'OWNER_PHONE_NUMBER',
  'COMPANY_LIST',
] as const;
export const SECRET_KEYS = [...REQUIRED_KEYS, ...OPTIONAL_KEYS] as const;

// Provisioned capacity per table, 24 read and 24 write units in all: inside
// DynamoDB's always-free 25 of each per region. The counters take the most writes.
export const TABLE_CAPACITY = {
  Counters: { read: 8, write: 8 },
  Accounts: { read: 4, write: 4 },
  Menus: { read: 6, write: 6 },
  Calls: { read: 6, write: 6 },
} as const;

export interface OnHoldStackProps extends StackProps {
  readonly domain: string; // the subdomain the server answers on, e.g. call.example.com
  readonly amiId: string; // Amazon Linux 2023 for ARM64, pinned so a deploy never replaces the instance
  readonly availabilityZone: string; // one that offers the instance type (not every us-east-1 zone does)
  readonly dailyTwilioLimitUsd: string;
  readonly serviceMinutesPerDay: string;
  readonly repoRoot: string; // the Docker build context
}

// The start script the instance runs at every boot and on every deploy
// (infra/scripts/update-server.ts). It prints no value it reads.
export function startScript(region: string): string {
  return `#!/bin/bash
# Starts the On Hold server and Caddy from Parameter Store. Prints no value it reads.
set -euo pipefail
REGION=${region}
DIR=/opt/on-hold
umask 077
mkdir -p "$DIR"
param() { aws ssm get-parameter --region "$REGION" --name "$1" --query Parameter.Value --output text; }
IMAGE=$(param ${DEPLOY_PATH}server-image)
DOMAIN=$(param ${DEPLOY_PATH}domain)
LOG_GROUP=$(param ${DEPLOY_PATH}log-group)
# The server's settings and keys, one NAME=value line each, readable by root only.
python3 - "$DIR/server.env" "$REGION" <<'PY'
import json, os, subprocess, sys
path, region = sys.argv[1], sys.argv[2]
lines = []
for prefix in ('${CONFIG_PATH}', '${KEYS_PATH}'):
    out = subprocess.check_output(['aws', 'ssm', 'get-parameters-by-path', '--region', region, '--path', prefix,
                                   '--recursive', '--with-decryption', '--output', 'json'])
    for p in json.loads(out)['Parameters']:
        name = p['Name'].rsplit('/', 1)[1]
        if '\\n' in p['Value']:
            sys.exit(f'{name} spans more than one line')
        lines.append(f"{name}={p['Value']}")
fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
os.write(fd, ('\\n'.join(lines) + '\\n').encode())
os.close(fd)
print(f'{len(lines)} settings read')
PY
cat > "$DIR/Caddyfile" <<CADDY
$DOMAIN {
\t@internal path /internal/*
\trespond @internal 404
\treverse_proxy onhold-server:${SERVER_PORT}
}
CADDY
chmod 644 "$DIR/Caddyfile"
aws ecr get-login-password --region "$REGION" | docker login --username AWS --password-stdin "\${IMAGE%%/*}" >/dev/null
docker pull --quiet "$IMAGE"
docker network inspect onhold >/dev/null 2>&1 || docker network create onhold >/dev/null
LOGS=(--log-driver awslogs --log-opt awslogs-region="$REGION" --log-opt awslogs-group="$LOG_GROUP")
# Give the server 15 s to save its last menus and records before it stops.
docker stop -t 15 onhold-server >/dev/null 2>&1 || true
docker rm onhold-server >/dev/null 2>&1 || true
docker run -d --name onhold-server --network onhold --restart unless-stopped \\
  --env-file "$DIR/server.env" "\${LOGS[@]}" --log-opt awslogs-stream=server "$IMAGE" >/dev/null
if docker ps --format '{{.Names}}' | grep -qx onhold-caddy; then
  docker exec onhold-caddy caddy reload --config /etc/caddy/Caddyfile >/dev/null
else
  docker rm onhold-caddy >/dev/null 2>&1 || true
  docker run -d --name onhold-caddy --network onhold --restart unless-stopped -p 80:80 -p 443:443 \\
    -v caddy_data:/data -v caddy_config:/config -v "$DIR/Caddyfile:/etc/caddy/Caddyfile:ro" \\
    "\${LOGS[@]}" --log-opt awslogs-stream=caddy public.ecr.aws/docker/library/caddy:2 >/dev/null
fi
docker image prune -f >/dev/null
echo "server started"
`;
}

// The instance's user data: Docker, a 1 GB swap file, the start script and a
// systemd unit that runs it at every boot. It holds no setting and no key, so
// it stays the same across deploys.
export function userDataScript(region: string): string {
  return `set -euo pipefail
dnf install -y docker
systemctl enable --now docker
if [ ! -f /swapfile ]; then
  dd if=/dev/zero of=/swapfile bs=1M count=1024 status=none
  chmod 600 /swapfile && mkswap /swapfile >/dev/null && swapon /swapfile
  echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi
mkdir -p /opt/on-hold
cat > /opt/on-hold/start.sh <<'SCRIPT'
${startScript(region)}SCRIPT
chmod 700 /opt/on-hold/start.sh
cat > /etc/systemd/system/on-hold.service <<'UNIT'
[Unit]
Description=On Hold call server
After=docker.service network-online.target
Wants=network-online.target
Requires=docker.service

[Service]
Type=oneshot
RemainAfterExit=yes
ExecStart=/opt/on-hold/start.sh
Restart=on-failure
RestartSec=30

[Install]
WantedBy=multi-user.target
UNIT
systemctl daemon-reload
systemctl enable --now on-hold.service
`;
}

export class OnHoldStack extends Stack {
  constructor(scope: Construct, id: string, props: OnHoldStackProps) {
    super(scope, id, props);

    const vpc = new ec2.Vpc(this, 'Vpc', {
      availabilityZones: [props.availabilityZone],
      natGateways: 0,
      subnetConfiguration: [{ name: 'public', subnetType: ec2.SubnetType.PUBLIC }],
    });

    // DynamoDB, provisioned inside the always-free capacity.
    const table = (name: keyof typeof TABLE_CAPACITY, ttl: boolean, keep: boolean): dynamodb.Table =>
      new dynamodb.Table(this, name, {
        partitionKey: { name: 'pk', type: dynamodb.AttributeType.STRING },
        billingMode: dynamodb.BillingMode.PROVISIONED,
        readCapacity: TABLE_CAPACITY[name].read,
        writeCapacity: TABLE_CAPACITY[name].write,
        ...(ttl ? { timeToLiveAttribute: 'ttl' } : {}),
        removalPolicy: keep ? RemovalPolicy.RETAIN : RemovalPolicy.DESTROY,
      });
    const counters = table('Counters', true, false);
    const accounts = table('Accounts', false, true);
    const menus = table('Menus', false, true);
    // Call records; each transcript line item carries `ttl` at its Retention_Period (7 days).
    const calls = table('Calls', true, true);

    const logGroup = new logs.LogGroup(this, 'ServerLogs', {
      retention: logs.RetentionDays.ONE_MONTH,
      removalPolicy: RemovalPolicy.DESTROY,
      dataProtectionPolicy: new logs.DataProtectionPolicy({
        name: 'mask-phone-numbers',
        identifiers: [logs.DataIdentifier.PHONENUMBER_US],
      }),
    });

    const image = new ecrAssets.DockerImageAsset(this, 'ServerImage', {
      directory: props.repoRoot,
      file: 'infra/docker/server.Dockerfile',
      platform: ecrAssets.Platform.LINUX_ARM64,
      exclude: [
        '**/node_modules',
        '.git',
        '.github',
        '.kiro',
        '.env*',
        '**/cdk.out',
        'infra/bin',
        'infra/lib',
        'infra/test',
        'infra/scripts',
        'apps/android',
        'apps/android-native',
        'spikes',
        'assets',
        'docs',
        'powers',
        'tools',
        '**/dist',
        '**/dist-live',
        'apps/server/data',
        'apps/server/.run',
        'apps/server/.recordings',
        'apps/server/.cache',
        'apps/server/companies.json',
      ],
    });

    // The server's plain settings (no keys), read by the start script.
    const config: Record<string, string> = {
      PORT: String(SERVER_PORT),
      LISTEN_HOST: '0.0.0.0',
      PUBLIC_BASE_URL: `https://${props.domain}`,
      TRUSTED_PROXY: 'proxy',
      ELEVENLABS_VOICE_ID: VOICE_ID,
      AWS_REGION: this.region,
      COUNTERS_TABLE: counters.tableName,
      ACCOUNTS_TABLE: accounts.tableName,
      MENUS_TABLE: menus.tableName,
      CALLS_TABLE: calls.tableName,
      DAILY_TWILIO_LIMIT_USD: props.dailyTwilioLimitUsd,
      SERVICE_MINUTES_PER_DAY: props.serviceMinutesPerDay,
    };
    const params: ssm.StringParameter[] = [];
    for (const [name, value] of Object.entries(config)) {
      params.push(new ssm.StringParameter(this, `Config${name}`, { parameterName: `${CONFIG_PATH}${name}`, stringValue: value }));
    }
    const deploy: Record<string, string> = { 'server-image': image.imageUri, domain: props.domain, 'log-group': logGroup.logGroupName };
    for (const [name, value] of Object.entries(deploy)) {
      params.push(new ssm.StringParameter(this, `Deploy${name}`, { parameterName: `${DEPLOY_PATH}${name}`, stringValue: value }));
    }

    const role = new iam.Role(this, 'ServerRole', {
      assumedBy: new iam.ServicePrincipal('ec2.amazonaws.com'),
      managedPolicies: [iam.ManagedPolicy.fromAwsManagedPolicyName('AmazonSSMManagedInstanceCore')],
    });
    for (const t of [counters, accounts, menus, calls]) t.grantReadWriteData(role);
    image.repository.grantPull(role);
    role.addToPolicy(
      new iam.PolicyStatement({
        actions: ['ssm:GetParameter', 'ssm:GetParametersByPath'],
        resources: [KEYS_PATH, CONFIG_PATH, DEPLOY_PATH].flatMap((path) => {
          const bare = path.replace(/\/$/, '');
          return [`arn:aws:ssm:${this.region}:${this.account}:parameter${bare}`, `arn:aws:ssm:${this.region}:${this.account}:parameter${bare}/*`];
        }),
      }),
    );
    role.addToPolicy(new iam.PolicyStatement({ actions: ['logs:CreateLogStream', 'logs:PutLogEvents'], resources: [`${logGroup.logGroupArn}:*`] }));

    const securityGroup = new ec2.SecurityGroup(this, 'ServerSecurityGroup', {
      vpc,
      description: 'On Hold: HTTP and HTTPS only',
      allowAllOutbound: true,
    });
    securityGroup.addIngressRule(ec2.Peer.anyIpv4(), ec2.Port.tcp(80), 'HTTP, for the certificate and the redirect to HTTPS');
    securityGroup.addIngressRule(ec2.Peer.anyIpv4(), ec2.Port.tcp(443), 'HTTPS and the WebSockets');

    const userData = ec2.UserData.forLinux();
    userData.addCommands(userDataScript(this.region));

    const instance = new ec2.Instance(this, 'Server', {
      vpc,
      vpcSubnets: { subnetType: ec2.SubnetType.PUBLIC },
      instanceType: new ec2.InstanceType(INSTANCE_TYPE),
      // Pinned on purpose (cdk.json `amiId`; synth warns about it, W9010): a newer image would replace the
      // instance on the next deploy, and with it Caddy's certificate.
      machineImage: ec2.MachineImage.genericLinux({ [this.region]: props.amiId }),
      role,
      securityGroup,
      userData,
      userDataCausesReplacement: false,
      // IMDSv2 only; two hops, so the server's container can reach the instance's credentials.
      httpTokens: ec2.HttpTokens.REQUIRED,
      httpPutResponseHopLimit: 2,
      // Never bill CPU credits beyond the instance's baseline.
      creditSpecification: ec2.CpuCredits.STANDARD,
      blockDevices: [
        { deviceName: '/dev/xvda', volume: ec2.BlockDeviceVolume.ebs(8, { volumeType: ec2.EbsDeviceVolumeType.GP3, encrypted: true }) },
      ],
    });

    // The first boot reads the parameters, so they exist before the instance does.
    for (const p of params) instance.node.addDependency(p);

    const ip = new ec2.CfnEIP(this, 'ServerIp', { domain: 'vpc' });
    new ec2.CfnEIPAssociation(this, 'ServerIpAssociation', { allocationId: ip.attrAllocationId, instanceId: instance.instanceId });

    new CfnOutput(this, 'ElasticIp', { value: ip.attrPublicIp, description: `An A record for ${props.domain} to this, DNS only` });
    new CfnOutput(this, 'InstanceId', { value: instance.instanceId });
    new CfnOutput(this, 'Domain', { value: props.domain });
    new CfnOutput(this, 'CountersTable', { value: counters.tableName });
    new CfnOutput(this, 'AccountsTable', { value: accounts.tableName });
    new CfnOutput(this, 'MenusTable', { value: menus.tableName });
    new CfnOutput(this, 'CallsTable', { value: calls.tableName });
    new CfnOutput(this, 'LogGroup', { value: logGroup.logGroupName });
  }
}
