// Regression, from the owner's call of 2 Dec 2026: the transcript read
// "Assistant: [polite] I'm not sure." The voice model's tone tags shape how the
// agent sounds, but only its words reach the transcript.
import { describe, expect, it } from 'vitest';
import { withoutVoiceTags } from '../../src/calls/agent-bridge.ts';

describe("the agent's words in the transcript", () => {
  it('drops tone tags, wherever they sit', () => {
    expect(withoutVoiceTags("[polite] I'm not sure.")).toBe("I'm not sure.");
    expect(withoutVoiceTags('No, thank you. [warmly] Could I speak with someone, please?')).toBe('No, thank you. Could I speak with someone, please?');
    expect(withoutVoiceTags('[calm][slowly] New reservation.')).toBe('New reservation.');
  });

  it('keeps everything else, and leaves nothing when only a tag was sent', () => {
    expect(withoutVoiceTags('Option [2] please.')).toBe('Option [2] please.');
    expect(withoutVoiceTags('  [sighs]  ')).toBe('');
  });
});
