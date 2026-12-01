// After `cdk deploy`, restarts the call server on the instance with the image
// the deploy pushed, the settings it wrote and the keys in Parameter Store.
// It first asks the server how many calls are live, from inside its
// container, and restarts nothing while one is (a restart drops it):
//
//   node scripts/update-server.ts           # in infra/, signed in to AWS
//   node scripts/update-server.ts --force   # restart even if the count can't be read or a call is live
//
// Through SSM Run Command: the instance has no SSH.
import { fileURLToPath } from 'node:url';
import { aws, signedInAccount, stackOutputs } from './aws-cli.ts';

// The shell commands run on the instance as root.
export function updateCommands(force: boolean): string[] {
  return [
    'set -euo pipefail',
    'LIVE=none',
    "if docker ps --format '{{.Names}}' | grep -qx onhold-server; then",
    `  LIVE=$(docker exec onhold-server node -e "fetch('http://127.0.0.1:8787/internal/live-calls').then((r) => (r.ok ? r.json() : Promise.reject())).then((j) => console.log(j.live), () => console.log('unknown'))")`,
    'fi',
    'echo "live calls: $LIVE"',
    `if [ "$LIVE" != none ] && [ "$LIVE" != 0 ] && [ "${force ? '1' : '0'}" != 1 ]; then echo "not restarted: wait until no call is live, or pass --force"; exit 3; fi`,
    '/opt/on-hold/start.sh',
  ];
}

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

async function main(): Promise<number> {
  const force = process.argv.includes('--force');
  const account = signedInAccount();
  const outputs = stackOutputs();
  const instanceId = outputs.InstanceId;
  if (instanceId === undefined) throw new Error('The OnHold stack has no InstanceId output. Run `npx cdk deploy` first.');
  const { Command } = JSON.parse(
    aws(['ssm', 'send-command'], {
      DocumentName: 'AWS-RunShellScript',
      InstanceIds: [instanceId],
      Comment: 'On Hold: restart the server',
      Parameters: { commands: updateCommands(force) },
    }),
  ) as { Command: { CommandId: string } };
  console.log(`Account ${account}, instance ${instanceId}: restarting the server.`);
  for (let i = 0; i < 60; i++) {
    await sleep(5_000);
    let result: { Status: string; StandardOutputContent: string; StandardErrorContent: string; ResponseCode: number };
    try {
      result = JSON.parse(aws(['ssm', 'get-command-invocation', '--command-id', Command.CommandId, '--instance-id', instanceId]));
    } catch {
      continue; // the invocation can take a moment to appear
    }
    if (['Pending', 'InProgress', 'Delayed'].includes(result.Status)) continue;
    if (result.StandardOutputContent.trim() !== '') console.log(result.StandardOutputContent.trim());
    if (result.Status !== 'Success') {
      if (result.StandardErrorContent.trim() !== '') console.error(result.StandardErrorContent.trim());
      console.error(`The restart ended ${result.Status} (code ${result.ResponseCode}).`);
      return 1;
    }
    const health = await fetch(`https://${outputs.Domain}/health`).then((r) => r.status, () => 0);
    console.log(health === 200 ? `https://${outputs.Domain}/health answers ok.` : `https://${outputs.Domain}/health did not answer yet (${health}); give it a minute.`);
    return 0;
  }
  console.error('The restart did not finish within 5 minutes. Check it in the Systems Manager console, Run Command.');
  return 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().then(
    (code) => (process.exitCode = code),
    (error: unknown) => {
      console.error(error instanceof Error ? error.message.split('\n')[0] : 'update-server failed');
      process.exitCode = 1;
    },
  );
}
