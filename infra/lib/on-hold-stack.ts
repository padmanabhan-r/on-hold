// The call server on AWS (tech.md, "Hosting"; call-engine task 17): one
// always-on Fargate task behind an Application Load Balancer in us-east-1,
// DynamoDB for the caps, accounts, menu trees and call records, the keys in
// AWS Secrets Manager, and an ACM certificate for the subdomain, validated by
// a DNS record added by hand on Cloudflare (DNS only).
//
// - One task, because a call's WebSockets live in one process for up to the
//   45-minute Call_Length_Cap. A deploy drops calls in flight: drain first.
// - The load balancer's idle timeout is an hour, above that cap; its maximum
//   is 4,000 s. https://docs.aws.amazon.com/elasticloadbalancing/latest/application/edit-load-balancer-attributes.html
// - No NAT gateway: the task sits in a public subnet with a public address,
//   and only the load balancer may reach its port.
// - Logs: the server masks every phone number itself; the log group's data
//   protection policy masks US numbers again as a second guard.
//   https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/mask-sensitive-log-data.html
import { CfnOutput, Duration, RemovalPolicy, Stack, type StackProps } from 'aws-cdk-lib';
import * as acm from 'aws-cdk-lib/aws-certificatemanager';
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import * as ec2 from 'aws-cdk-lib/aws-ec2';
import * as ecs from 'aws-cdk-lib/aws-ecs';
import * as elbv2 from 'aws-cdk-lib/aws-elasticloadbalancingv2';
import * as logs from 'aws-cdk-lib/aws-logs';
import * as secretsmanager from 'aws-cdk-lib/aws-secretsmanager';
import type { Construct } from 'constructs';

export const SERVER_PORT = 8787;
// Above the 45-minute Call_Length_Cap of a real call (apps/server/src/calls/state.ts).
export const IDLE_TIMEOUT_S = 3600;
export const VOICE_ID = '6WwXjDDEMyNmFG95zycZ';

// The keys the server reads, each a field of one JSON secret the owner makes
// before the first deploy (SETUP.md, "Deploy on AWS"). Optional ones may be absent.
export const SECRET_KEYS = [
  'TWILIO_ACCOUNT_SID',
  'TWILIO_AUTH_TOKEN',
  'TWILIO_API_KEY_SID',
  'TWILIO_API_KEY_SECRET',
  'ASSISTANT_PHONE_NUMBER',
  'DEMO_HELPLINE_PHONE_NUMBER',
  'ELEVENLABS_API_KEY',
  'ANTHROPIC_API_KEY',
  'SESSION_SECRET',
  'TWILIO_VERIFY_SERVICE_SID',
  'REVIEWER_PHONE_NUMBER',
  'REVIEWER_CODE',
  'OWNER_PHONE_NUMBER',
  'COMPANY_LIST',
] as const;

export interface OnHoldStackProps extends StackProps {
  readonly domain: string; // the subdomain the server answers on, e.g. call.example.com
  readonly secretName: string; // the Secrets Manager secret holding SECRET_KEYS
  readonly dailyTwilioLimitUsd: string;
  readonly serviceMinutesPerDay: string;
  readonly repoRoot: string; // the Docker build context
}

export class OnHoldStack extends Stack {
  constructor(scope: Construct, id: string, props: OnHoldStackProps) {
    super(scope, id, props);

    const vpc = new ec2.Vpc(this, 'Vpc', {
      maxAzs: 2,
      natGateways: 0,
      subnetConfiguration: [{ name: 'public', subnetType: ec2.SubnetType.PUBLIC }],
    });

    // DynamoDB, on demand. Cap counters and transcripts expire by TTL (safety.md).
    const table = (name: string, ttl: boolean, keep: boolean): dynamodb.Table =>
      new dynamodb.Table(this, name, {
        partitionKey: { name: 'pk', type: dynamodb.AttributeType.STRING },
        billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
        ...(ttl ? { timeToLiveAttribute: 'ttl' } : {}),
        pointInTimeRecoverySpecification: { pointInTimeRecoveryEnabled: keep },
        removalPolicy: keep ? RemovalPolicy.RETAIN : RemovalPolicy.DESTROY,
      });
    const counters = table('Counters', true, false);
    const accounts = table('Accounts', false, true);
    const menus = table('Menus', false, true);
    // Call records; each transcript line item carries `ttl` at its Retention_Period (7 days).
    const calls = table('Calls', true, true);

    const keys = secretsmanager.Secret.fromSecretNameV2(this, 'Keys', props.secretName);

    const logGroup = new logs.LogGroup(this, 'ServerLogs', {
      retention: logs.RetentionDays.ONE_MONTH,
      removalPolicy: RemovalPolicy.DESTROY,
      dataProtectionPolicy: new logs.DataProtectionPolicy({
        name: 'mask-phone-numbers',
        identifiers: [logs.DataIdentifier.PHONENUMBER_US],
      }),
    });

    const task = new ecs.FargateTaskDefinition(this, 'Task', {
      cpu: 512,
      memoryLimitMiB: 1024,
      runtimePlatform: { cpuArchitecture: ecs.CpuArchitecture.ARM64, operatingSystemFamily: ecs.OperatingSystemFamily.LINUX },
    });
    task.addContainer('server', {
      image: ecs.ContainerImage.fromAsset(props.repoRoot, {
        file: 'infra/docker/server.Dockerfile',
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
      }),
      portMappings: [{ containerPort: SERVER_PORT }],
      logging: ecs.LogDrivers.awsLogs({ streamPrefix: 'server', logGroup }),
      environment: {
        PORT: String(SERVER_PORT),
        LISTEN_HOST: '0.0.0.0',
        PUBLIC_BASE_URL: `https://${props.domain}`,
        TRUSTED_PROXY: 'alb',
        ELEVENLABS_VOICE_ID: VOICE_ID,
        AWS_REGION: this.region,
        COUNTERS_TABLE: counters.tableName,
        ACCOUNTS_TABLE: accounts.tableName,
        MENUS_TABLE: menus.tableName,
        CALLS_TABLE: calls.tableName,
        DAILY_TWILIO_LIMIT_USD: props.dailyTwilioLimitUsd,
        SERVICE_MINUTES_PER_DAY: props.serviceMinutesPerDay,
      },
      secrets: Object.fromEntries(SECRET_KEYS.map((key) => [key, ecs.Secret.fromSecretsManager(keys, key)])),
      healthCheck: {
        command: ['CMD-SHELL', `node -e "fetch('http://127.0.0.1:${SERVER_PORT}/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"`],
        interval: Duration.seconds(30),
        timeout: Duration.seconds(5),
        startPeriod: Duration.seconds(30),
      },
      stopTimeout: Duration.seconds(120),
    });
    for (const t of [counters, accounts, menus, calls]) t.grantReadWriteData(task.taskRole);

    const cluster = new ecs.Cluster(this, 'Cluster', { vpc, containerInsightsV2: ecs.ContainerInsights.DISABLED });
    const service = new ecs.FargateService(this, 'Service', {
      cluster,
      taskDefinition: task,
      desiredCount: 1,
      assignPublicIp: true,
      vpcSubnets: { subnetType: ec2.SubnetType.PUBLIC },
      // A new task starts before the old one stops; drain live calls before a deploy (tech.md).
      minHealthyPercent: 100,
      maxHealthyPercent: 200,
      circuitBreaker: { rollback: true },
    });

    const certificate = new acm.Certificate(this, 'Certificate', {
      domainName: props.domain,
      validation: acm.CertificateValidation.fromDns(),
    });

    const alb = new elbv2.ApplicationLoadBalancer(this, 'LoadBalancer', {
      vpc,
      internetFacing: true,
      idleTimeout: Duration.seconds(IDLE_TIMEOUT_S),
    });
    alb.addRedirect({ sourcePort: 80, targetPort: 443 });
    const https = alb.addListener('Https', { port: 443, certificates: [certificate], sslPolicy: elbv2.SslPolicy.RECOMMENDED_TLS });
    https.addTargets('Server', {
      port: SERVER_PORT,
      protocol: elbv2.ApplicationProtocol.HTTP,
      targets: [service],
      deregistrationDelay: Duration.seconds(60),
      healthCheck: { path: '/health', healthyHttpCodes: '200', interval: Duration.seconds(30) },
    });

    new CfnOutput(this, 'LoadBalancerDns', { value: alb.loadBalancerDnsName, description: `CNAME ${props.domain} to this, DNS only` });
    new CfnOutput(this, 'Domain', { value: props.domain });
    new CfnOutput(this, 'CertificateArn', { value: certificate.certificateArn });
    new CfnOutput(this, 'CountersTable', { value: counters.tableName });
    new CfnOutput(this, 'AccountsTable', { value: accounts.tableName });
    new CfnOutput(this, 'MenusTable', { value: menus.tableName });
    new CfnOutput(this, 'CallsTable', { value: calls.tableName });
    new CfnOutput(this, 'LogGroup', { value: logGroup.logGroupName });
  }
}
