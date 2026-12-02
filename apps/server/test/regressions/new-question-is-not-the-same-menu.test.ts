// Regression, from the owner's second Air India call (2 Dec 2026): after 2 for
// baggage, the line read its last option and then asked for a thirteen-digit
// ticket number. The engine took that for the baggage menu still reading,
// decided the key had been ignored and pressed 2 again, into the ticket number;
// Air India said an error occurred and hung up. A new question is a new prompt.
import { describe, expect, it } from 'vitest';
import { sameMenu } from '../../src/calls/reduce.ts';

const BAGGAGE =
  'To inquire about booking, please press one. For baggage-related information, press two. For refunds, press three. For check-in assistance, press four.';

describe('the same menu, or a new prompt', () => {
  it('is a new prompt when the line asks for something after reading options', () => {
    expect(sameMenu(BAGGAGE, 'To share your feedback, press five. Please enter your thirteen-digit ticket number.')).toBe(false);
    expect(sameMenu(BAGGAGE, 'Please enter your 13 digit ticket number followed by the hash key.')).toBe(false);
  });

  it('is the same menu when the line only goes on reading it or asks for a key again', () => {
    expect(sameMenu(BAGGAGE, 'To share your feedback, press five.')).toBe(true);
    expect(sameMenu(BAGGAGE, 'For refunds, press three. For check-in assistance, press four.')).toBe(true);
    expect(sameMenu(BAGGAGE, 'Sorry, that was an invalid entry. Please try again.')).toBe(true);
  });
});
