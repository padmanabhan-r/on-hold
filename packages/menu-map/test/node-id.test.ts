import { describe, expect, it } from 'vitest';
import { childNodeId, startNodeId } from '../src/node-id.ts';

// design.md, "Tie rules", worked example: company demo-haunted-helpline.
describe('Node_Ids of the worked example', () => {
  const start = startNodeId('demo-haunted-helpline');
  const prompt = childNodeId(start, { kind: 'connect' }, { kind: 'prompt', text: 'press 1 for refunds' });
  const key1 = { kind: 'key', keys: '1' } as const;

  it('gives the Start_Node id', () => {
    expect(start).toBe('b595f28c8fe477452d658670096c622b');
  });

  it('gives the prompt "press 1 for refunds" after connect', () => {
    expect(prompt).toBe('bfc7dc9f55cae58e997de3796699b047');
  });

  it('gives the same prompt id for the wordings of calls A and C', () => {
    for (const text of ['Press one for refunds.', 'PRESS 1 FOR REFUNDS']) {
      expect(childNodeId(start, { kind: 'connect' }, { kind: 'prompt', text })).toBe(prompt);
    }
  });

  it('gives queue after key 1', () => {
    expect(childNodeId(prompt, key1, { kind: 'outcome', outcome: 'queue' })).toBe('0adf7ee0b096e35a5ab62c07f6c9ce3a');
  });

  it('gives person after key 1', () => {
    expect(childNodeId(prompt, key1, { kind: 'outcome', outcome: 'person' })).toBe('caacae6ec6d21170cfb28f249bff353e');
  });
});
