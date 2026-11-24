// Every menu-map property runs through checkProperty. fast-check's global
// settings can't hold a replay path, so a replay goes through here (Req 13.10).
// To replay a failure: FC_SEED=<seed> FC_PATH=<path> pnpm vitest run -t "<property title>"
import fc from 'fast-check';

export interface Replay {
  readonly seed: number;
  readonly path: string;
}

type Env = Readonly<Record<string, string | undefined>>;

// Returns { seed, path } only when both FC_SEED and FC_PATH are set.
export function replay(env: Env = process.env): Replay | undefined {
  const seedText = env['FC_SEED'];
  const path = env['FC_PATH'];
  if (seedText === undefined || seedText === '' || path === undefined || path === '') {
    return undefined;
  }
  const seed = Number(seedText);
  if (!Number.isSafeInteger(seed)) {
    throw new Error(`FC_SEED must be an integer, got "${seedText}"`);
  }
  return { seed, path };
}

export function checkProperty<Ts>(property: fc.IProperty<Ts>): void {
  fc.assert(property, replay());
}
