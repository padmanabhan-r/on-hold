// The numbers the Kiro page shows, as the build hands them over. They are
// counted from the repository by scripts/kiro-counts.ts (`pnpm kiro:counts`)
// when the app is built, never typed by hand (call-engine task 26).

export interface KiroSpecCount {
  readonly name: string;
  readonly requirements: number;
  readonly acceptanceCriteria: number;
  readonly properties: number;
}

export interface KiroPageCounts {
  readonly specs: readonly KiroSpecCount[];
  readonly requirements: number;
  readonly acceptanceCriteria: number;
  readonly properties: number;
  readonly tests: number;
  readonly testFiles: number;
  readonly propertyTestFiles: number;
  readonly replayTestFiles: number;
  readonly hooks: number;
  readonly steering: number;
  readonly agents: number;
  readonly mcpTools: number;
  readonly powers: readonly string[];
  readonly ledger: {
    readonly hookRuns: number;
    readonly passes: number;
    readonly findings: number;
    readonly blocks: number;
    readonly reviews: number;
  };
}
