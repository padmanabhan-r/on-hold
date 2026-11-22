---
inclusion: always
---
# Testing

## Menu map: property-based tests
- `packages/menu-map` (the tree and its merge) is tested with fast-check properties. Start with:
  - merging the same path twice changes nothing;
  - no merge ever loses a branch that was already known;
  - the saved route to a department is always a path that exists in the tree.
- Add a property for each new rule a spec gives the tree.
- Keep every shrunk counterexample as a regression test in `test/regressions/`.

## Call flow: replayed calls
- The call flow is tested by replaying recorded calls to the demo helpline: audio, Twilio events, and the recorded speech-to-text and model responses.
- Replay runs with no keys and no network, so it runs in CI.
- Only the outside services (Twilio, ElevenLabs, Anthropic, DynamoDB) are replaced, at the `providers/` boundary, by fakes that play back the fixture. The call engine itself is never mocked.

## Fixtures
- Fixture recordings come only from our own demo helpline. A real person's voice is never committed.
- Fixtures hold no phone numbers and no keys.

## Replay is not enough
- A call-flow feature is done only when it has worked on a real call to the demo helpline.
- Write that run down in `docs/runs.md`: date, number of attempts, result (for example "3 of 4 reached the agent").

## Rules
- Never weaken, skip or delete a failing test to make it pass.
- Never special-case test inputs. Never mock the thing under test.
- If a property fails, fix the code, or show the counterexample and explain why the property is wrong, then wait for a decision.
- Report measured numbers from real runs: seconds, successes out of attempts, cost. Never present an estimate as a result; label any estimate as one.
