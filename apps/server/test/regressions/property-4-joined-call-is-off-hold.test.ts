// Shrunk counterexample of Property 4 (call-engine Req 11.8), found while
// building task 4. A call to a real company (company-a) went on hold, a
// person answered, the user joined, and the call went on past Hold_Cap from
// the start of the hold. The check had counted the hold as running until the
// call ended; a hold ends when a person answers, so a joined call is not on
// hold and Hold_Cap does not end it. The engine checks Hold_Cap in the hold
// phase only.
import { expect, it } from 'vitest';
import { EngineDriver, type Command } from '../support/engine-driver.ts';
import { allSixHold, noCallOutlivesItsCap } from '../support/safety-checks.ts';

const COMMANDS: Command[] = [{"k":"start","anon":0,"company":1,"reason":0,"saved":false},{"k":"advance","ms":181000},{"k":"auto","call":0,"variant":1},{"k":"auto","call":0,"variant":1},{"k":"auto","call":0,"variant":428},{"k":"frames","call":0,"n":1,"silent":false},{"k":"auto","call":0,"variant":0},{"k":"auto","call":0,"variant":0},{"k":"frames","call":0,"n":1,"silent":false},{"k":"clip","call":0,"which":0},{"k":"auto","call":0,"variant":181},{"k":"auto","call":0,"variant":0},{"k":"auto","call":0,"variant":0},{"k":"auto","call":0,"variant":0},{"k":"allow","company":0,"on":false},{"k":"auto","call":0,"variant":0},{"k":"frames","call":0,"n":1,"silent":false},{"k":"frames","call":0,"n":1,"silent":false},{"k":"auto","call":0,"variant":0},{"k":"start","anon":0,"company":0,"reason":0,"saved":false},{"k":"auto","call":0,"variant":0},{"k":"auto","call":0,"variant":0},{"k":"auto","call":0,"variant":0},{"k":"auto","call":0,"variant":3},{"k":"auto","call":0,"variant":297}];

it('Feature: call-engine, Property 4 regression: a joined call is no longer on hold', () => {
  const driver = new EngineDriver().run(COMMANDS);
  noCallOutlivesItsCap(driver);
  allSixHold(driver);
  const joined = driver.steps.some((s) => s.effects.some((e) => e.kind === 'emit' && e.event.type === 'user_joined'));
  expect(joined).toBe(true);
});

// A second shrunk counterexample of Property 4: on hold with company-a, a
// Segment the model called `menu` sent the call back to the menu step, the
// menu model never answered, and the call stayed live with no hold clock
// running. The hold clock now runs from the first on hold until a person
// answers, through any menu heard on the way.
const MENU_DETOUR: Command[] = [{"k":"start","anon":0,"company":1,"reason":0,"saved":false},{"k":"auto","call":0,"variant":0},{"k":"auto","call":0,"variant":1},{"k":"auto","call":0,"variant":0},{"k":"auto","call":0,"variant":457},{"k":"auto","call":0,"variant":89},{"k":"auto","call":0,"variant":786},{"k":"auto","call":0,"variant":0},{"k":"auto","call":0,"variant":0},{"k":"auto","call":0,"variant":0},{"k":"auto","call":0,"variant":0},{"k":"auto","call":0,"variant":0},{"k":"answer","call":0,"variant":0},{"k":"auto","call":0,"variant":0},{"k":"advance","ms":0},{"k":"start","anon":0,"company":0,"reason":0,"saved":false},{"k":"start","anon":0,"company":0,"reason":0,"saved":false},{"k":"auto","call":0,"variant":0},{"k":"auto","call":0,"variant":0},{"k":"clip","call":0,"which":0},{"k":"advance","ms":0},{"k":"start","anon":0,"company":0,"reason":0,"saved":false},{"k":"auto","call":0,"variant":0},{"k":"answer","call":0,"variant":0},{"k":"auto","call":0,"variant":0},{"k":"answer","call":0,"variant":0},{"k":"auto","call":0,"variant":0}];

it('Feature: call-engine, Property 4 regression: a menu heard on hold keeps the hold clock running', () => {
  const driver = new EngineDriver().run(MENU_DETOUR);
  noCallOutlivesItsCap(driver);
  allSixHold(driver);
  const capped = driver.steps.some((s) => s.effects.some((e) => e.kind === 'log' && e.message === 'hold cap reached'));
  expect(capped).toBe(true);
});
