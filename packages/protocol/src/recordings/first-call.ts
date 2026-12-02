// The First_Recording (Req 3): a first call to the Demo_Company that works
// through the menu, keys 2 then 1, waits on hold, and reaches the simulated
// agent at 50 s. It holds no audio and no phone number.
import type { Recording } from '../recording.ts';
import {
  DEMO_AGENT_GREETING,
  DEMO_BILLING_MENU,
  DEMO_COMPANY_ID,
  DEMO_GOAL_LABEL,
  DEMO_GREETING,
  DEMO_HOLD_MESSAGES,
  DEMO_MAIN_MENU,
  DEMO_QUEUE_INTRO,
} from './demo-company.ts';

// The honesty notice to the person who answered (safety.md; pwa Req 3.6; call-engine Req 1.7).
// It makes no promise about audio: speech to text runs on ElevenLabs, which
// may keep the audio it is sent under its own terms (decided 30 Nov 2026).
// Short, said once, like a company's own "this call may be recorded" (owner,
// 2 Dec 2026): who is calling, that the customer joins next, and that the
// call may be transcribed, so the person who answered knows before they talk.
export const DEMO_NOTICE = "Hi, I'm an automated assistant calling for a customer, who'll join in a moment. This call may be transcribed.";

// Said to the person when nobody joined within the Join_Window (owner's
// wording, 1 Dec 2026): polite, and the person is never left on an empty line.
export const DEMO_APOLOGY =
  "I'm sorry, the customer isn't available right now, so I'll end the call here. Thank you for your time, and goodbye.";

const [holdMessage1 = '', holdMessage2 = ''] = DEMO_HOLD_MESSAGES;

export const FIRST_RECORDING: Recording = {
  companyId: DEMO_COMPANY_ID,
  main: [
    { offsetMs: 0, event: { type: 'call_started', companyId: DEMO_COMPANY_ID, goalLabel: DEMO_GOAL_LABEL } },
    { offsetMs: 800, event: { type: 'transcript_line', speaker: 'menu', text: DEMO_GREETING } },
    { offsetMs: 2000, event: { type: 'transcript_line', speaker: 'menu', text: DEMO_MAIN_MENU.prompt } },
    { offsetMs: 2000, event: { type: 'menu_heard', text: DEMO_MAIN_MENU.prompt, confidence: 0.94 } },
    {
      offsetMs: 3500,
      event: { type: 'key_pressed', keys: '2', reason: 'The caller wants a refund, and 2 is billing and refunds.' },
    },
    { offsetMs: 6000, event: { type: 'transcript_line', speaker: 'menu', text: DEMO_BILLING_MENU.prompt } },
    { offsetMs: 6000, event: { type: 'menu_heard', text: DEMO_BILLING_MENU.prompt, confidence: 0.91 } },
    { offsetMs: 7500, event: { type: 'key_pressed', keys: '1', reason: '1 is a refund, which is what the caller asked for.' } },
    { offsetMs: 9500, event: { type: 'transcript_line', speaker: 'menu', text: DEMO_QUEUE_INTRO } },
    { offsetMs: 14000, event: { type: 'on_hold' } },
    { offsetMs: 16000, event: { type: 'transcript_line', speaker: 'menu', text: holdMessage1 } },
    { offsetMs: 32000, event: { type: 'transcript_line', speaker: 'menu', text: holdMessage2 } },
    { offsetMs: 49500, event: { type: 'transcript_line', speaker: 'agent', text: DEMO_AGENT_GREETING } },
    { offsetMs: 50000, event: { type: 'person_detected', confidence: 0.97 } },
    { offsetMs: 51000, event: { type: 'transcript_line', speaker: 'assistant', text: DEMO_NOTICE } },
  ],
  joined: [
    { offsetMs: 0, event: { type: 'user_joined' } },
    { offsetMs: 6000, event: { type: 'call_ended', status: 'ended' } },
    {
      offsetMs: 6500,
      event: {
        type: 'summary',
        text:
          'Pressed 2 for billing and refunds, then 1 for a refund, and waited on hold ' +
          'until Morgan from the refunds team answered. You joined the call.',
      },
    },
  ],
  missed: [
    { offsetMs: 0, event: { type: 'transcript_line', speaker: 'assistant', text: DEMO_APOLOGY } },
    { offsetMs: 4000, event: { type: 'call_ended', status: 'missed' } },
    {
      offsetMs: 4500,
      event: {
        type: 'summary',
        text:
          'Pressed 2 for billing and refunds, then 1 for a refund, and waited on hold ' +
          "until Morgan from the refunds team answered. You didn't join in time, so the assistant apologised and ended the call.",
      },
    },
  ],
};
