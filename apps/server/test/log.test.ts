// Phone numbers reach a log only as Masked_Numbers (safety.md, Req 4.10).
import { describe, expect, it } from 'vitest';
import { createLogger, maskNumber, maskPhoneNumbers } from '../src/log.ts';

const digits = (n: number): string => '7'.repeat(n - 2) + '42';

describe('log masking', () => {
  it('keeps at most the last two digits of a number', () => {
    expect(maskNumber(`+1${digits(10)}`)).toBe(`+${'*'.repeat(9)}42`);
    expect(maskPhoneNumbers(`called +1 ${digits(10).slice(0, 3)}-${digits(10).slice(3, 6)}-${digits(10).slice(6)} today`)).toBe(
      `called +* ***-***-**42 today`,
    );
  });

  it('masks numbers in every logged line but leaves the timestamp alone', () => {
    const lines: string[] = [];
    createLogger((line) => lines.push(line)).info(`from +1${digits(10)}`, { to: `+1${digits(10)}` });
    expect(lines[0]).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(lines[0]).not.toMatch(/7{3}/);
    expect(lines[0]).toContain('*42');
  });
});
