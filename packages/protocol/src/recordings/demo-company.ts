// The Demo_Company: a fictional power company with a Halloween phone menu.
// The recorded demo calls use it now; the demo helpline in the call-engine
// spec plays the same name and menu. It names no real company or brand, and
// no phone number appears here.

export const DEMO_COMPANY_ID = 'demo-helpline';
export const DEMO_COMPANY_NAME = 'Cobweb Lane Power and Light';
// The department the recorded calls aim for.
export const DEMO_GOAL_LABEL = 'refunds';

export interface DemoMenuOption {
  readonly key: string;
  readonly label: string;
}
export interface DemoMenu {
  readonly prompt: string; // what the menu says, and the text a menu heard Call_Event carries
  readonly options: readonly DemoMenuOption[];
}

export const DEMO_GREETING = `Thank you for calling ${DEMO_COMPANY_NAME}. We keep the lights on, even after midnight.`;

// Level 1. Key 2 leads to the billing menu.
export const DEMO_MAIN_MENU: DemoMenu = {
  prompt:
    'To report a power cut or flickering lights, press 1. For billing and refunds, press 2. ' +
    'If your meter is moving on its own, press 3.',
  options: [
    { key: '1', label: 'Power cuts and flickering lights' },
    { key: '2', label: 'Billing and refunds' },
    { key: '3', label: 'A meter moving on its own' },
  ],
};

// Level 2, after key 2. Key 1 leads to the refunds queue.
export const DEMO_BILLING_MENU: DemoMenu = {
  prompt:
    'Billing and refunds. For a refund, press 1. To pay a bill, press 2. ' +
    'For a bill sent to a former resident who still haunts the house, press 3.',
  options: [
    { key: '1', label: 'Refunds' },
    { key: '2', label: 'Paying a bill' },
    { key: '3', label: 'A bill for a former resident who still haunts the house' },
  ],
};

// After billing key 1, the helpline asks for the refund's reason in the
// caller's own words, listening for speech (owner, 1 Dec 2026), then notes it.
export const DEMO_REASON_PROMPT = 'Refunds. In a few words, please tell us what the refund is for.';
export const DEMO_REASON_NOTED = "Got it, we've noted that.";

export const DEMO_QUEUE_INTRO = 'Thank you. Please hold for the refunds team.';

export const DEMO_HOLD_MESSAGES: readonly string[] = [
  'All our agents are out checking the street lanterns. Please stay on the line.',
  'While you wait: a light that flickers in threes is usually loose wiring, not a spirit.',
];

// What the simulated agent says on answering.
export const DEMO_AGENT_GREETING = 'Hello, refunds team, this is Morgan. How can I help you tonight?';

// The demo helpline's other spoken lines (call-engine Req 2 and 3). The
// helpline's first sentence says the company is fictional (Req 2.1).
export const DEMO_FICTIONAL_LINE = `${DEMO_COMPANY_NAME} is a fictional company, and this line is a demo.`;

// Played for a menu option that leads nowhere in the demo (Req 2.6).
export function demoClosedLine(optionLabel: string): string {
  return `The line for ${optionLabel.charAt(0).toLowerCase()}${optionLabel.slice(1)} is closed in this demo.`;
}

// The simulated agent's fixed lines (Req 3.6, 3.8, 3.9). Morgan speaks as the
// refunds agent; only a sincere "are you real?" gets the honest answer.
export const DEMO_AGENT_SIMULATED = `Fair question. I'm a simulated agent of a fictional company, made for this demo, but I'm happy to keep helping.`;
export const DEMO_AGENT_SAY_AGAIN = `Sorry, I didn't catch that. Could you say that again?`;
export const DEMO_AGENT_GOODBYE = `You're all set, thanks for calling Cobweb Lane, and have a good night.`;
// The helpline's own goodbye, said in the phone menu's voice.
export const DEMO_GOODBYE = `Thank you for calling ${DEMO_COMPANY_NAME}. Goodbye.`;
