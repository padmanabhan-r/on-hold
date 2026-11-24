// THROWAWAY: offline and free checks. No call is placed and nothing on the account changes.
import crypto from 'node:crypto';
import { voiceToken } from './token.ts';
import { holdTone, toneShares, energy, ulawToWav, PROBES } from './audio.ts';
import { worstCase, CAP_USD } from './budget.ts';
import { twilioSignature, signatureOk } from './twilio.ts';
import { redact } from './env.ts';
import { loadClips } from './clips.ts';

let failed = 0;
const check = (name: string, ok: boolean, detail = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? ': ' + detail : ''}`); if (!ok) failed++; };

// Access token: shape, header, grant, and a signature that verifies with the same secret.
const secret = crypto.randomBytes(32).toString('hex');
const tok = voiceToken({ accountSid: 'AC' + '0'.repeat(32), keySid: 'SK' + '1'.repeat(32), keySecret: secret, identity: 'x', ttlS: 900, nowS: 1_000_000 });
const [h, p, s] = tok.split('.');
const header = JSON.parse(Buffer.from(h, 'base64url').toString());
const payload = JSON.parse(Buffer.from(p, 'base64url').toString());
check('token header', header.typ === 'JWT' && header.alg === 'HS256' && header.cty === 'twilio-fpa;v=1');
check('token grant', payload.grants.identity === 'x' && payload.grants.voice.incoming.allow === true && !payload.grants.voice.outgoing);
check('token lifetime', payload.exp - payload.iat === 900);
check('token signature', crypto.createHmac('sha256', secret).update(`${h}.${p}`).digest('base64url') === s);

// Hold tone: 10 s, beeps every 2 s, and the 425 Hz probe dominates a beep frame.
const hold = holdTone(10_000);
check('hold tone length', hold.length === 80_000, `${hold.length / 8} ms`);
const beep = hold.subarray(800, 960);
const shares = toneShares(beep);
check('hold tone is 425 Hz', shares[PROBES.indexOf(425)] > 0.8, JSON.stringify(shares));
check('hold tone gaps are silent', energy(hold.subarray(4000, 4160)) < 50);
check('hold WAV size', ulawToWav(hold).length === 44 + 160_000);

// Signature: our check accepts what Twilio's algorithm produces and rejects a changed body.
const sig = twilioSignature('https://example.test/p/answer', { CallSid: 'CA1', Digits: '4' });
check('signature accepts', signatureOk(sig, 'https://example.test/p/answer', { CallSid: 'CA1', Digits: '4' }));
check('signature rejects change', !signatureOk(sig, 'https://example.test/p/answer', { CallSid: 'CA1', Digits: '5' }));

// Redaction keeps at most two digits of a number.
const sample = ['+9', '1', '98765', '43210'].join('');
check('redact', redact(`dial ${sample} now`) === 'dial …10 now', redact(`dial ${sample} now`));

// Budget: planned calls fit under the cap with their worst cases.
const plan = ['dry-a', 'dry-b', 'a', 'a', 'b', 'b'] as const;
const total = plan.reduce((t, m) => t + worstCase(m), 0);
check('planned worst case fits the cap', total <= CAP_USD, `$${total.toFixed(4)} of $${CAP_USD}`);
for (const m of new Set(plan)) console.log(`     worst case ${m}: $${worstCase(m).toFixed(4)}`);

// Clips: made once with ElevenLabs (premade voices by ID), then cached.
const clips = await loadClips();
for (const [k, v] of Object.entries(clips)) check(`clip ${k}`, v.length > 4000, `${Math.round(v.length / 8)} ms`);

process.exit(failed ? 1 : 0);
