import { describe, expect, it } from 'vitest';
import { sha256 } from '../src/hash/sha256.ts';

// NIST example values, as listed in design.md ("Known-answer tests"):
// https://csrc.nist.gov/projects/cryptographic-standards-and-guidelines/example-values
function hex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function ascii(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

describe('sha256 known answers (NIST)', () => {
  it('hashes the empty message', () => {
    expect(hex(sha256(new Uint8Array(0)))).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
  });

  it('hashes "abc"', () => {
    expect(hex(sha256(ascii('abc')))).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });

  it('hashes the 448-bit message', () => {
    const message = ascii('abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq');
    expect(message).toHaveLength(56);
    expect(hex(sha256(message))).toBe('248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1');
  });

  it('hashes one million "a"', () => {
    const message = new Uint8Array(1_000_000).fill(0x61);
    expect(hex(sha256(message))).toBe('cdc76e5c9914fb9281a1c7e284d73e67f1809a48a497200e046d39ccc7112cd0');
  });
});
