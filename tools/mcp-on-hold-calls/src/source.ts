// Where the on-hold-calls MCP server reads calls from. One small interface, so
// the server's own call store can be added beside the recordings once it
// exists (today its Call_Records are held in memory inside the server process
// until deploy, so nothing outside the process can read them).
import {
  DEMO_COMPANY_ID,
  DEMO_COMPANY_NAME,
  DEMO_HELPLINE_CALL,
  FIRST_RECORDING,
  eventsWithin,
  type CallEvent,
  type CallFixture,
  type Recording,
} from '../../../packages/protocol/src/index.ts';

// One event of a call, for display: when it happened, from the start of the
// call, its type and a one-line description.
export interface TimedEvent {
  readonly atMs: number;
  readonly type: string;
  readonly detail: string;
}

export interface SourceCall {
  readonly id: string; // 1 to 64 of [a-z0-9-]
  readonly companyId: string;
  readonly title: string;
  // YYYY-MM-DD when the call was made, or null for a scripted recording.
  readonly recordedOn: string | null;
  readonly durationMs: number;
  readonly events: readonly TimedEvent[];
  // The Call_Events in delivery order, timed from the start of the call, when
  // the call has them. The menu tree is merged from these. A fixture of heard
  // lines has none: speech-to-text gave it no confidence to merge with.
  readonly callEvents: readonly CallEvent[] | null;
}

export interface Company {
  readonly id: string;
  readonly name: string;
  readonly fictional: boolean;
}

export interface CallSource {
  readonly name: string;
  companies(): readonly Company[];
  calls(): readonly SourceCall[];
}

function quote(text: string): string {
  return `"${text}"`;
}

function describeEvent(event: CallEvent): string {
  switch (event.type) {
    case 'call_started':
      return `company ${event.companyId}, goal ${quote(event.goalLabel)}`;
    case 'call_answered':
      return 'the line answered';
    case 'menu_heard':
      return `${quote(event.text)} (confidence ${event.confidence.toFixed(2)})`;
    case 'step_labelled':
      return `the map names the step ${quote(event.text)} as ${quote(event.label)}`;
    case 'key_pressed':
      return `pressed ${event.keys}: ${event.reason}`;
    case 'speech_said':
      return quote(event.text);
    case 'transcript_line':
      return `${event.speaker}: ${quote(event.text)}`;
    case 'on_hold':
      return 'on hold';
    case 'person_detected':
      return `a person answered (confidence ${event.confidence.toFixed(2)})`;
    case 'join_window_opened':
      return `the user was rung; ${String(event.seconds)} s to join`;
    case 'user_joined':
      return 'the user joined';
    case 'user_took_over':
      return 'the user took over the line before a person answered';
    case 'handed_back':
      return 'the user handed the call back; On Hold listens again';
    case 'call_ended':
      return `status ${event.status}`;
    case 'summary':
      return quote(event.text);
  }
}

// A Recording's Call_Events with one ending, stamped as if each arrived at its
// offset: the main entries, then the ending, triggered at the last main offset.
function playRecording(id: string, recording: Recording, ending: 'joined' | 'missed'): CallEvent[] {
  const trigger = recording.main.at(-1)?.offsetMs ?? 0;
  const entries = [
    ...recording.main,
    ...recording[ending].map((entry) => ({ ...entry, offsetMs: trigger + entry.offsetMs })),
  ];
  return entries.map((entry, seq) => ({ ...entry.event, callId: id, at: entry.offsetMs, seq }) as CallEvent);
}

function recordingCall(id: string, recording: Recording, ending: 'joined' | 'missed', title: string): SourceCall {
  const callEvents = playRecording(id, recording, ending);
  return {
    id,
    companyId: recording.companyId,
    title,
    recordedOn: null,
    durationMs: callEvents.at(-1)?.at ?? 0,
    events: callEvents.map((event) => ({ atMs: event.at, type: event.type, detail: describeEvent(event) })),
    callEvents,
  };
}

function fixtureCall(fixture: CallFixture, title: string): SourceCall {
  const events = eventsWithin(fixture, 0, fixture.durationMs).map((event): TimedEvent => {
    switch (event.type) {
      case 'heard':
        return {
          atMs: event.atMs,
          type: event.kind === 'music' ? 'music' : 'heard',
          detail: event.kind === 'music' ? `until ${(event.endMs / 1000).toFixed(1)} s` : quote(event.heard),
        };
      case 'silence':
        return { atMs: event.atMs, type: 'silence', detail: `until ${(event.endMs / 1000).toFixed(1)} s` };
      case 'key':
        return { atMs: event.atMs, type: 'key_pressed', detail: `pressed ${event.keys} (planned, answers ${event.menu})` };
    }
  });
  return {
    id: fixture.name,
    companyId: fixture.companyId,
    title,
    recordedOn: fixture.recordedOn,
    durationMs: fixture.durationMs,
    events,
    callEvents: null,
  };
}

// The recorded calls in packages/protocol/src/recordings.
export function recordingsSource(): CallSource {
  const calls: readonly SourceCall[] = [
    recordingCall(
      'first-recording-joined',
      FIRST_RECORDING,
      'joined',
      'Scripted demo call: keys 2 then 1, hold, the simulated agent answers, the user joins',
    ),
    recordingCall(
      'first-recording-missed',
      FIRST_RECORDING,
      'missed',
      "Scripted demo call: keys 2 then 1, hold, the simulated agent answers, the user doesn't join",
    ),
    fixtureCall(
      DEMO_HELPLINE_CALL,
      'Proof call to the demo helpline: what was heard, the silences and the keys pressed',
    ),
  ];
  const companies: readonly Company[] = [{ id: DEMO_COMPANY_ID, name: DEMO_COMPANY_NAME, fictional: true }];
  return {
    name: 'recordings',
    companies: () => companies,
    calls: () => calls,
  };
}
