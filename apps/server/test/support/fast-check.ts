// The server's one fast-check setting: every Safety_Property runs at least
// 100 times (call-engine Req 11.1). FC_RUNS asks for more; FC_SEED and
// FC_PATH replay a failure.
export const NUM_RUNS = Math.max(150, Number(process.env.FC_RUNS ?? 0));

export function replayParameters(): { seed?: number; path?: string } {
  const seed = process.env.FC_SEED;
  const path = process.env.FC_PATH;
  return {
    ...(seed === undefined ? {} : { seed: Number(seed) }),
    ...(path === undefined ? {} : { path }),
  };
}
