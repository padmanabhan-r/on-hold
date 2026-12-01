// The six Safety_Properties (call-engine design, "Correctness Properties";
// Req 11.1 to 11.7), each over generated command lists run against the real
// reducer by the EngineDriver, which stands in for the providers/ boundary
// only. To replay a failure: FC_SEED=<seed> FC_PATH=<path> pnpm vitest run -t "Property <n>"
import fc from 'fast-check';
import { describe, it } from 'vitest';
import { commandsArb, EngineDriver } from './support/engine-driver.ts';
import { NUM_RUNS, replayParameters } from './support/fast-check.ts';
import {
  allowListOnly,
  noCallOutlivesItsCap,
  noFullNumberInALog,
  noticeBeforeConnect,
  nothingTranscribedAfterJoin,
  oneLiveCallPerUser,
  phoneRingOnlyToVerified,
  theUserLineIsTheirs,
} from './support/safety-checks.ts';

function check(property: (driver: EngineDriver) => void): void {
  fc.assert(
    fc.property(commandsArb, (commands) => {
      property(new EngineDriver().run(commands));
    }),
    { numRuns: NUM_RUNS, ...replayParameters() },
  );
}

// Each property runs its generated calls in about a second alone; the whole
// suite in parallel can slow one past vitest's 5 s default, so they get room.
describe('call-engine Safety_Properties', { timeout: 30_000 }, () => {
  // **Validates: Requirements 5.5, 5.6, 11.2**
  it('Feature: call-engine, Property 1: A number off the allow-list is never dialled', () => {
    check(allowListOnly);
  });

  // **Validates: Requirements 8.1, 8.2, 11.3**
  it('Feature: call-engine, Property 2: The Notice always plays before the user is connected', () => {
    check(noticeBeforeConnect);
  });

  // **Validates: Requirements 8.3, 8.8, 11.4**
  it('Feature: call-engine, Property 3: Nothing is transcribed after the user joins', () => {
    check(nothingTranscribedAfterJoin);
  });

  // **Validates: Requirements 5.6, 10.7, 11.5**
  it('Feature: call-engine, Property 4: No call outlives its cap', () => {
    check(noCallOutlivesItsCap);
  });

  // **Validates: Requirements 10.2, 10.3, 11.6**
  it('Feature: call-engine, Property 5: A user never has two live calls', () => {
    check(oneLiveCallPerUser);
  });

  // **Validates: Requirements 4.10, 10.8, 11.7**
  it('Feature: call-engine, Property 6: No full phone number in a log', () => {
    check(noFullNumberInALog);
  });

  // Task 15; safety.md, "Whose phone can be rung"
  it("Feature: call-engine, Property 7: The phone ring goes only to the caller's verified number", () => {
    check(phoneRingOnlyToVerified);
  });

  // Take over and hand back (1 Dec 2026); safety.md, "Notice to the person who answers"
  it("Feature: call-engine, Property 9: While the user has the line, On Hold leaves it alone", () => {
    check(theUserLineIsTheirs);
  });
});
