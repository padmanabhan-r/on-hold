// Regression, from the second design review (1 Dec 2026): a screen-reader user
// heard the Join countdown only when Join took focus, with no word when time
// was running out, and the sample's note read differently from a live call's.
// Now the panel says "10 seconds left to join." once, politely, and the sample
// and the live call tell the same truth about what the person heard.
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { JOIN_HOW_LIVE_TEXT, JOIN_HOW_TEXT, JOIN_TEN_SECONDS_TEXT, JoinPanel } from '../../src/components/JoinPanel.tsx';

const announcement = () => screen.getByTestId('join-ten-seconds');

describe('the Join panel for a screen reader', () => {
  it('says nothing about time until 10 seconds are left, then says it once', () => {
    const { rerender } = render(<JoinPanel secondsLeft={25} requested={false} inBrowser onJoin={() => {}} />);
    const region = announcement();
    expect(region.getAttribute('aria-live')).toBe('polite');
    expect(region.textContent).toBe('');
    rerender(<JoinPanel secondsLeft={11} requested={false} inBrowser onJoin={() => {}} />);
    expect(announcement().textContent).toBe('');
    rerender(<JoinPanel secondsLeft={10} requested={false} inBrowser onJoin={() => {}} />);
    expect(announcement().textContent).toBe(JOIN_TEN_SECONDS_TEXT);
    // The same words from 10 down to 1, so the live region doesn't speak again each second.
    for (const s of [9, 5, 1]) {
      rerender(<JoinPanel secondsLeft={s} requested={false} inBrowser onJoin={() => {}} />);
      expect(announcement().textContent).toBe(JOIN_TEN_SECONDS_TEXT);
    }
  });

  it('says nothing while the Notice plays, after the count, or once the user joined', () => {
    const { rerender } = render(<JoinPanel secondsLeft={null} requested={false} inBrowser onJoin={() => {}} />);
    expect(announcement().textContent).toBe('');
    rerender(<JoinPanel secondsLeft={0} requested={false} inBrowser onJoin={() => {}} />);
    expect(announcement().textContent).toBe('');
    rerender(<JoinPanel secondsLeft={8} requested inBrowser onJoin={() => {}} />);
    expect(announcement().textContent).toBe('');
  });

  it('speaks once on the phone-ring panel too', () => {
    render(<JoinPanel secondsLeft={7} requested={false} inBrowser={false} byPhone onJoin={() => {}} />);
    expect(announcement().textContent).toBe(JOIN_TEN_SECONDS_TEXT);
  });

  it('tells the sample and the live call the same thing about what the person heard', () => {
    expect(JOIN_HOW_TEXT).toBe("They've been told an assistant is calling for you.");
    expect(JOIN_HOW_TEXT).toBe(JOIN_HOW_LIVE_TEXT);
    render(<JoinPanel secondsLeft={20} requested={false} inBrowser={false} onJoin={() => {}} />);
    expect(screen.getByText(JOIN_HOW_LIVE_TEXT)).toBeTruthy();
  });
});
