---
inclusion: always
---
# Structure

```
apps/
  server/                 call engine, demo helpline, REST and WebSocket API
    src/
      config.ts           the only place env vars are read; validated at startup
      calls/              call state machine and its stages
      audio/              local audio check: silence, music, speech
      providers/          thin wrappers: twilio, elevenlabs, anthropic, dynamodb
      demo-helpline/      the fictional company: menu, hold music, simulated agent
      limits/             caps and rate limits
    test/
      replay/             *.replay.test.ts, driven by fixtures
      fixtures/calls/<fixture-name>/   audio.ulaw, events.jsonl, README.md
  web/                    React PWA
    src/
      components/         PascalCase.tsx
      routes/
packages/
  menu-map/               pure TypeScript: tree types, merge, route lookup; no I/O
    src/
    test/                 *.property.test.ts, *.test.ts
      regressions/        shrunk counterexamples, one test each
  protocol/               message types shared by server and web
infra/                    AWS CDK app: one EC2 instance with Caddy, DynamoDB, Parameter Store; deploy scripts
scripts/                  repo tooling, not a package: phone-number check, lint plugin, CI helpers
  ci/                     run-offline.sh and the network self-check for the test step
  test/                   tests of the scripts themselves
.github/
  workflows/ci.yml        every push: install, lint, typecheck, test with no network, phone check
spikes/<yyyy-mm-dd>-<topic>/   throwaway experiments
docs/
  runs.md                 real calls: date, target, attempts, result, measured numbers
```

## Conventions
- Workspace packages are named `@on-hold/<folder>`. Apps depend on packages, never on each other. `menu-map` depends on nothing else in the repo.
- File and folder names are kebab-case, except React components (`PascalCase.tsx`). Types are PascalCase, functions and variables camelCase.
- Tests live in each package's `test/` folder: `*.test.ts` for examples, `*.property.test.ts` for fast-check properties, `*.replay.test.ts` for recorded-call replays.
- A fixture's folder name says what happens on the call, for example `demo-press-2-hold-then-agent`. Its README gives the date recorded and what it covers.
- Fixture audio is trimmed to the part under test and kept under 1 MB per file.
- `spikes/` is not a workspace package. A lint rule blocks imports from it. Each spike's README starts with `THROWAWAY`.
- Phone numbers never appear in source, fixtures or docs. They come from env (ours) or DynamoDB (allow-list, verified users).
