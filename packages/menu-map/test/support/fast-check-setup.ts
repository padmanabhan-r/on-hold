// Vitest setupFiles entry for menu-map: the one shared fast-check setting.
// No property sets its own number of runs (Req 13.11).
import fc from 'fast-check';

export const NUM_RUNS = 200;

fc.configureGlobal({ numRuns: NUM_RUNS });
