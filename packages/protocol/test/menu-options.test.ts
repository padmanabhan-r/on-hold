import { describe, expect, it } from 'vitest';
import { DEMO_BILLING_MENU, DEMO_MAIN_MENU, parseMenuOptions } from '../src/index.ts';

describe('parseMenuOptions', () => {
  it('reads the Cobweb Lane main menu', () => {
    expect(parseMenuOptions(DEMO_MAIN_MENU.prompt)).toEqual([
      { key: '1', label: 'Report a power cut or flickering lights' },
      { key: '2', label: 'Billing and refunds' },
      { key: '3', label: 'Your meter is moving on its own' },
    ]);
  });

  it('reads the Cobweb Lane billing menu, ignoring its introduction', () => {
    expect(parseMenuOptions(DEMO_BILLING_MENU.prompt)).toEqual([
      { key: '1', label: 'A refund' },
      { key: '2', label: 'Pay a bill' },
      { key: '3', label: 'A bill sent to a former resident who still haunts the house' },
    ]);
  });

  it('reads "Press N for X" and mixed patterns in the order heard', () => {
    expect(
      parseMenuOptions('Press 1 for new orders. To change an order, press 2. If you have a complaint, press 3, or press 9 to hear this again.'),
    ).toEqual([
      { key: '1', label: 'New orders' },
      { key: '2', label: 'Change an order' },
      { key: '3', label: 'You have a complaint' },
      { key: '9', label: 'Hear this again' },
    ]);
  });

  it('reads several options in one sentence', () => {
    expect(parseMenuOptions('For sales, press 1 or for support, press 2.')).toEqual([
      { key: '1', label: 'Sales' },
      { key: '2', label: 'Support' },
    ]);
  });

  it('reads 0, star, hash and spoken keys', () => {
    expect(parseMenuOptions('Press 0 to speak to an operator.')).toEqual([{ key: '0', label: 'Speak to an operator' }]);
    expect(parseMenuOptions('To repeat this menu, press star. Press the pound key for the main menu. For stock, press nine.')).toEqual([
      { key: '*', label: 'Repeat this menu' },
      { key: '#', label: 'The main menu' },
      { key: '9', label: 'Stock' },
    ]);
  });

  it('keeps one option when the same key and label are heard twice', () => {
    expect(parseMenuOptions('For sales, press 1. For sales, press 1.')).toEqual([{ key: '1', label: 'Sales' }]);
  });

  it('returns [] for a prompt with no options', () => {
    expect(parseMenuOptions('Thank you for calling. Your call may be recorded.')).toEqual([]);
    expect(parseMenuOptions('')).toEqual([]);
  });

  it('returns [] when it is not sure', () => {
    expect(parseMenuOptions('For sales, press 1. For support, press 1.')).toEqual([]);
    expect(parseMenuOptions('Press 1 for sales, 2 for support, 3 for billing.')).toEqual([]);
    expect(parseMenuOptions('For sales or to pay, press 1.')).toEqual([]);
    expect(parseMenuOptions('Please press a key to continue.')).toEqual([]);
    expect(parseMenuOptions('For sales, press 1. Otherwise stay on the line and press when ready.')).toEqual([]);
  });
});
