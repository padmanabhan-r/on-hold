// Hand-run, never in CI: points the demo number's voice URL at this server's
// demo helpline, or puts back the value it had before.
//
//   node apps/server/scripts/point-voice-url.ts point     # PUBLIC_BASE_URL/demo/voice
//   node apps/server/scripts/point-voice-url.ts restore   # the value kept before the first point
//
// Touches only the number in DEMO_HELPLINE_PHONE_NUMBER, found by exact match
// and re-read before the write. Never lists the account's numbers and never
// prints a number.
import { ConfigError, loadEnvFile, loadVoiceUrlConfig } from '../src/config.ts';
import { maskPhoneNumbers } from '../src/log.ts';
import { twilioApis } from '../src/providers/twilio.ts';
import { pointVoiceUrl, restoreVoiceUrl, VoiceUrlError } from '../src/real-call-run/voice-url.ts';

async function main(command: string | undefined): Promise<number> {
  if (command !== 'point' && command !== 'restore') {
    console.error('Usage: node apps/server/scripts/point-voice-url.ts point|restore');
    return 2;
  }
  loadEnvFile();
  const config = loadVoiceUrlConfig();
  const api = twilioApis(config.twilioAccountSid, config.twilioAuthToken);
  if (command === 'point') {
    const result = await pointVoiceUrl(api, { demoNumber: config.demoNumber, publicBaseUrl: config.publicBaseUrl });
    console.log(`The demo number now answers at ${result.voiceUrl}.`);
    console.log(result.keptPrevious ? 'Its previous voice URL is kept in apps/server/.run/voice-url.json.' : 'The voice URL kept from the first point is unchanged.');
  } else {
    const result = await restoreVoiceUrl(api, { demoNumber: config.demoNumber });
    console.log(`The demo number's voice URL is back to ${result.restoredVoiceUrl === '' ? '(empty)' : result.restoredVoiceUrl}.`);
  }
  return 0;
}

try {
  process.exitCode = await main(process.argv[2]);
} catch (error) {
  const known = error instanceof ConfigError || error instanceof VoiceUrlError;
  console.error(known ? (error as Error).message : maskPhoneNumbers(`point-voice-url failed: ${String(error)}`));
  process.exitCode = 1;
}
