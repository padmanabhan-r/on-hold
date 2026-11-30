// The text half of the Call_Fixture from task 3's second proof call to our own
// demo helpline (30 Nov 2026): every line heard and when, the silences, the
// keys the recording call pressed, and the measured timings. Heard text is the
// batch speech-to-text output, kept as written ("press one"); `text` is the
// constant the helpline played ("press 1"). The two differ only in what the
// Text_Matcher (`sameText` in @on-hold/menu-map) folds away.
//
// Measured from the recording (8 kHz μ-law, 93.611 s): word times from
// ElevenLabs batch STT (`scribe_v3`, word timestamps), silences from ffmpeg
// silencedetect at -50 dB for at least 0.5 s. The key times are the ones the
// recording call planned, since the one-way stream carries only the helpline.
import type { CallFixture } from '../call-fixture.ts';
import {
  DEMO_AGENT_GREETING,
  DEMO_BILLING_MENU,
  DEMO_COMPANY_ID,
  DEMO_FICTIONAL_LINE,
  DEMO_GOODBYE,
  DEMO_GREETING,
  DEMO_HOLD_MESSAGES,
  DEMO_MAIN_MENU,
  DEMO_QUEUE_INTRO,
} from './demo-company.ts';

const MUSIC = { kind: 'music', heard: '[music]', constant: null, text: null } as const;

export const DEMO_HELPLINE_CALL: CallFixture = {
  name: 'demo-press-2-then-1-hold-then-agent',
  companyId: DEMO_COMPANY_ID,
  recordedOn: '2026-11-30',
  durationMs: 93_611,
  sttModel: 'scribe_v3',
  silenceRule: 'ffmpeg silencedetect, noise -50 dB, at least 0.5 s',
  lines: [
    {
      atMs: 1_100,
      endMs: 5_760,
      kind: 'speech',
      heard: 'Cobweb Lane Power and Light is a fictional company, and this line is a demo.',
      constant: 'DEMO_FICTIONAL_LINE',
      text: DEMO_FICTIONAL_LINE,
    },
    {
      atMs: 6_140,
      endMs: 11_540,
      kind: 'speech',
      heard: 'Thank you for calling Cobweb Lane Power and Light. We keep the lights on even after midnight.',
      constant: 'DEMO_GREETING',
      text: DEMO_GREETING,
    },
    {
      atMs: 11_900,
      endMs: 22_120,
      kind: 'speech',
      heard:
        'To report a power cut or flickering lights, press one. For billing and refunds, press two. ' +
        'If your meter is moving on its own, press three.',
      constant: 'DEMO_MAIN_MENU.prompt',
      text: DEMO_MAIN_MENU.prompt,
    },
    {
      atMs: 24_080,
      endMs: 34_840,
      kind: 'speech',
      heard:
        'Billing and refunds. For a refund, press one. To pay a bill, press two. ' +
        'For a bill sent to a former resident who still haunts the house, press three.',
      constant: 'DEMO_BILLING_MENU.prompt',
      text: DEMO_BILLING_MENU.prompt,
    },
    {
      atMs: 37_900,
      endMs: 40_040,
      kind: 'speech',
      heard: 'Thank you. Please hold for the refunds team.',
      constant: 'DEMO_QUEUE_INTRO',
      text: DEMO_QUEUE_INTRO,
    },
    { atMs: 41_233, endMs: 54_880, ...MUSIC },
    {
      atMs: 54_880,
      endMs: 59_020,
      kind: 'speech',
      heard: 'All our agents are out checking the street lanterns. Please stay on the line.',
      constant: 'DEMO_HOLD_MESSAGES[0]',
      text: DEMO_HOLD_MESSAGES[0] ?? null,
    },
    { atMs: 59_020, endMs: 72_174, ...MUSIC },
    {
      atMs: 72_940,
      endMs: 76_340,
      kind: 'speech',
      heard: 'Hello, refunds team. This is Morgan. How can I help you tonight?',
      constant: 'DEMO_AGENT_GREETING',
      text: DEMO_AGENT_GREETING,
    },
    {
      atMs: 89_820,
      endMs: 93_320,
      kind: 'speech',
      heard: 'Thank you for calling Cobweb Lane Power and Light. Goodbye.',
      constant: 'DEMO_GOODBYE',
      text: DEMO_GOODBYE,
    },
  ],
  silences: [
    { atMs: 0, endMs: 1_091 },
    { atMs: 22_168, endMs: 24_031 },
    { atMs: 34_929, endMs: 37_892 },
    { atMs: 40_120, endMs: 41_233 },
    { atMs: 72_174, endMs: 72_944 },
    { atMs: 76_355, endMs: 89_809 },
  ],
  keys: [
    { atMs: 23_000, keys: '2', menu: 'DEMO_MAIN_MENU' },
    { atMs: 35_500, keys: '1', menu: 'DEMO_BILLING_MENU' },
  ],
  timings: {
    agentGreetingAtMs: 72_940,
    webhookBeforeRecordingMs: 1_187,
    hold: { atMs: 41_233, endMs: 72_174 },
    announcementInHoldMs: 13_647,
    silenceBeforeGoodbye: { atMs: 76_355, endMs: 89_809 },
  },
  clips: [
    {
      name: 'demo-press-2-then-1-hold-then-agent',
      fromMs: 0,
      toMs: 93_600,
      covers: 'the whole call: fictional line, greeting, both menus, queue, hold with its announcement, agent, goodbye',
    },
    { name: 'demo-hold-music-only', fromMs: 42_000, toMs: 54_500, covers: 'hold music with no speech' },
    {
      name: 'demo-hold-announcement-over-music',
      fromMs: 54_500,
      toMs: 59_500,
      covers: 'the hold announcement over the ducked music, with music either side',
    },
    {
      name: 'demo-agent-greeting',
      fromMs: 72_400,
      toMs: 78_400,
      covers: "the simulated agent's greeting, a question, then 2 s of silence",
    },
    {
      name: 'demo-silence-before-goodbye',
      fromMs: 77_000,
      toMs: 89_000,
      covers: "silence while the simulated agent's speech Gathers hear nothing",
    },
  ],
};
