// Public exports of @on-hold/protocol: the Call_Event types and parser, the
// start request, the Recording type, the recorded demo calls and the
// Call_Fixture heard on a real call to the demo helpline.
export {
  ACCOUNT_NUMBER_MAX,
  ACCOUNT_NUMBER_MAX_CHARS,
  ACCOUNT_NUMBER_MIN,
  ACCOUNT_NUMBER_PROBLEM_TEXT,
  checkAccountNumber,
  spokenAccountNumber,
} from './account-number.ts';
export type { AccountNumberCheck, AccountNumberKind, AccountNumberProblem } from './account-number.ts';
export { eventsWithin } from './call-fixture.ts';
export type {
  CallFixture,
  CallFixtureTimings,
  FixtureClip,
  FixtureEvent,
  HeardLine,
  PlannedKey,
  QuietSpan,
} from './call-fixture.ts';
export { toCallPath } from './call-path.ts';
export { CALL_EVENT_TYPES, TAKE_OVER_LIMIT } from './events.ts';
export type { CallEvent, CallEventBody, CallEventMeta, CallEventType, FinalCallStatus, Speaker } from './events.ts';
export { DIAL_RULE_TEXT, DIAL_RULES } from './dial.ts';
export type { DialRule, ListedCompany, StartByNumberRequest } from './dial.ts';
export { decodeMulaw, LISTEN_FRAMES_PER_MESSAGE, LISTEN_SAMPLE_RATE, mulawToPcm16 } from './listen.ts';
export type { ListenAudio, ListenRequest, ListenSpeakers } from './listen.ts';
export { parseMenuOptions } from './menu-options.ts';
export type { MenuOption } from './menu-options.ts';
export { parseCallEvent, STEP_LABEL_MAX_CHARS } from './parse.ts';
export type { ParseError, ParseReason } from './parse.ts';
export { JOIN_WINDOW_SECONDS } from './recording.ts';
export type { Recording, RecordingEntry } from './recording.ts';
export {
  DEMO_AGENT_GOODBYE,
  DEMO_AGENT_GREETING,
  DEMO_AGENT_SAY_AGAIN,
  DEMO_AGENT_SIMULATED,
  DEMO_BILLING_MENU,
  DEMO_COMPANY_ID,
  DEMO_COMPANY_NAME,
  DEMO_FICTIONAL_LINE,
  DEMO_GOAL_LABEL,
  DEMO_GOODBYE,
  DEMO_GREETING,
  DEMO_HOLD_MESSAGES,
  DEMO_MAIN_MENU,
  DEMO_QUEUE_INTRO,
  DEMO_REASON_NOTED,
  DEMO_REASON_PROMPT,
  demoClosedLine,
} from './recordings/demo-company.ts';
export type { DemoMenu, DemoMenuOption } from './recordings/demo-company.ts';
export { DEMO_HELPLINE_CALL } from './recordings/demo-helpline-call.ts';
export { DEMO_APOLOGY, DEMO_NOTICE, FIRST_RECORDING } from './recordings/first-call.ts';
export { LIVE_START_CAPS, START_CAPS, startRefusalText } from './start.ts';
export type { AnyStartCap, LiveStartCap, StartCap, StartRefusal, StartRequest, StartResult } from './start.ts';
export { isVoiceAssistantPrompt, VOICE_ASSISTANT_PROMPT } from './voice-assistant.ts';
