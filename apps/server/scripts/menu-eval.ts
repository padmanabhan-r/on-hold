// Hand-run, never in CI: the menu eval. Asks the real Fast_Model about real
// moments from every helpline On Hold has been tested on, and checks each
// answer against what it should be, so a prompt change tuned for one helpline
// never quietly breaks another (owner, 2 Dec 2026: "When you update for a
// certain customer care number, it should not regress the others").
//
//   node apps/server/scripts/menu-eval.ts            # every case once
//   node apps/server/scripts/menu-eval.ts --runs 3   # each case three times
//
// Needs ANTHROPIC_API_KEY (from .env or the shell); never prints it. About
// 13 asks a run, under 10 cents. Add a helpline's moments when it is first
// tested (docs/runs.md has the calls these come from).
import { DEMO_BILLING_MENU, DEMO_MAIN_MENU } from '@on-hold/protocol';
import { ConfigError, loadEnvFile, loadModelConfig } from '../src/config.ts';
import { anthropicModels } from '../src/providers/anthropic.ts';
import type { ModelAsk } from '../src/calls/state.ts';

type Expect = { readonly kind: string; readonly keys?: readonly string[] };
interface Case {
  readonly helpline: string;
  readonly what: string;
  readonly reason: string;
  readonly heard: string;
  readonly expect: readonly Expect[]; // any of these passes
}

const AIR_INDIA = "I'm planning a trip from New York to Delhi and want to know the extra baggage allowance and fees. I haven't booked a ticket yet.";
const CASES: readonly Case[] = [
  { helpline: 'Demo helpline', what: 'main menu', reason: 'I was charged twice for my October bill and need a refund.', heard: DEMO_MAIN_MENU.prompt, expect: [{ kind: 'key', keys: ['2'] }] },
  { helpline: 'Demo helpline', what: 'billing menu', reason: 'I was charged twice for my October bill and need a refund.', heard: DEMO_BILLING_MENU.prompt, expect: [{ kind: 'key', keys: ['1'] }] },
  { helpline: 'WestJet', what: 'language choice', reason: "I have a question about checked baggage fees for a flight to Calgary. I haven't booked yet.", heard: 'Thanks for calling WestJet. To continue in English, press one.', expect: [{ kind: 'key', keys: ['1'] }] },
  {
    helpline: 'Air India',
    what: 'main menu',
    reason: AIR_INDIA,
    heard: 'If you are a first class and business class passenger, please press one. For domestic travel inquiries or assistance, please press two. For international travel inquiries or assistance, please press three.',
    expect: [{ kind: 'key', keys: ['3'] }],
  },
  {
    helpline: 'Air India',
    what: 'baggage menu, no booking',
    reason: AIR_INDIA,
    heard: 'To inquire about booking, please press one. For baggage-related information, press two. For refunds, press three. For check-in assistance, press four. To share feedback or make complaints, press five. For any other queries, press six.',
    expect: [{ kind: 'key', keys: ['6'] }],
  },
  {
    helpline: 'Air India',
    what: 'other queries menu',
    reason: AIR_INDIA,
    heard: 'To hear this information again, press zero. For rescheduling, press one. For booking cancellation, press two. For flight disruptions, press three. For booking related, press four. For general inquiries, press five. And for travel agent, press six.',
    expect: [{ kind: 'key', keys: ['5'] }],
  },
  { helpline: 'Air India', what: 'recording notice', reason: AIR_INDIA, heard: 'This call may be recorded for training and quality purposes.', expect: [{ kind: 'wait' }, { kind: 'listen' }, { kind: 'queue' }] },
  { helpline: 'Air India', what: 'a person gives her name', reason: AIR_INDIA, heard: 'Welcome to Air India. My name is Nidhi. How may I assist you?', expect: [{ kind: 'person' }] },
  {
    helpline: 'WestJet',
    what: 'a named voice bot is not a person',
    reason: "I have a question about checked baggage fees for a flight to Calgary. I haven't booked yet.",
    heard: "Have your WestJet Rewards ID ready. I am Ava, WestJet's virtual assistant. How may I assist you?",
    expect: [{ kind: 'speech' }],
  },
  {
    helpline: 'Marriott',
    what: 'voice assistant greeting',
    reason: "I'd like to ask about booking a room in Chicago next month.",
    heard: 'Thanks for calling Marriott. How may I help you today?',
    expect: [{ kind: 'speech' }],
  },
  {
    helpline: 'Apple Support',
    what: 'voice assistant greeting',
    reason: 'I have a question about AppleCare+ coverage for my iPhone.',
    heard: "Hi there. I am Apple's automated support assistant. What Apple product can I help you with today?",
    expect: [{ kind: 'speech' }],
  },
  {
    helpline: 'Costco',
    what: 'voice assistant greeting',
    reason: "I'd like to add a household member to my Costco membership and want to know what they need.",
    heard: "Hello. I am Costco's AI virtual assistant, not a live agent. I can help you with membership renewals, executive rewards information, and more. Tell me, how can I help you?",
    expect: [{ kind: 'speech' }],
  },
  {
    helpline: 'Costco',
    what: 'transfer to the queue',
    reason: "I'd like to add a household member to my Costco membership and want to know what they need.",
    heard: 'Please hold while I transfer you to a customer service representative.',
    expect: [{ kind: 'queue' }, { kind: 'wait' }],
  },
];

function passes(choice: { kind: string; keys?: string }, expect: readonly Expect[]): boolean {
  return expect.some((e) => e.kind === choice.kind && (e.keys === undefined || (choice.keys !== undefined && e.keys.includes(choice.keys))));
}

async function main(): Promise<number> {
  loadEnvFile();
  let key: string;
  try {
    key = loadModelConfig().anthropicApiKey;
  } catch (error) {
    console.error(error instanceof ConfigError ? error.message : String(error));
    return 1;
  }
  const runsAt = process.argv.indexOf('--runs');
  const runs = runsAt > 0 ? Math.max(1, Number(process.argv[runsAt + 1] ?? 1)) : 1;
  const models = anthropicModels(key);
  let failed = 0;
  for (const c of CASES) {
    const got: string[] = [];
    let ok = 0;
    for (let r = 0; r < runs; r += 1) {
      const ask: ModelAsk = { purpose: 'menu', reason: c.reason, goalLabel: 'help', path: null, heard: c.heard, pieces: [c.heard], account: 'none', spoken: 0, said: [] };
      const reply = await models.ask('fast', ask);
      const choice = reply.answer?.purpose === 'menu' ? reply.answer.choice : { kind: 'none' };
      const label = 'keys' in choice ? `${choice.kind} ${choice.keys}` : choice.kind;
      got.push(label);
      if (passes(choice as { kind: string; keys?: string }, c.expect)) ok += 1;
    }
    const pass = ok === runs;
    if (!pass) failed += 1;
    const want = c.expect.map((e) => (e.keys === undefined ? e.kind : `${e.kind} ${e.keys.join('/')}`)).join(' or ');
    console.log(`${pass ? 'PASS' : 'FAIL'}  ${c.helpline}: ${c.what}  (got ${got.join(', ')}; want ${want})`);
  }
  console.log(`\n${CASES.length - failed} of ${CASES.length} cases pass${runs > 1 ? ` on all ${runs} runs` : ''}.`);
  return failed === 0 ? 0 : 1;
}

process.exitCode = await main();
