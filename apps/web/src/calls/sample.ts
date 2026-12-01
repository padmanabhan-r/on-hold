// The recorded sample never puts anyone on a line. Where its recorded words
// would claim a conversation, the app says what really happened instead.
export const SAMPLE_JOINED_SUMMARY_END = 'In a real call you’d have joined here.';

// The recording's summary ends "You joined the call." after Join: in the
// sample nobody did, so that sentence becomes what a real call would do.
export function sampleSummary(summary: string | null, joined: boolean): string | null {
  if (summary === null || !joined) return summary;
  return summary.replace(/\s*You joined the call\.?\s*$/u, ` ${SAMPLE_JOINED_SUMMARY_END}`);
}
