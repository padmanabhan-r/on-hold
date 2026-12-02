// Regression (1 Dec 2026): on real helpline calls the transcript labelled the
// company's person "Simulated agent". Only the sample's agent is simulated; on
// a real call the person is just "Agent".
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { TranscriptLine } from '../../src/components/TranscriptLine.tsx';

const line = { speaker: 'agent' as const, text: 'Thanks for calling, this is Joseph.' };

describe("the agent's label in the transcript", () => {
  it('says "Agent" on a real call', () => {
    render(<TranscriptLine line={line} stopped={false} simulated={false} />);
    expect(screen.getByTestId('transcript').textContent).toBe(`Agent: “${line.text}”`.replace(/[“”]/g, ''));
  });

  it('says "Simulated agent" on the sample call', () => {
    render(<TranscriptLine line={line} stopped={false} simulated />);
    expect(screen.getByTestId('transcript').textContent).toContain('Simulated agent:');
  });
});
