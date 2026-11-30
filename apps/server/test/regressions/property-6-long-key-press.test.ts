// Shrunk counterexample of Property 6 (call-engine Req 11.8), found while
// building task 4: the Fast_Model chose a Key_Action of sixteen digits, the
// engine pressed it and sent it, unmasked, in a key pressed Call_Event. The
// engine now refuses any Key_Action longer than a menu option takes.
import { expect, it } from 'vitest';
import { EngineDriver, type Command } from '../support/engine-driver.ts';
import { allSixHold, noFullNumberInALog } from '../support/safety-checks.ts';

const COMMANDS: Command[] = [{"k":"start","anon":0,"company":0,"reason":0,"saved":false},{"k":"end","call":0,"own":false},{"k":"clip","call":0,"which":0},{"k":"answer","call":0,"variant":0},{"k":"stt","call":0,"text":0},{"k":"answer","call":0,"variant":0},{"k":"auto","call":0,"variant":40},{"k":"auto","call":0,"variant":0},{"k":"frames","call":0,"n":1,"silent":false},{"k":"auto","call":0,"variant":0},{"k":"auto","call":0,"variant":0},{"k":"auto","call":0,"variant":0},{"k":"auto","call":0,"variant":0},{"k":"auto","call":0,"variant":0},{"k":"frames","call":0,"n":1,"silent":false},{"k":"auto","call":0,"variant":72},{"k":"start","anon":0,"company":0,"reason":0,"saved":false},{"k":"auto","call":0,"variant":0},{"k":"browser","call":0,"status":0,"stale":false},{"k":"auto","call":0,"variant":0},{"k":"auto","call":0,"variant":0}];

it('Feature: call-engine, Property 6 regression: a sixteen-digit Key_Action is never pressed or sent', () => {
  const driver = new EngineDriver().run(COMMANDS);
  noFullNumberInALog(driver);
  allSixHold(driver);
  const keys = driver.steps.flatMap((s) => s.effects.flatMap((e) => (e.kind === 'keyUpdate' ? [e.keys] : [])));
  expect(keys.every((k) => k.length <= 6)).toBe(true);
});
