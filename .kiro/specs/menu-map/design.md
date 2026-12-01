# Design Document: menu-map

## Overview

`@on-hold/menu-map` is a pure TypeScript library. It holds one company's phone menu as a tree, merges each call's path into it, finds a saved route to a department, scores how far to trust that route, builds the plain data the live menu map draws, and saves and loads the tree as JSON. It does no I/O, reads no clock and uses no randomness.

This spec also sets up the repository: the pnpm workspace, TypeScript, Vitest with fast-check, ESLint with the boundary rules, the phone-number check and the GitHub Actions workflow.

There is no UI in this spec, so Impeccable is not used here. The `pwa` spec draws the Map_View this package produces.

### Main design decisions

| Decision | Choice | Why |
|---|---|---|
| Tree shape in memory | Plain frozen object: `companyId`, `nodes[]`, `edges[]`, always in one canonical order | Tree_Equality becomes deep equality; the Serializer writes the canonical order as it is |
| Text matching | Equality of a Normal_Form (defined step by step below), with Greek final sigma folded after lower-casing | Transitive, so content-based Node_Ids and order-free merging work (Req 3.14, 3.15); the sigma step keeps Req 3.2 true for Greek |
| Node_Id | First 128 bits of SHA-256 over a length-prefixed record, as 32 lowercase hex characters, SHA-256 written in plain TypeScript | Req 4.6 needs ids from content; Req 12.3 bans `crypto` and Node built-ins |
| Matching an existing child | Compute the child's Node_Id and look it up, then confirm the stored content matches | One rule for reuse, id and the "no matching siblings" invariant |
| Stored phrase on a speech Edge | The phrase from the latest hearing, ties broken by code-unit order | Req 3.8; keeps merging order-free (Req 4.10) |
| Company_Id errors | `invalid_company_id` naming the first broken rule (a)–(f), then a separate `company_mismatch` | Req 1.12, 2.13, 2.15; neither error holds the value |
| Node_Id collision | Reported in a separate `collision` field holding a Collision_Report, never as a Limit_Report | Req 4.6, 11.9 |
| Current_Branch tie rule | Smaller child Node_Id | Uses only stored values; never First_Heard, which a late old call can change (Req 5.10) |
| Trust_Score | `c × H / (H + age)`, H = 30 days | Built from IEEE 754 operations that are monotone, so Req 7.3 and 7.4 hold exactly, not just nearly |
| Loader | Own iterative JSON reader, then a version reader, then structure and limit checks in the order of Req 10.15 | No stack overflow on deep nesting; field order as written in the text |
| Limits | Depth 12, children 16, text 160 code points, labels 4, nodes 50 | Worst-case JSON is 300,543 bytes, under a 360,000-byte budget inside DynamoDB's 400 KB item |
| Network block in CI | `sudo unshare --net` around `pnpm test`, with an online and offline self-check | Blocks IPv4, IPv6 and DNS together; plain sudo works on hosted runners; unprivileged namespaces are restricted on Ubuntu 24.04 |
| Lint | ESLint 10 flat config: core `no-restricted-*` rules, plus a small local plugin for import boundaries and JSON checks | The core rules cover globals and properties; the local rule covers `import()`, `require()` and path resolution exactly as Req 15 states |
| TypeScript version | 6.0.3, not 7.0.2 | typescript-eslint 8.73.0 accepts `typescript >=4.8.4 <6.1.0` |

### Conflicts found in the requirements (settled)

Writing the design turned up six conflicts in the earlier wording of requirements.md. The User approved the resolution of each, and requirements.md now states it in the criteria named in the last column. The design follows those criteria.

| Earlier wording | Conflict | Resolution | Now stated in |
|---|---|---|---|
| 3.2 against 3.11, 3.16, 3.17 | Punctuation and apostrophes decide whether a number word or key name is a whole word. "one-two" holds the digit sequence `12` and "onetwo" holds none; "'one" holds none and "one" holds `1`. The old 3.2 called each pair the same; 3.11 called them different. | Digits win. 3.2's punctuation and apostrophe clauses don't apply to a mark directly before or after a whole-word number word or key name, nor to a mark whose adding or removing would make or unmake one. Criteria 3.11 and 3.14 to 3.18 decide those pairs. | Req 3.2 |
| 3.8 against 4.10 (and 4.8) | Keeping the phrase already stored on a speech Edge made the stored phrase depend on which of two Diverging_Paths was merged first. | The Edge keeps the phrase from the latest Path_Step Time_Value, ties broken by UTF-16 code-unit order. Two Speech_Actions are the same Action when the Text_Matcher judges their phrases the same. | Req 3.8, 3.9 (and 4.8) |
| 1.12 against 2.13 | A Call_Path with an invalid Company_Id was also a Company_Id mismatch. | The Merge returns `invalid_company_id` naming the first broken rule, checked before a separate `company_mismatch` code. Neither error holds the value. | Req 1.12, 2.13, 2.15 |
| 11.9 and Node_Id collisions | A Node_Id collision is not a Limit, so it couldn't be a Limit_Report, but it had to be reported. | The Merge_Result has a separate `collision` field holding a Collision_Report, null otherwise. The Limit_Report list is unchanged. | Req 11.9, 4.6 |
| 11.4 and trimming | A text of 160 white-space characters followed by a word would have been cut to white space only, which 2.9 rejects. | The Merge trims leading and trailing white space before cutting, and counts length after trimming. | Req 11.4 |
| 11.8 against 17.11 | 11.8 needs a Key_Action longer than Max_Text_Length; 17.11 limits generators to 1–6 presses. | Example tests build the long key string at test time with `repeat`. No generator produces it. | Req 11.8 |

### Facts checked against outside documentation

Checked on 23 Nov 2026. Each link is cited again where it is used.

- DynamoDB's largest item is 400 KB, counting the UTF-8 bytes of attribute names and of values. The figure is on the [constraints page](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/Constraints.html). The [service quotas page](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/ServiceQuotas.html) no longer states it. Sizes per type are on [item sizes and formats](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/CapacityUnitCalculations.html). Neither page says whether a KB is 1,000 or 1,024 bytes, so this design takes 400,000 bytes.
- GitHub-hosted Linux runners use passwordless sudo ([hosted runners](https://docs.github.com/en/actions/reference/runners/github-hosted-runners)). `jobs.<job_id>.timeout-minutes` takes a whole number of minutes ([workflow syntax](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax)). GitHub recommends `if: ${{ !cancelled() }}` to run a step whatever happened before it ([expressions](https://docs.github.com/en/actions/reference/workflows-and-actions/expressions)).
- `actions/setup-node` reads the Node version from `package.json` (`volta.node`, then `devEngines.runtime`, then `engines.node`) when `node-version-file: package.json` is set ([advanced usage](https://github.com/actions/setup-node/blob/main/docs/advanced-usage.md)). `pnpm/action-setup` reads the pnpm version from `packageManager` when `version` is not given ([README](https://github.com/pnpm/action-setup)).
- pnpm always fails an install when a project (not a dependency) declares an `engines` range the running Node doesn't meet, whatever `engineStrict` says. `managePackageManagerVersions` (default on) runs the pnpm version named in `packageManager` ([pnpm settings](https://pnpm.io/10.x/settings)).
- Ubuntu 24.04 restricts unprivileged user namespaces through AppArmor, so a network namespace needs root. Third-party reports confirm it ([example](https://github.com/binpash/try/issues/198)); I found no GitHub page that states it for the runner image. `unshare` and `setpriv` are from util-linux ([unshare](https://man7.org/linux/man-pages/man1/unshare.1.html), [setpriv](https://man7.org/linux/man-pages/man1/setpriv.1.html)). **Not verified on a runner yet.** The self-check in `run-offline.sh` proves it on the first CI run.
- Vitest treats every folder a `projects` glob matches as a project, even with no config file in it ([projects](https://vitest.dev/guide/projects)). That is why the root config lists only folders that hold a `package.json`. `passWithNoTests` defaults to false, so a run with no test files fails ([config](https://vitest.dev/config/passwithnotests)).
- fast-check's global settings exclude `path` ([global settings](https://fast-check.dev/docs/configuration/global-settings/); checked in the 4.11.0 type definitions). Replaying a seed and path therefore goes through a shared wrapper, not global settings.
- TypeScript 6.0 makes `strict` the default ([announcement](https://devblogs.microsoft.com/typescript/announcing-typescript-6-0/)). TypeScript 7.0 ships no programmatic API yet, and typescript-eslint 8.73.0 declares `typescript >=4.8.4 <6.1.0` ([npm](https://www.npmjs.com/package/typescript-eslint)).
- Node.js 24 runs `.ts` files by stripping types, without a flag ([Node 24 TypeScript](https://nodejs.org/docs/latest-v24.x/api/typescript.html)). The press-keys spike already runs this way on Node 24.9.
- SHA-256 is defined in [FIPS 180-4](https://csrc.nist.gov/pubs/fips/180-4/upd1/final). Known-answer values come from [NIST example values](https://csrc.nist.gov/projects/cryptographic-standards-and-guidelines/example-values) and the [CAVP SHA test vectors](https://csrc.nist.gov/projects/cryptographic-algorithm-validation-program/secure-hashing).
- JSON follows [RFC 8259](https://www.rfc-editor.org/rfc/rfc8259); `JSON.stringify` escapes lone surrogates as `\uXXXX` ([ECMAScript](https://tc39.es/ecma262/#sec-json.stringify)). Unicode normalisation forms are in [UAX #15](https://www.unicode.org/reports/tr15/); character properties in [UAX #44](https://www.unicode.org/reports/tr44/).
- `String.prototype.toLowerCase` applies Unicode's toLowercase with the locale-insensitive mappings of `UnicodeData.txt` and `SpecialCasing.txt`. Its Note 1 says the method is context-sensitive ([ECMAScript](https://tc39.es/ecma262/#sec-string.prototype.tolowercase)).
- `SpecialCasing.txt` has one language-insensitive conditional mapping: U+03A3 Σ with the condition Final_Sigma. Every other conditional entry carries a language tag: `lt` (After_Soft_Dotted, More_Above, and the Ì, Í, Ĩ entries) or `tr`/`az` (U+0130, After_I, Not_Before_Dot). This holds in version 18.0.0, the latest ([latest](https://www.unicode.org/Public/UCD/latest/ucd/SpecialCasing.txt)), and in 16.0.0, the version Node 24.9 uses ([16.0.0](https://www.unicode.org/Public/16.0.0/ucd/SpecialCasing.txt)). The Final_Sigma context and the case-ignorable characters are defined in the core specification, section 3.13, D136 and Table 3-17 ([chapter 3](https://www.unicode.org/versions/Unicode18.0.0/core-spec/chapter-3/)).

Measured in a scratch folder outside the repository, on this machine (Node 24.9.0, pnpm 10.33.2):
- `pnpm install` of the exact versions below finished with no peer or build-script warnings.
- Vitest 5.1.1 ran a failing fast-check 4.11.0 property and printed the test title, `seed`, `path`, the counterexample and the shrink count.
- ESLint 10.15.0 with the core rules below flagged `Date.now`, `const { now } = Date`, `Math.random`, `new Date()`, `Date()`, `globalThis.fetch`, `globalThis['console']`, `console`, `setTimeout` and `crypto` once each, and did not flag `new Date(5)`. A local JSON rule on a `package.json` reported the line of a `dependencies` entry.
- Over every code point, in Node 24.9's Unicode data: NFC, NFD, `toLowerCase` and `toUpperCase` never turn a character that isn't `0`–`9` into one of `0`–`9`. A digit followed by any of the 2,501 combining marks keeps its digit under NFC. `toLowerCase` is idempotent and never turns a letter or mark into anything else.
- Node 24.9 reports Unicode 16.0 (ICU 77.1). `"ΟΔΟΣ,ΑΒ".toLowerCase()` gives `οδος,αβ` (final `ς`, U+03C2), and `"ΟΔΟΣΑΒ".toLowerCase()` gives `οδοσαβ` (`σ`, U+03C3). After deleting punctuation they are `οδοςαβ` and `οδοσαβ`. With `ς` turned into `σ` after lower-casing, both are `οδοσαβ`. `"ΟΔΟΣ.ΑΒ"` lower-cases to `οδοσ.αβ`, because `.` is case-ignorable and `,` is not.
- Only Σ, σ and ς lower-case to a string holding σ or ς. All 855 code points of category P lower-case to themselves.
- With `ς` turned into `σ` after `toLowerCase`, lower-casing is per code point. For every code point c and each pair x, y from a list of 12 contexts (A, Σ, α, `'`, `.`, U+0301, space, `1`, İ, I, i, Ì), lower-casing x c y equals lower-casing x, c and y one at a time and joining them: 160,432,128 checks, no difference, 41 s. Without the sigma step, a 6-template check over every code point finds 2,238,035 differences. With it, the same check finds none, in 2.3 s.
- Lower-casing commutes with NFD per code point: for every code point c, NFC(lower(c)) equals NFC(lower(NFD(c))).
- A throwaway prototype of the Normal_Form and of the punctuation rule in `variantArb` (outside the repository) inserted 257,840 marks at allowed places in random `menuTextArb`-style texts. With step 3, every pair kept its Normal_Form. Without step 3, 6,458 pairs differed. 56% of the marks landed inside a word.
- The phone-number patterns below, run over the 90 tracked files, match exactly one line: the example number in `.env.example`.

## Architecture

### Repository layout

```
.github/workflows/ci.yml        push to any branch: install, lint, typecheck, test (offline), phone check
package.json                    private root: packageManager, engines, scripts
pnpm-workspace.yaml             packages: apps/*, packages/*; engineStrict
pnpm-lock.yaml                  the one lockfile for the workspace
tsconfig.base.json              shared strict compiler options
tsconfig.json                   root: type-checks scripts/ and the config files
eslint.config.js                flat config, ignores spikes/**
vitest.config.ts                projects: every apps/* and packages/* folder with a package.json, plus the root "repo" project
scripts/
  check-phone-numbers.ts        Phone_Number_Check (run by CI and by pnpm check:phones)
  ci/run-offline.sh             runs a command in a network namespace with only loopback
  ci/assert-network.ts          online/offline self-check used by run-offline.sh
  eslint/plugin.js              local ESLint rules (import boundaries, JSON checks)
  test/*.test.ts                tests for the scripts and lint rules ("repo" Vitest project)
packages/menu-map/
  package.json                  @on-hold/menu-map; exports ./src/index.ts; devDependencies only
  tsconfig.json                 src only, lib ES2024, types []
  tsconfig.test.json            src and test, types ["node"]
  src/                          see below
  test/                         *.test.ts, *.property.test.ts, support/, samples/, regressions/
spikes/                         not in the workspace; ignored by lint, typecheck and test
```

`structure.md` does not list `scripts/` or `.github/`. They are needed for the CI and lint work in this spec. Updating `structure.md` to show them is a steering change for the User to approve.

The spike in `spikes/2026-11-23-press-keys/` keeps its own `package.json` and lockfile and is installed with `pnpm install --ignore-workspace`. It is outside `pnpm-workspace.yaml`, outside the Vitest projects, outside every tsconfig and ignored by ESLint (Req 13.1, 15.7). The Phone_Number_Check still scans it, and it passes today.

### Module layout of `packages/menu-map/src`

```
index.ts                public exports only
limits.ts               Limits, CURRENT_SCHEMA_VERSION, trust constant
types.ts                public types
result.ts               Result<T, E>
company-id.ts           Company_Id validation
text/normal-form.ts     normalForm(), sameText(), lowerFold()
text/word-lists.ts      number words, key names, contractions, filler words
text/code-points.ts     code-point length, cut to n code points
hash/sha256.ts          SHA-256 over a Uint8Array, plain TypeScript
node-id.ts              hash input record, startNodeId(), childNodeId()
path/validate.ts        Path_Error checks (Req 2), in the order of Req 2.15
path/prepare.ts         trim, cut, label clean-up, Limit_Reports for text
tree/index.ts           TreeIndex: maps built from a MenuTree for one call
tree/canonical.ts       canonical order, deep freeze
tree/equal.ts           treesEqual()
merge.ts                merge()
branch-status.ts        currentBranches(), branchStatus()
route.ts                findRoute()
trust.ts                trustScore()
map-view.ts             buildMapView()
schema/json-reader.ts   iterative JSON reader with ordered members and a depth cap
schema/serialize.ts     serializeTree()
schema/load.ts          loadTree(): error order of Req 10.15, version dispatch
schema/v1.ts            Schema_Version 1 shape reader
schema/structure.ts     invalid_tree and limit_exceeded checks
```

```mermaid
graph TD
  index --> merge & route & mapView[map-view] & serialize & load & branchStatus[branch-status] & normalForm[text/normal-form] & equal[tree/equal]
  merge --> validate[path/validate] & prepare[path/prepare] & nodeId[node-id] & treeIndex[tree/index] & canonical[tree/canonical]
  route --> branchStatus & trust & normalForm
  mapView --> validate & prepare & nodeId & branchStatus & treeIndex
  load --> reader[schema/json-reader] & v1[schema/v1] & structure[schema/structure]
  structure --> nodeId & treeIndex & canonical
  nodeId --> sha[hash/sha256] & normalForm
  prepare --> codePoints[text/code-points]
  validate --> companyId[company-id]
```

Every module is pure. `src/` imports nothing outside `packages/menu-map/src` and no Node built-in.

### How the server uses it

```mermaid
sequenceDiagram
  participant Engine as Call engine (call-engine spec)
  participant MM as menu-map
  participant DB as DynamoDB (server)
  Engine->>DB: get tree item for company
  DB-->>Engine: JSON text
  Engine->>MM: loadTree(text)
  Engine->>MM: findRoute(tree, "refunds", now)
  MM-->>Engine: Saved_Route or No_Route
  loop each new Path_Step during the call
    Engine->>MM: merge(tree, pathSoFar)
    MM-->>Engine: tree, Limit_Reports
    Engine->>MM: buildMapView(tree, pathSoFar)
    MM-->>Engine: Map_View for the web app
  end
  Engine->>MM: serializeTree(tree)
  Engine->>DB: put tree item
```

Merging the path so far after each step ends where merging once ends (Req 4.11), so the live map and the stored tree agree.

**A voice assistant is one Prompt_Node (1 Dec 2026, from the real Apple and Marriott calls).** A line that asks questions out loud changes its wording, and On Hold's spoken answers change, from call to call, so recording each question as a Prompt_Node reached by a Speech_Action gave every call its own branch (the owner saw "two main menus" after the second call to Apple). The callers of this package now record the whole spoken exchange as one Prompt_Node whose text is the reserved `VOICE_ASSISTANT_PROMPT` ("Voice assistant", in `@on-hold/protocol`), reached by whatever Action led there, with the next stage (a queue, a person, a keyed menu, a cut-off) as its child by a Wait_Action; the assistant's words stay in the transcript. This package needs no change for it: the node's Node_Id depends only on its parent, the Action and the Normal_Form of its text, so every call through the same assistant merges into the same node (Req 4), and `findRoute` reaches it like any prompt. The call engine hands a Saved_Route over to the live engine at that node (call-engine Req 5.8 note).

### Workspace set-up

Root `package.json` (shape):

```json
{
  "name": "on-hold",
  "private": true,
  "type": "module",
  "license": "Apache-2.0",
  "packageManager": "pnpm@10.33.2",
  "engines": { "node": ">=24.0.0 <25.0.0" },
  "scripts": {
    "lint": "eslint . --max-warnings 0",
    "typecheck": "tsc -p tsconfig.json && pnpm -r run typecheck",
    "test": "vitest run",
    "check:phones": "node scripts/check-phone-numbers.ts"
  }
}
```

`pnpm-workspace.yaml`:

```yaml
packages:
  - apps/*
  - packages/*
engineStrict: true
```

- **Node 24 only (Req 13.2, 13.3).** pnpm fails `pnpm install` with `ERR_PNPM_UNSUPPORTED_ENGINE` when the root project's `engines.node` is not met, and prints the expected and the running version. This happens whatever `engineStrict` says ([pnpm settings](https://pnpm.io/10.x/settings)). `engineStrict: true` also refuses dependencies that don't support the running Node. A repo test checks that `engines.node` is exactly `>=24.0.0 <25.0.0`.
- **pnpm pinned (Req 13.2).** `packageManager: "pnpm@10.33.2"` matches the machine. With `managePackageManagerVersions` on by default, another pnpm version on a developer's machine switches to 10.33.2. The CI action reads the same field.
- **Strict TypeScript (Req 13.5).** `tsconfig.base.json` sets `strict: true`, `noUncheckedIndexedAccess: true`, `exactOptionalPropertyTypes: true`, `module`/`moduleResolution: "nodenext"`, `verbatimModuleSyntax: true`, `erasableSyntaxOnly: true`, `allowImportingTsExtensions: true` and `noEmit: true`. Every package tsconfig extends it. The lint rule `on-hold/strict-tsconfig` fails any tsconfig that sets `strict` or one of the options `strict` enables (`noImplicitAny`, `strictNullChecks`, `strictFunctionTypes`, `strictBindCallApply`, `strictPropertyInitialization`, `strictBuiltinIteratorReturn`, `noImplicitThis`, `useUnknownInCatchVariables`, `alwaysStrict`) to `false`.
- **No build step.** `@on-hold/menu-map` exports `./src/index.ts`. Relative imports carry `.ts` extensions. Node 24 can run it by stripping types, and Vite can bundle it.
- **Every package type-checked (Req 13.5, 13.8).** Each package has a `typecheck` script (menu-map runs `tsc -p tsconfig.json && tsc -p tsconfig.test.json`). The JSON lint rule `on-hold/package-scripts` fails any `apps/*/package.json` or `packages/*/package.json` without one. `pnpm -r` leaves out the root project by default, so the root runs its own `tsc` first.
- **Tests (Req 13.7, 13.9).** The root `vitest.config.ts` builds its `projects` list from the folders under `apps/` and `packages/` that hold a `package.json`, plus an inline project `repo` for `scripts/test/**/*.test.ts`. Each project includes `test/**/*.test.ts`, which covers `*.test.ts`, `*.property.test.ts`, `*.replay.test.ts` and `test/regressions/`. `vitest run` runs once with no watch, and fails when a test fails, a file fails to load, or no test file is found.
- **fast-check settings (Req 13.10, 13.11).** `packages/menu-map/test/support/fast-check-setup.ts` (a Vitest `setupFiles` entry) calls `fc.configureGlobal({ numRuns: NUM_RUNS })` with `NUM_RUNS = 200`. Every property calls `checkProperty(property)` from `test/support/check.ts`. That wrapper calls `fc.assert(property, replay())`, where `replay()` returns `{ seed, path }` only when both `FC_SEED` and `FC_PATH` are set. To replay a failure: `FC_SEED=<seed> FC_PATH=<path> pnpm vitest run -t "<property title>"`. A `no-restricted-syntax` rule on `**/*.property.test.ts` forbids a `numRuns` key and direct calls to `fc.assert` or `fc.check`. fast-check's failure report already prints the seed, the path, the counterexample and the shrink count, and Vitest prints the test title.

### CI workflow

`.github/workflows/ci.yml`. The action references are pinned to each release's commit SHA, with the version in a comment; the tasks look up the SHAs.

```yaml
name: CI
on:
  push:
    branches: ['**']
permissions:
  contents: read
jobs:
  check:
    runs-on: ubuntu-24.04
    timeout-minutes: 15
    steps:
      - uses: actions/checkout@<sha> # v7.0.1
        with:
          persist-credentials: false
      - uses: pnpm/action-setup@<sha> # v6.1.1, version from packageManager
      - uses: actions/setup-node@<sha> # v7.1.0
        with:
          node-version-file: package.json
          cache: pnpm
      - name: Versions
        run: node --version && pnpm --version
      - name: Install
        id: install
        run: pnpm install --frozen-lockfile
      - name: Lint
        if: ${{ !cancelled() && steps.install.outcome == 'success' }}
        run: pnpm lint
      - name: Typecheck
        if: ${{ !cancelled() && steps.install.outcome == 'success' }}
        run: pnpm typecheck
      - name: Test (no network)
        if: ${{ !cancelled() && steps.install.outcome == 'success' }}
        run: scripts/ci/run-offline.sh pnpm test
      - name: Phone number check
        if: ${{ !cancelled() }}
        run: node scripts/check-phone-numbers.ts
```

- **Trigger (Req 14.1).** `push` with `branches: ['**']` starts one run for the pushed commit on any branch, and none for tags. The four checks are separate steps, so each shows its own result.
- **Versions (Req 14.2).** Node comes from `engines.node` through `node-version-file: package.json`; pnpm from `packageManager`. The `Versions` step prints both.
- **No secrets (Req 14.3).** The workflow names no `secrets.*` and no key variables. `permissions: contents: read` and `persist-credentials: false` keep the job's own token out of the checkout. A repo test reads `ci.yml` and fails if it holds `secrets.`.
- **Lockfile (Req 14.5).** `pnpm install --frozen-lockfile` fails when the lockfile doesn't match the manifests, and a failed step fails the run.
- **All checks run (Req 14.6).** Each check step has `if: ${{ !cancelled() ... }}`, so a failed Lint doesn't skip Typecheck, Test or the phone check. Lint, Typecheck and Test also need a successful install, because they can't run without `node_modules`. The phone check needs only git and Node, so it runs even when install fails. A run with any failed step is marked failed.
- **15 minutes (Req 14.7).** `timeout-minutes: 15` on the only job stops it and marks it failed. The value is chosen, not measured.

#### Blocking the network for `pnpm test` (Req 14.4)

Choice: run the step in a new Linux network namespace with `sudo unshare --net`. Inside it the only interface is loopback, which the script brings up. There is no route for IPv4 or IPv6 and no DNS server. A connection attempt fails at once with `ENETUNREACH`, and a name lookup fails with `EAI_AGAIN`.

Why this and not firewall rules:
- An `iptables`/`nftables` OUTPUT rule that allows only loopback would also cut off the runner agent, which streams logs to GitHub on the same machine. Rules limited to one user or group need a second account and separate rules for IPv4 and IPv6.
- The namespace covers only the processes started inside it, and covers every protocol.
- Unprivileged user namespaces are restricted on Ubuntu 24.04, so `unshare --map-root-user --net` without sudo is not reliable. Hosted runners give passwordless sudo.

`scripts/ci/run-offline.sh` (sketch):

```bash
#!/usr/bin/env bash
# Runs "$@" with no network except loopback. Linux only, needs passwordless sudo.
set -euo pipefail
ip_addr="$(node scripts/ci/assert-network.ts online)"   # control: the network works out here
exec sudo --preserve-env env "PATH=$PATH" "HOME=$HOME" unshare --net -- bash -c '
  ip link set lo up
  exec setpriv --reuid="$SUDO_UID" --regid="$SUDO_GID" --init-groups -- "$@"
' bash bash -c 'node scripts/ci/assert-network.ts offline "$0" && exec "$@"' "$ip_addr" "$@"
```

- `setpriv` drops back to the runner user, so the tests don't run as root and don't write root-owned cache files.
- `assert-network.ts online` connects to `github.com:443`, prints the address it reached and exits 0. If that fails, the network check can't prove anything and the step fails.
- `assert-network.ts offline <address>` tries the same name and the same address directly, each with a 5-second limit. It exits 0 only if both fail. If either succeeds, the step fails before any test runs.

This proves the block on every CI run. A test in `scripts/test/` checks that `ci.yml` runs the test step through `run-offline.sh`.

### Lint set-up

ESLint 10 flat config (`eslint.config.js`), with `typescript-eslint` used only as the parser and `@eslint/json` for `package.json` and tsconfig files. `globalIgnores(['spikes/**', '**/node_modules/**'])` keeps spikes out (Req 15.7). `pnpm lint` runs `eslint . --max-warnings 0`, so any warning fails it (Req 13.8).

**Purity, for `packages/menu-map/src/**` (Req 12.3, 12.4, 12.6):**

| Banned use | Rule |
|---|---|
| `Date.now`, `performance.now`, `Math.random`, including destructuring such as `const { now } = Date` | `no-restricted-properties` |
| `new Date()` with no arguments, `Date()` called as a function | `no-restricted-syntax`: `NewExpression[callee.name='Date'][arguments.length=0]`, `CallExpression[callee.name='Date']` |
| `crypto`, `fetch`, `XMLHttpRequest`, `WebSocket`, `process`, `console`, `setTimeout`, `setInterval`, `setImmediate`, `queueMicrotask` as globals | `no-restricted-globals` |
| The same names through `globalThis`, dotted or as a string key | `no-restricted-properties` with `object: 'globalThis'` |
| A Node built-in module (`node:` prefix or not, `crypto` included) by `import`, `export from`, `import()` or `require()` | `on-hold/import-boundaries`, using `isBuiltin()` from `node:module` in the rule |

`new Date(t)` with an argument matches none of these. Each banned use is reported once, with file and line. The package's tsconfig also uses `lib: ["ES2024"]` and `types: []`, so `console`, `fetch`, `setTimeout`, `process` and DOM globals don't type-check either.

**Import boundaries (Req 15.1–15.6):** one local rule, `on-hold/import-boundaries`, in `scripts/eslint/plugin.js`. It reads the module specifier from each of:
- `ImportDeclaration`, including `import type`;
- `ExportNamedDeclaration` and `ExportAllDeclaration` with a `source`;
- `ImportExpression` whose source is a string literal or a template literal with no expressions;
- `CallExpression` whose callee is the identifier `require` and whose first argument is a string literal;
- `TSImportEqualsDeclaration` with an external module reference (`import x = require('…')`).

For each specifier:
1. If it is relative or absolute, the rule resolves it against the file's folder with `path.resolve`. If the result is inside `<repo>/spikes/` and the file is not, it reports `no-spikes-import` (15.2).
2. For a file in `packages/menu-map`: it reports `menu-map-workspace-import` for any `@on-hold/<name>` other than `@on-hold/menu-map`, or any subpath of one (15.3). It reports `menu-map-outside-import` for a relative or absolute specifier that resolves outside `packages/menu-map` (15.4).
3. For a file in `packages/menu-map/src`: it reports `menu-map-node-builtin` when `isBuiltin(specifier)` is true (12.3).

The rule checks paths as strings, so it doesn't depend on files existing. ESLint prints file, line and message for each report and exits non-zero (15.6).

**No runtime dependencies (Req 15.5):** the JSON rule `on-hold/no-runtime-deps` runs on `packages/menu-map/package.json` with the `json/json` language. It visits `Document > Object > Member` and reports every member under `dependencies`, `peerDependencies` or `optionalDependencies`, with its line. `devDependencies` is not checked.

**Other local JSON rules:** `on-hold/package-scripts` (every workspace package has a `typecheck` script) and `on-hold/strict-tsconfig` (above), using the `json/jsonc` language for tsconfig files.

**Property test rule (Req 13.11):** for `packages/menu-map/test/**/*.property.test.ts`, `no-restricted-syntax` bans `Property[key.name='numRuns']` and calls to `fc.assert` and `fc.check`.

### Phone_Number_Check (Req 17)

`scripts/check-phone-numbers.ts`, run with `node scripts/check-phone-numbers.ts`.

1. Lists files with `git ls-files -z`, run through `execFileSync`. In CI's fresh checkout this is every file tracked in the pushed commit, including `.kiro/`, `spikes/`, `docs/` and `.env.example` (17.2).
2. Reads each file as bytes and skips it if it holds a NUL byte (17.2). Otherwise it decodes the bytes as UTF-8 and scans line by line.
3. Pattern A, for a `+` followed by 8 to 15 digits (17.3). Between two digits there may be nothing, one of space, hyphen or dot, or a parenthesis with an optional space, hyphen or dot beside it:
   `/\+\d(?:(?:[ .-]|[ .-]?\(|\)[ .-]?)?\d){7,14}/g`
4. Pattern B, for 10 digits in groups of 3, 3 and 4 (17.4):
   `/(?<!\d)(?:\(\d{3}\)|\d{3})[ .-]\d{3}[ .-]\d{4}(?!\d)/g`
   The lookarounds stop it matching inside a longer run of digits.
5. On any match, it prints `path:line` and the match with every digit except the last two replaced by `X`, then exits 1 (17.6). It has no allow-list and no skip comment (17.7).

`\d` without the `u` flag means ASCII `0`–`9` only. A Time_Value such as a 13-digit epoch in milliseconds is one run of digits with no `+` before it and no separators, so neither pattern matches it. Dates (`2026-11-23`, groups of 4, 2, 2), versions (`10.33.2`), hex Node_Ids and SHA-256 test vectors don't match either (17.5). Two things to keep in mind:
- Code must not write `+` directly before a number literal of 8 or more digits; formatted code puts a space after a binary `+`.
- Base64 integrity hashes in the lockfile could contain `+` followed by 8 digits by chance. For one lockfile the chance is roughly 10⁻⁷ (an estimate). If it happens, the check fails and the User decides, since there is no allow-list.

Known findings for the tasks:
- `.env.example` line 2 holds an example number. The tasks rewrite it as `+1XXXXXXXXXX` (17.8).
- The spike code passes today. The spike's `data/` and `results/` folders are git-ignored, so they are not scanned.

Tests for the script (`scripts/test/phone-check.test.ts`) build sample numbers at test time from pieces that match neither pattern on their own, for example `'+' + '9'.repeat(10)` (17.9).

### Versions

Checked on 23 Nov 2026 against the npm registry. Node support is each package's declared `engines` range.

| Tool | Version pinned | Newest release | Node 24 support | Source |
|---|---|---|---|---|
| Node.js | `>=24.0.0 <25.0.0` (machine: 24.9.0) | n/a | n/a | [Node 24 docs](https://nodejs.org/docs/latest-v24.x/api/) |
| pnpm | 10.33.2 (`packageManager`) | 12.21.0; newest 10.x is 10.34.9; newest 11.x is 11.28.13 | `>=18` | [npm](https://www.npmjs.com/package/pnpm) |
| TypeScript | 6.0.3 | 7.0.2, not used: typescript-eslint doesn't support it | `>=14.17` | [npm](https://www.npmjs.com/package/typescript), [6.0 notes](https://devblogs.microsoft.com/typescript/announcing-typescript-6-0/) |
| Vitest | 5.1.1 | 5.1.1 | `^22.12.0 \|\| ^24.0.0 \|\| >=26.0.0` | [release](https://github.com/vitest-dev/vitest/releases/tag/v5.1.1) |
| Vite (required peer of Vitest 5) | 8.3.8 | 8.3.8 | `^20.19.0 \|\| >=22.12.0` | [npm](https://www.npmjs.com/package/vite) |
| fast-check | 4.11.0 | 4.11.0 | `>=12.17.0` | [release](https://github.com/dubzzz/fast-check/releases/tag/v4.11.0) |
| ESLint | 10.15.0 | 10.15.0 | `^20.19.0 \|\| ^22.13.0 \|\| >=24` | [npm](https://www.npmjs.com/package/eslint) |
| typescript-eslint | 8.73.0 | 8.73.0 | `>=21.1.0`; peer `typescript >=4.8.4 <6.1.0` | [npm](https://www.npmjs.com/package/typescript-eslint) |
| @eslint/json | 2.1.1 | 2.1.1 | `^20.19.0 \|\| ^22.13.0 \|\| >=24` | [repo](https://github.com/eslint/json) |
| @types/node (scripts and tests only) | 24.19.2 | 26.6.6; the 24.x line matches the runtime | n/a | [npm](https://www.npmjs.com/package/@types/node) |
| actions/checkout | v7.0.1 | v7.0.1 | n/a | [releases](https://github.com/actions/checkout/releases) |
| actions/setup-node | v7.1.0 | v7.1.0 | n/a | [releases](https://github.com/actions/setup-node/releases) |
| pnpm/action-setup | v6.1.1 | v6.1.1; supports pnpm up to v12 | n/a | [releases](https://github.com/pnpm/action-setup/releases) |

Every version is exact in `package.json`, with no `^` or `~`. pnpm stays on 10.33.2 because that is what the machine runs. Moving to 10.34.9 or to 12.x is a separate change for the User to ask for.

## Components and Interfaces

Type signatures only. All exported values are frozen; no exported function throws for any argument of its declared types (or for any string, in the Loader's case).

### Limits and constants (`limits.ts`)

```ts
export const MAX_DEPTH = 12;
export const MAX_CHILDREN = 16;
export const MAX_TEXT_LENGTH = 160;          // Unicode code points
export const MAX_LABELS = 4;
export const MAX_NODES = 50;                 // including the Start_Node
export const CURRENT_SCHEMA_VERSION = 1;
export const TRUST_HALF_AGE_MS = 2_592_000_000;   // 30 days
```

### Public types (`types.ts`, `result.ts`)

```ts
export type Result<T, E> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: E };

export type NodeId = string;        // 32 lowercase hex characters
export type TimeValue = number;     // whole milliseconds, 0 to 2^53 - 1
export type OutcomeKind = 'queue' | 'person' | 'message' | 'cut_off' | 'unknown';

export type Action =
  | { readonly kind: 'connect' }
  | { readonly kind: 'key'; readonly keys: string }        // '0'-'9', '*', '#'
  | { readonly kind: 'speech'; readonly phrase: string }
  | { readonly kind: 'wait' };
export type RouteAction = Exclude<Action, { readonly kind: 'connect' }>;

interface HeardBase {
  readonly heardAt: TimeValue;
  readonly confidence: number;                 // 0 to 1
  readonly goalLabels: readonly string[];
}
export type HeardItem =
  | (HeardBase & { readonly kind: 'prompt'; readonly text: string })
  | (HeardBase & { readonly kind: 'outcome'; readonly outcome: 'message'; readonly text: string })
  | (HeardBase & { readonly kind: 'outcome'; readonly outcome: Exclude<OutcomeKind, 'message'> });

export interface PathStep {
  readonly action: Action;
  readonly at: TimeValue;          // when the Action was taken
  readonly heard: HeardItem;
}
export interface CallPath {
  readonly companyId: string;
  readonly steps: readonly PathStep[];
}

interface StoredHearing {
  readonly id: NodeId;
  readonly confidence: number;
  readonly heardAt: TimeValue;
  readonly labels: readonly string[];          // trimmed, lower case, ascending code-unit order
}
export type MenuNode =
  | { readonly kind: 'start'; readonly id: NodeId }
  | (StoredHearing & { readonly kind: 'prompt'; readonly text: string })
  | (StoredHearing & { readonly kind: 'outcome'; readonly outcome: 'message'; readonly text: string })
  | (StoredHearing & { readonly kind: 'outcome'; readonly outcome: Exclude<OutcomeKind, 'message'> });

export interface MenuEdge {
  readonly parent: NodeId;
  readonly child: NodeId;
  readonly action: Action;
  readonly firstHeard: TimeValue;      // earliest Path_Step `at` merged through this Branch (not heardAt)
  readonly lastConfirmed: TimeValue;   // latest Path_Step `at` merged through this Branch (not heardAt)
}

export interface MenuTree {
  readonly companyId: string;
  readonly nodes: readonly MenuNode[];   // canonical order, Start_Node first
  readonly edges: readonly MenuEdge[];   // same order as their child nodes
}
```

### Errors and reports

```ts
// Req 1.12 rules (a) to (f), in the order they are checked
export type CompanyIdRule =
  | 'empty'                    // (a)
  | 'too_long'                 // (b)
  | 'bad_character'            // (c)
  | 'must_start_with_letter'   // (d)
  | 'ends_with_hyphen'         // (e)
  | 'double_hyphen';           // (f)
export interface CompanyIdError { readonly code: 'invalid_company_id'; readonly rule: CompanyIdRule }

export type PathError =
  | { readonly code: 'empty_path' | 'company_mismatch'; readonly stepIndex: null }
  | (CompanyIdError & { readonly stepIndex: null })
  | {
      readonly code:
        | 'malformed_step'        // a value outside the declared types (JS callers); see below
        | 'misplaced_connect'     // Req 2.6
        | 'outcome_not_last'      // Req 2.7
        | 'invalid_keys'          // Req 2.8
        | 'empty_text'            // Req 2.9
        | 'invalid_confidence'    // Req 2.10
        | 'invalid_time'          // Req 2.11
        | 'time_order'            // Req 2.12
        | 'not_in_tree';          // Map_View only, Req 8.6
      readonly stepIndex: number;
    };

export type LimitName = 'max_depth' | 'max_children' | 'max_text_length' | 'max_labels' | 'max_nodes';
export interface LimitReport { readonly limit: LimitName; readonly value: number; readonly stepIndex: number }
export interface CollisionReport { readonly nodeId: NodeId; readonly stepIndex: number }   // not a Limit_Report

export interface MergeOk {
  readonly tree: MenuTree;
  readonly limitReports: readonly LimitReport[];   // rising stepIndex, then LIMIT_REPORT_ORDER
  readonly collision: CollisionReport | null;
}

// Req 11.9: fixed order of reports for the same Path_Step
export const LIMIT_REPORT_ORDER: readonly LimitName[] =
  ['max_text_length', 'max_labels', 'max_depth', 'max_children', 'max_nodes'];

export type ShapeReason =
  | 'missing_field' | 'unknown_field' | 'duplicate_field' | 'wrong_type'
  | 'out_of_range'            // Confidence, time
  | 'invalid_company_id'      // Req 1.12; names the field, not the rule
  | 'invalid_keys' | 'empty_text' | 'label_not_clean' | 'duplicate_label'
  | 'unknown_outcome' | 'text_not_allowed';
export type TreeRule =
  | 'duplicate_node_id' | 'unknown_node' | 'start_count' | 'start_has_parent' | 'no_parent'
  | 'two_parents' | 'cycle' | 'outcome_has_children' | 'misplaced_connect'
  | 'first_heard_after_last_confirmed' | 'matching_siblings' | 'node_id_mismatch';
export type LoadError =
  | { readonly code: 'invalid_json'; readonly offset: number }
  | { readonly code: 'missing_version' }
  | { readonly code: 'unsupported_version'; readonly version: number }
  | { readonly code: 'invalid_shape'; readonly path: readonly (string | number)[]; readonly reason: ShapeReason }
  | { readonly code: 'invalid_tree'; readonly rule: TreeRule; readonly nodeId: NodeId }
  | { readonly code: 'limit_exceeded'; readonly limit: LimitName; readonly value: number };
```

`malformed_step` is for values a JavaScript caller can pass that are not a Call_Path at all: a missing field, an unknown `kind`, a non-string `keys`, `text`, `phrase` or label, or text on an outcome that isn't `message`. Such a value is outside Req 2.15 and 2.16, which speak of Call_Paths. A Confidence or Time_Value of the wrong JavaScript type is not `malformed_step`: it is `invalid_confidence` (Req 2.10, "not a number") or `invalid_time` (Req 2.11, "not a whole number").

### Functions (`index.ts`)

```ts
export function emptyTree(companyId: string): Result<MenuTree, CompanyIdError>;
export function merge(tree: MenuTree, path: CallPath): Result<MergeOk, PathError>;

export function normalForm(text: string): string;
export function sameText(a: string, b: string): boolean;     // the Text_Matcher

export interface BranchStatus {
  readonly status: 'current' | 'superseded';
  readonly firstHeard: TimeValue;
  readonly lastConfirmed: TimeValue;
}
export interface BranchStatusError { readonly code: 'unknown_node' | 'start_node'; readonly nodeId: string }
export function branchStatus(tree: MenuTree, childId: NodeId): Result<BranchStatus, BranchStatusError>;

export interface SavedRoute {
  readonly kind: 'saved';
  readonly targetNodeId: NodeId;
  readonly actions: readonly RouteAction[];
  readonly lastConfirmed: TimeValue;
  readonly trustScore: number;
  readonly keysAndWaitsOnly: boolean;          // Req 6.6
}
export interface NoRoute { readonly kind: 'none'; readonly reason: 'no_matching_goal' | 'only_superseded' }
export type RouteResult = SavedRoute | NoRoute;
export type RouteError = { readonly code: 'invalid_goal_label' } | { readonly code: 'invalid_time' };
export function findRoute(tree: MenuTree, goalLabel: string, now: TimeValue): Result<RouteResult, RouteError>;

export function buildMapView(tree: MenuTree, activePath?: CallPath): Result<MapView, PathError>;

export function serializeTree(tree: MenuTree): string;
export function loadTree(text: string): Result<MenuTree, LoadError>;
export function treesEqual(a: MenuTree, b: MenuTree): boolean;
```

Internal, imported by tests directly:

```ts
// text/normal-form.ts: steps 2 and 3 of the Normal_Form
export function lowerFold(text: string): string;
// trust.ts
export function trustScore(lastConfirmed: TimeValue, lowestConfidence: number, now: TimeValue): number;
// hash/sha256.ts
export function sha256(bytes: Uint8Array): Uint8Array;   // 32 bytes
// node-id.ts
export function startNodeId(companyId: string): NodeId;
export function childNodeId(parent: NodeId, action: Action, heard: PreparedHeard): NodeId;
// schema/json-reader.ts
export type JsonValue =
  | { readonly t: 'null' } | { readonly t: 'bool'; readonly v: boolean }
  | { readonly t: 'num'; readonly v: number } | { readonly t: 'str'; readonly v: string }
  | { readonly t: 'arr'; readonly items: readonly JsonValue[] }
  | { readonly t: 'obj'; readonly members: readonly (readonly [string, JsonValue])[] }   // text order, duplicates kept
  | { readonly t: 'too_deep' };
export function readJson(text: string): Result<JsonValue, { readonly offset: number }>;
```

### Company_Id validation (`company-id.ts`, Req 1.12)

Rules are checked in the order of Req 1.12, and the first one broken is reported:

| Rule | Code | Broken when |
|---|---|---|
| (a) | `empty` | 0 characters |
| (b) | `too_long` | more than 160 code points |
| (c) | `bad_character` | any character other than `a`–`z`, `0`–`9`, `-` |
| (d) | `must_start_with_letter` | the first character is not `a`–`z` |
| (e) | `ends_with_hyphen` | the last character is `-` |
| (f) | `double_hyphen` | `--` anywhere |

So `-abc` reports (d), `a--` reports (e), and `A-1` reports (c). The error is `{ code: 'invalid_company_id', rule }` and nothing else, so two Company_Ids that break the same first rule give the same error, and the error holds no part of the value.

Users:
- `emptyTree` returns the error itself.
- `merge` (the Call_Path's Company_Id) and `buildMapView` (the Active_Path's) return it as a Path_Error with `stepIndex: null` (Req 2.13).
- `loadTree` returns `invalid_shape` at path `["companyId"]` with reason `invalid_company_id` and no rule, because Req 1.12 has the Loader name the field rather than the rule.

None of them checks the Company_Id of a Menu_Tree passed in; a tree from `emptyTree` or `loadTree` already has a valid one.

### The Normal_Form (`text/normal-form.ts`, Req 3)

`sameText(a, b)` is `normalForm(a) === normalForm(b)` (Req 3.14). `normalForm` is a pure function of one string. It reads no setting, no state and no locale (Req 3.21). It works on any JavaScript string, including empty strings, very long strings and lone surrogates, and never throws (Req 3.5). Because the judgement is string equality of one function's output, it is reflexive, symmetric and transitive by construction (Req 3.3, 3.4, 3.15).

Definitions used below:
- A **letter** is a code point in Unicode category L (letters) or M (marks). Marks count as letters, so "oné" written with a combining accent is one word in either normalisation form.
- A **digit** is a code point in category Nd. In the digit-sequence rule only `0`–`9` count.
- An **apostrophe** is `'` (U+0027) or `’` (U+2019).
- A **whole word** is a maximal run of letters with no digit and no apostrophe directly before or after it (Req 3.16). A maximal run has no letter beside it by definition.

Steps, in order:

1. **Whole-word replacement, on the raw text.** Each whole word whose code points are all ASCII letters and whose ASCII-lowercased form is in this table is replaced:

   | Word | Becomes | Word | Becomes |
   |---|---|---|---|
   | zero | `0` | six | `6` |
   | one | `1` | seven | `7` |
   | two | `2` | eight | `8` |
   | three | `3` | nine | `9` |
   | four | `4` | star | `*` |
   | five | `5` | pound, hash | `#` |

   This step runs first so the text's `0`–`9` after it are exactly the digit sequence Req 3.11 defines, which is taken "before any other change".
2. **Lower case.** `String.prototype.toLowerCase()`, which uses Unicode's default case mapping and no locale. Texts that differ only in the case of `A`–`Z` lower-case to the same string.
3. **Final sigma folded (extra rule).** Every `ς` (U+03C2) becomes `σ` (U+03C3). Step 2 lower-cases `Σ` to `ς` or `σ` depending on the characters around it, and step 5 later deletes some of those characters. Without this step, "ΟΔΟΣ,ΑΒ" and "ΟΔΟΣΑΒ", which differ only in a comma, would end as `οδοςαβ` and `οδοσαβ`. See "Context in lower-casing" below.
4. **One apostrophe.** Every `’` becomes `'`.
5. **Punctuation removed.** Every code point in category P is deleted, except `*`, `#` and `'`. It is deleted, not turned into a space, so "sales,refunds" matches "salesrefunds" (Req 3.2).
6. **Contractions written in full.** For each maximal run of letters and `'`, the run with its leading and trailing `'` removed is looked up in the contraction list below. If found, the whole run is replaced by the full form. A run with no apostrophe never matches, so "were" stays "were".
7. **Remaining apostrophes removed.** "company's" becomes "companys".
8. **White space.** Each run of code points with the Unicode White_Space property becomes one U+0020 space, then leading and trailing spaces are removed. This runs after steps 5 and 7, so a removed mark never leaves a double space.
9. **Filler words removed (extra rule).** The text is split on spaces; tokens equal to `um`, `umm`, `uh`, `uhh`, `uhm` or `hmm` are dropped, and the rest are joined with single spaces.
10. **NFC (extra rule).** `String.prototype.normalize('NFC')`. This runs last so a mark left next to a letter by step 5 composes the same way in every input ("a.\u0300" and "à" both end as "à").

**Context in lower-casing.** Steps 1 and 2 are the only steps before punctuation removal (step 5) whose result for one character depends on the characters around it. Step 4 maps one code point to one code point.
- Step 1 depends on whether a number word or key name is a whole word. That is the case Req 3.2 leaves to Req 3.11 and 3.14 to 3.18.
- Step 2 depends on context only through Final_Sigma. ECMAScript's `toLowerCase` uses the locale-insensitive mappings of `UnicodeData.txt` and `SpecialCasing.txt` ([ECMAScript](https://tc39.es/ecma262/#sec-string.prototype.tolowercase)). In `SpecialCasing.txt` the only language-insensitive conditional mapping is Σ under Final_Sigma ([SpecialCasing.txt](https://www.unicode.org/Public/UCD/latest/ucd/SpecialCasing.txt)). The other conditions (After_Soft_Dotted, More_Above, Before_Dot, After_I) appear only on entries tagged `lt`, `tr` or `az`. Those belong to locale-sensitive lower-casing (`toLocaleLowerCase`), which this package never calls.
- Final_Sigma gives `ς` when Σ follows a cased letter, with only case-ignorable characters between, and no cased letter follows after any case-ignorable characters ([Unicode 3.13, Table 3-17](https://www.unicode.org/versions/Unicode18.0.0/core-spec/chapter-3/)). Case-ignorable characters include `.`, `:`, `'`, `’`, combining marks and format characters, but not `,` or white space. So "ΟΔΟΣ.ΑΒ" keeps `σ` and "ΟΔΟΣ,ΑΒ" gets `ς`.
- Step 3 turns every `ς` into `σ`. Only Σ, σ and ς lower-case to a string that holds σ or ς (checked over every code point). So after step 3 every one of them is `σ`, whatever surrounds it, and steps 2 and 3 together (`lowerFold`) work one code point at a time: `lowerFold(x + y) === lowerFold(x) + lowerFold(y)` for any texts x and y, unless x ends in a lone high surrogate and y starts with a lone low surrogate (joining them makes a new code point).

Every code point of category P lower-cases to itself. So deleting a mark before or after steps 2 and 3 gives the same string. Steps 6 to 10 run after the mark is gone, so their own context can't see it.

**Contraction list** (step 6). Every entry holds an apostrophe; the full forms hold no number word, key name, digit or apostrophe.

| Short | Full | Short | Full | Short | Full |
|---|---|---|---|---|---|
| i'm | i am | they're | they are | isn't | is not |
| i've | i have | they've | they have | aren't | are not |
| i'll | i will | they'll | they will | wasn't | was not |
| i'd | i would | it's | it is | weren't | were not |
| you're | you are | that's | that is | haven't | have not |
| you've | you have | there's | there is | hasn't | has not |
| you'll | you will | here's | here is | hadn't | had not |
| you'd | you would | what's | what is | don't | do not |
| we're | we are | who's | who is | doesn't | does not |
| we've | we have | where's | where is | didn't | did not |
| we'll | we will | let's | let us | can't | cannot |
| we'd | we would | he's | he is | won't | will not |
| she's | she is | he'll | he will | couldn't | could not |
| she'll | she will | | | wouldn't | would not |
| | | | | shouldn't | should not |

"can't" becomes "cannot" because speech-to-text writes "cannot" far more often than "can not". Forms with two readings ("he's", "we'd") take the reading most common in phone menus. This is a choice, not a measurement.

**Extra rules (Req 3.19, 3.20, 3.22).** Three rules go beyond Req 3.2 and 3.16 to 3.18. Each reads only the text and adds, removes, reorders or changes no digit.
- *Final sigma folded* (step 3). Reason: without it, Req 3.2 fails for Greek, because `toLowerCase` picks `ς` or `σ` from the neighbouring characters and step 5 deletes some of them ("ΟΔΟΣ,ΑΒ" against "ΟΔΟΣΑΒ"). It also judges two lower-case texts the same when they differ only in `ς` against `σ` ("οδος, αβ" and "οδοσ αβ"). That loses nothing: `ς` and `σ` are one Greek letter in two written forms. Digits: it replaces U+03C2 with U+03C3, one code point for one, and neither is `0`–`9`.
- *Filler words* (step 9). Reason: realtime speech-to-text sometimes writes a hesitation or a noise as "um" or "uh", and a prompt recorded once should still match. Digits: it deletes whole tokens made only of the letters `h`, `m` and `u`.
- *NFC* (step 10). Reason: the same accented letter can arrive precomposed ("é") or as a letter and a combining mark ("e" + U+0301), depending on the source, and a removed mark can leave a letter beside a combining mark. Digits: NFC maps no code point to or from `0`–`9`, and no digit composes with a following mark (checked over every code point).

Rules considered and left out:
- *Plurals* ("account"/"accounts"): two menu prompts that differ only in a plural can mean different things, and a stemmer is a large list to get right.
- *Homophones* ("there"/"their"): no gain worth the risk. "for"/"four", "to"/"two" and "won"/"one" are forbidden by Req 3.22.
- *Full case folding* ("ß"/"ss"), *accent removal* ("español"/"espanol") and *compatibility normalisation* (NFKC). NFKC turns "１" (fullwidth) and "²" into `1` and `2`, which Req 3.22 forbids. NFC changes no `0`–`9` (checked over every code point, and kept as a unit test).

**Why digits are safe (Req 3.11, 3.22).** After step 1 the text's `0`–`9` are its digit sequence. Steps 2 to 10 never add, remove, reorder or change a `0`–`9`:
- step 2: lower-casing maps no code point to or from `0`–`9`;
- step 3 changes only U+03C2 into U+03C3;
- steps 4, 5 and 7 delete or change only punctuation and apostrophes, and `0`–`9` are category Nd, not P;
- step 6: runs of letters and apostrophes hold no digits, and no full form holds one;
- step 8 changes only White_Space code points;
- step 9 deletes only tokens of the letters `h`, `m` and `u`;
- step 10: NFC maps no code point to or from `0`–`9`, and no digit composes with a following mark.

So texts with different digit sequences have different Normal_Forms. A unit test checks each step's claim over every code point, using the runtime's own Unicode data, so a Node upgrade that changed it would fail the test.

**Why punctuation is safe (Req 3.2).** Take a text and the same text with one mark m inserted, where m is in category P and is not `*`, `#`, `'` or `’`, and m touches no run of letters that is, or becomes, a number word or key name (the exception in Req 3.2). Then:
- step 1 replaces the same words in both, because only the letter runs next to m could change whether they are whole words;
- steps 2 and 3 work one code point at a time and leave m as it is (see "Context in lower-casing");
- step 4 leaves m as it is, and step 5 deletes it.

After step 5 the two strings are equal, so their Normal_Forms are equal. A mark that does touch a number word or key name can change whether it is a whole word, and then the texts can differ, as Req 3.11 requires.

**Examples.**

| Text a | Text b | Normal_Form a | Normal_Form b | Judgement |
|---|---|---|---|---|
| press one for sales | Press 1 for sales. | `press 1 for sales` | `press 1 for sales` | same |
| press star | press * | `press *` | `press *` | same |
| press pound | press hash | `press #` | `press #` | same |
| press hash | press # | `press #` | `press #` | same |
| you've reached | you have reached | `you have reached` | `you have reached` | same |
| You’ve reached | you've reached | `you have reached` | `you have reached` | same |
| we're | we are | `we are` | `we are` | same |
| were | we are | `were` | `we are` | different |
| company's | companys | `companys` | `companys` | same |
| someone | some1 | `someone` | `some1` | different |
| press one | press 2 | `press 1` | `press 2` | different |
| press 1 2 | press 21 | `press 1 2` | `press 21` | different |
| Press 1, 2 or 3 | press 1 2 or 3 | `press 1 2 or 3` | `press 1 2 or 3` | same |
| um, press 1 | press 1 | `press 1` | `press 1` | same |
| one's | ones | `ones` | `ones` | same |
| sales, refunds | sales,refunds | `sales refunds` | `salesrefunds` | different (see note) |
| Für Kundenservice drücken Sie 1 | für kundenservice drücken sie 1 | `für kundenservice drücken sie 1` | same as a | same |
| Café (NFC) | Café (e + U+0301) | `café` | `café` | same |
| ΟΔΟΣ | οδος | `οδοσ` | `οδοσ` | same |
| ΟΔΟΣ,ΑΒ | ΟΔΟΣΑΒ | `οδοσαβ` | `οδοσαβ` | same (step 3; without it `οδοςαβ` and `οδοσαβ`) |
| ΠΡΟΣ,ΟΧΗ | ΠΡΟΣΟΧΗ | `προσοχη` | `προσοχη` | same (step 3) |
| οδος, αβ | οδοσ αβ | `οδοσ αβ` | `οδοσ αβ` | same (step 3, extra rule) |
| Straße | STRASSE | `straße` | `strasse` | different (no full case folding) |
| oprima nueve | oprima 9 | `oprima nueve` | `oprima 9` | different (English number words only) |
| １番 | 1番 | `１番` | `1番` | different (fullwidth digit kept, Req 3.22) |
| one-two | onetwo | `12` | `onetwo` | different (the exception in Req 3.2; Req 3.11 decides) |

Note on "sales, refunds" and "sales,refunds": deleting punctuation keeps "sales,refunds" equal to "salesrefunds", which Req 3.2 requires. Turning the comma into a space instead would make it differ from "salesrefunds". The design reads "white space between words" as space that is already there.

**What is stored.** Nodes and Edges store the original text, trimmed and cut to Max_Text_Length code points. The Normal_Form is computed when needed and never stored. Node_Ids are computed from the Normal_Form, so a later hearing with different wording updates the stored text (Req 4.4) without changing the Node_Id. Changing any step of the Normal_Form changes Node_Ids, so it is a schema change (see Schema evolution).

### Preparing a Path_Step (`path/prepare.ts`)

Before matching, each step's texts are prepared:
- `keys`: checked first and not changed. More than 160 keys stops the merge at that step with exactly one `max_text_length` report, and the step's texts are not prepared, so a long text in the same step adds no second report (Req 11.8).
- `text` (prompt or `message`) and `phrase`: `trim()`, then cut to the first 160 code points.
- Goal_Labels: `trim()`, `toLowerCase()`, cut to 160 code points, `trim()` again, then duplicates removed.
- If any text, phrase or label of the step was cut, the step gets one `max_text_length` report, however many were cut (Req 11.4).
- A Confidence or Time_Value of `-0` becomes `0`, so the saved JSON (which writes `0`) loads back as exactly the same number.

"Trim" means `String.prototype.trim`, which removes White_Space and line terminators. Req 2.9's "empty after trimming" uses the same function.

### Node_Ids (`node-id.ts`, `hash/sha256.ts`, Req 4.6)

**Hash.** SHA-256 as defined in [FIPS 180-4](https://csrc.nist.gov/pubs/fips/180-4/upd1/final), written in plain TypeScript over a `Uint8Array`, with 32-bit arithmetic kept unsigned by `>>> 0`. The Node_Id is the first 16 bytes of the digest as 32 lowercase hexadecimal characters.

**Input record.** The hash input is a list of string fields. Each field is written as its length in UTF-16 code units (4 bytes, big-endian) followed by each code unit (2 bytes, big-endian). Length prefixes make the record unambiguous. Writing code units, not UTF-8, keeps lone surrogates distinct, where a UTF-8 encoder would turn them all into U+FFFD.

| Node | Fields, in order |
|---|---|
| Start_Node | `"menu-map start v1"`, Company_Id |
| Any other Node | `"menu-map node v1"`, parent Node_Id, action kind (`connect`, `key`, `speech`, `wait`), action value (`keys` for key, `normalForm(phrase)` for speech, `""` otherwise), heard kind (`prompt` or `outcome`), Outcome_Kind (`""` for a prompt), `normalForm(text)` for a prompt or `message`, `""` otherwise |

The text and phrase are the prepared ones (trimmed and cut). Two Heard_Items under the same parent and same Action get the same Node_Id exactly when the Merge would match them under Req 3.6 or 3.10, unless SHA-256 collides.

**Collision chance.** For n Nodes in one tree and 128-bit ids, the chance that any two share an id is at most n(n − 1)/2 ÷ 2¹²⁸. At Max_Nodes = 50 that is 1,225 ÷ 3.4 × 10³⁸ ≈ 3.6 × 10⁻³⁶.

**If a collision happens.** When the Merge computes a child's Node_Id, it looks it up. If a Node with that id exists, it checks that the Node's parent, the Edge's action key and the Node's heard key (kind, Outcome_Kind, Normal_Form) equal the new ones. If they do, it is a match and the Node is reused. If they don't, two different Nodes would share an id. The Merge then:
- stops at that Path_Step, keeping the earlier steps merged and the stored tree's Nodes and Edges untouched;
- returns the tree with `collision` set to a Collision_Report `{ nodeId, stepIndex }` (Req 4.6, 11.9);
- lists no Limit_Report for that step or later ones.

The result is deterministic and loses no stored data. The Loader rejects any JSON with two Nodes of one id (`invalid_tree`, rule `duplicate_node_id`), and it recomputes every Node_Id (rule `node_id_mismatch`), so a hand-edited file can't plant a false match.

**Known-answer tests.** `sha256.test.ts` checks these NIST values ([example values](https://csrc.nist.gov/projects/cryptographic-standards-and-guidelines/example-values), [CAVP vectors](https://csrc.nist.gov/projects/cryptographic-algorithm-validation-program/secure-hashing)):

| Message | SHA-256 |
|---|---|
| empty | `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855` |
| `abc` | `ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad` |
| `abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq` | `248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1` |
| one million `a` | `cdc76e5c9914fb9281a1c7e284d73e67f1809a48a497200e046d39ccc7112cd0` |

It also runs the CAVP byte-oriented short and long message files, copied into `test/samples/`. A property test compares `sha256` with `node:crypto` (allowed in tests) on random byte arrays.

### The Merge (`merge.ts`, Req 2, 4, 5, 11)

1. Validate the Call_Path (`path/validate.ts`) in the order of Req 2.15, returning only the first fault found:
   1. no steps: `empty_path` (Req 2.5);
   2. the Call_Path's Company_Id breaks a rule of Req 1.12: `invalid_company_id` with the first rule broken (Req 2.13);
   3. the Company_Id is valid but not character-for-character equal to the tree's: `company_mismatch` (Req 2.13);
   4. each step from index 0; within a step, `malformed_step` first (a value that is not a Path_Step at all), then Req 2.6, 2.7, 2.8, 2.9, 2.10, 2.11, 2.12 in that order.

   Any error returns `{ ok: false }` and nothing else: no tree, no reports, and the arguments untouched (Req 2.14). For a tree T from `emptyTree`, `loadTree` or a Merge of such a tree, and a Call_Path with T's Company_Id, items 2 and 3 never fire, so the Merge returns a Path_Error exactly when the path breaks one of Req 2.5 to 2.12 (Req 2.16).
2. Build a `TreeIndex` from the tree: Node by id, parent Edge by child id, child count and depth by id.
3. Walk the steps with `current = startId`. For step i:
   1. If `keys` has more than 160 characters, report `max_text_length` once and stop, without preparing the step's texts (Req 11.8).
   2. Prepare texts and labels (above), noting at most one `max_text_length` report for the step (Req 11.4).
   3. Compute `id = childNodeId(current, action, heard)`.
   4. If `id` is in the index:
      - If the stored content differs, set `collision` and stop.
      - Otherwise update the speech phrase by the phrase rule, using the Edge's `lastConfirmed` from before this step. Then update the Edge's times: `lastConfirmed = max(old, at)`, `firstHeard = min(old, at)`. Update the Node's hearing by the hearing rule. Add labels by the label rule.
   5. If `id` is not in the index (a new Node is needed):
      - Check `depth(current) + 1 > 12`, `children(current) + 1 > 16` (Superseded_Branches count) and `nodeCount + 1 > 50`. Report each one that fails, then stop.
      - Otherwise add the Node (text, Confidence, `heardAt`, labels by the label rule) and the Edge (`firstHeard = lastConfirmed = at`).
   6. `current = id`.
4. Put Nodes and Edges in canonical order, deep-freeze, return `{ ok: true, value: { tree, limitReports, collision } }`.

**Order of Limit_Reports (Req 11.9).** Reports are listed by rising step index. Reports for the same step follow the fixed order `LIMIT_REPORT_ORDER`: `max_text_length`, `max_labels`, `max_depth`, `max_children`, `max_nodes`. In practice a step that is merged can carry `max_text_length` and `max_labels` together. A step that stops the merge carries only the Limits that stopped it: one or more of `max_depth`, `max_children` and `max_nodes` (`max_depth` and `max_children` never together, since a Node at depth 12 has no children), or `max_text_length` alone for an over-long key string, because nothing of that step is stored. A step that hits a collision carries no report. Nothing is listed after the stopping step. An empty list means no step broke a Limit, even if the tree is now exactly at one.

The Merge never removes a Node, an Edge or a label, and never moves a time the wrong way. That is what Req 4.8, 4.9, 4.13 and 5.1 need.

### Tie rules (Req 4.4, 5.2, 6.3, 11.5)

1. **Stored hearing on a reused Node (Req 4.4).** Of the stored hearing and the new one, keep the one with the later `heardAt`. If equal, keep the higher Confidence. If equal, keep the text that comes first in UTF-16 code-unit order (JavaScript `<`). Outcome_Nodes without text use time and Confidence only. Hearings equal on all three hold the same values, so the result never depends on merge order.
2. **Stored phrase on a speech Edge (Req 3.8).** Take two phrases: the Edge's stored phrase, dated at the Branch's Last_Confirmed before this step, and the step's prepared phrase, dated at the step's Time_Value (`at`). Sort them from latest date to earliest, and by UTF-16 code-unit order (JavaScript `<`) when the dates are equal. Store the first. Last_Confirmed is the latest `at` of every step merged through the Branch, so the stored phrase is always the one from the latest hearing, with ties broken by code-unit order, whatever the merge order.
3. **Current_Branch (Req 5.2, 5.3).** Among the Branches under one parent with the same Action (same action key), the Current_Branch is the first under this order:
   1. a Branch to a Prompt_Node or Known_Outcome before a Branch to `cut_off` or `unknown`;
   2. later `lastConfirmed` first;
   3. smaller child Node_Id first, in code-unit order.

   First_Heard is not used, because merging an older call lowers it, and Req 5.10 says an older call never changes the Current_Branch. Status is computed on each call and never stored (Req 5.5).
4. **Saved_Route choice (Req 6.3).** Among Nodes that carry the Goal_Label and are reachable through Current_Branches only, choose: the later route Last_Confirmed (the earliest `lastConfirmed` along the route); then more Actions; then the smaller target Node_Id.
5. **Goal_Labels over Max_Labels (Req 11.5).** Prepared labels the Node doesn't already carry are sorted in code-unit order and added one by one until the Node carries 4. The rest are left out and the step gets a `max_labels` report. A Node always stores its labels in code-unit order.

**Worked example.** Company `demo-haunted-helpline`. The ids below are real: they come from the record and hash defined above, computed with Node's own SHA-256. `node-id.test.ts` checks them.

| Node | Node_Id |
|---|---|
| Start_Node | `b595f28c8fe477452d658670096c622b` |
| prompt "press 1 for refunds" after connect | `bfc7dc9f55cae58e997de3796699b047` |
| `queue` after key `1` | `0adf7ee0b096e35a5ab62c07f6c9ce3a` |
| `person` after key `1` | `caacae6ec6d21170cfb28f249bff353e` |

- Call A: step 0 connect at 1000, prompt "Press one for refunds." heard at 1000, Confidence 0.90. Step 1 key `1` at 1005, outcome `queue` heard at 1010, Confidence 0.80, labels `["Refunds "]`.
- Call B: step 0 connect at 1000, prompt "press 1 for refunds" heard at 1000, Confidence 0.95, labels `["refunds", "billing", "sales"]`. Step 1 key `1` at 1005, outcome `person` heard at 1010, Confidence 0.70, labels `["refunds"]`.
- Call C: step 0 connect at 900, prompt "PRESS 1 FOR REFUNDS" heard at 900, Confidence 0.99, labels `["Payments", "accounts", "zebra"]`.

Merging A, B, C in any order gives the results below, except the prompt's labels and the `max_labels` report, which depend on whether B or C is merged first (see Rule 5):
- *Rule 1:* both prompts normalise to `press 1 for refunds`, so they are one Node. A and B were heard at the same time, so the higher Confidence wins: the text is "press 1 for refunds" with 0.95. C is older (900), so it changes nothing there.
- *Rule 5:* B and C together bring six labels to the prompt, two more than Max_Labels, and Req 11.5 keeps every label the prompt already carries. So whichever of B and C is merged second finds the prompt holding the other's three labels, adds one of its own and reports `max_labels`:
  - B before C: the prompt carries `billing`, `refunds`, `sales`. C adds `accounts`, `payments`, `zebra` in code-unit order with room for one: `accounts` goes in, the other two are left out, and C's merge reports `max_labels` at step 0. The labels are `accounts`, `billing`, `refunds`, `sales`.
  - C before B: the prompt carries `accounts`, `payments`, `zebra`. B adds `billing`, `refunds`, `sales` with room for one: `billing` goes in, and B's merge reports `max_labels` at step 0. The labels are `accounts`, `billing`, `payments`, `zebra`.

  This does not break order independence: Req 4.10 covers only merges that produce no Limit_Report.
- *Edge times:* the connect Edge has `firstHeard` 900 and `lastConfirmed` 1000.
- *Rule 3:* under the prompt, key `1` leads to `queue` and to `person`, both Known_Outcomes, both with `lastConfirmed` 1005. `0adf…` is smaller than `caac…`, so the `queue` Branch is current and `person` is superseded.
- *Rule 4:* `refunds` is on `queue` (route `[key 1]`, Last_Confirmed min(1000, 1005) = 1000) and on `person` (superseded, not reachable). When B is merged before C it is also on the prompt (route `[]`, Last_Confirmed 1000); equal Last_Confirmed, so the longer route wins. Either way the route is `[key "1"]` to `queue`, with `keysAndWaitsOnly: true`.
- *Trust* at now = 3,601,000 (one hour after 1000): lowest Confidence on the route is min(0.95, 0.80) = 0.80, so Trust_Score = 0.80 × 2,592,000,000 ÷ (2,592,000,000 + 3,600,000) ≈ 0.7989.

### Branch status (`branch-status.ts`, Req 5)

`currentBranches(index)` groups Edges by `(parent, actionKey)`, where `actionKey` is `connect`, `wait`, `key:<keys>` or `speech:<normalForm(phrase)>`, and picks one current Edge per group by rule 3. `branchStatus(tree, childId)` returns that Edge's status with its two times, `unknown_node` for an id not in the tree, and `start_node` for the Start_Node's id.

### Route_Finder (`route.ts`, Req 6, 7)

1. Trim the Goal_Label; if it is empty or longer than 160 code points, return `invalid_goal_label` (Req 6.9).
2. If `now` is not a whole number from 0 to 2⁵³ − 1, return `invalid_time` (Req 7.7).
3. Walk from the Start_Node, following only Current_Branches, keeping the route's Actions (without connect), its Last_Confirmed (minimum along the way) and its lowest Confidence.
4. A Node carries the label when one of its labels equals the query after `trim().toLowerCase()` on both (Req 6.1).
5. If some reachable Node carries it, choose by rule 4 and return a Saved_Route with `trustScore(lastConfirmed, lowestConfidence, now)`.
6. Otherwise return `only_superseded` if any Node in the tree carries it, else `no_matching_goal`.

The route does not depend on `now`; only the Trust_Score does (Req 6.13).

### Trust_Score (`trust.ts`, Req 7)

```
age   = max(0, now − lastConfirmed)          (ms)
trust = c × (H / (H + age))                   H = TRUST_HALF_AGE_MS = 2,592,000,000 (30 days)
c     = lowest Confidence among the route's Nodes (all Nodes after the Start_Node, target included)
```

- **H = 30 days.** A route confirmed 30 days ago is worth half a fresh one. Phone menus change every few months, so a month-old route is still likely to work and one from last season much less so. This is a chosen value, not a measured one. The call engine sets the threshold for playing a route.
- **Why this shape and not `2^(−age/H)`.** Each step is one IEEE 754 operation (subtract, add, divide, multiply), and each of those is correctly rounded, so each is monotone in its inputs. That makes Req 7.3 and 7.4 hold exactly in floating point. `Math.pow` and `Math.exp` are not guaranteed to be correctly rounded, so an exponential could break monotonicity by one unit in the last place.

Worked examples:

| Route | age | c | H ÷ (H + age) | Trust_Score |
|---|---|---|---|---|
| Confirmed an hour ago | 3,600,000 ms | 0.95 | 720 ÷ 721 = 0.99861 | 0.9487 |
| Confirmed 120 days ago | 10,368,000,000 ms | 0.5 | 30 ÷ 150 = 0.2 | 0.1000 |

Both values were computed with the formula in Node (0.94868 and 0.1).

How it meets Req 7:
- **7.1:** the only inputs are Last_Confirmed, now and the lowest Confidence.
- **7.2:** c is in [0, 1]. `H + age ≥ H > 0` (age ≥ 0 and the sum rounds no lower than H), so `H / (H + age)` is in (0, 1]. A product of two numbers in [0, 1] is in [0, 1], and rounding can't leave that range because 0 and 1 are representable.
- **7.3:** a later now gives an equal or larger age, a larger or equal sum, a smaller or equal quotient and a smaller or equal product. The route itself doesn't change with now (Req 6.13).
- **7.4:** an earlier or equal Last_Confirmed gives an equal or larger age. A lower or equal c with a lower or equal factor gives a lower or equal product, since all values are non-negative.
- **7.5:** the result is a pure function of its inputs.
- **7.6:** `max(0, …)` makes any now before Last_Confirmed behave as now = Last_Confirmed. `now − lastConfirmed` is exact, because both are whole numbers below 2⁵³.

### Map_View_Builder (`map-view.ts`, Req 8)

1. With an Active_Path, validate it exactly as the Merge does and return the same Path_Error (Req 8.5).
2. Walk the Active_Path from the Start_Node, computing each step's child Node_Id as the Merge does. If the id is missing, or present with different content, return `not_in_tree` for the first such step (Req 8.6).
3. List Nodes in the tree's canonical order (every Node after its parent) with `depth`, `active` and `here`. List Edges in the same order as their child Nodes, with `status` from `currentBranches` (the same function `branchStatus` uses) and `active`.

Exactly the Start_Node and the n Nodes and n Edges the path passes through are active. `here` is true only on the last one. With no Active_Path, nothing is active and no Node is `here` (Req 8.3, 8.4).

### Serializer and Loader (`schema/`, Req 9, 10)

**Serializer.** It writes the tree's fields in the fixed order shown in Data Models, using `JSON.stringify` on each string and number. The tree is already canonical, so equal trees give identical text (Req 9.4). It writes nothing but the schema version and the tree's fields: no time of saving, no derived status (Req 5.5, 9.2).

**JSON reader.** `readJson` is an iterative RFC 8259 parser with an explicit stack, so it never recurses. It accepts JSON white space only (space, tab, LF, CR) around the value, and returns `{ offset }` for anything else, including the empty string and trailing text. It keeps object members in text order, duplicates included. Values nested more than 64 levels deep are still parsed for syntax but replaced by `{ t: 'too_deep' }`, so memory stays small. Schema_Version 1 never nests more than 4 levels, so a `too_deep` value is always reported as a wrong type at a shallower field first. String escapes decode as in `JSON.parse`, lone surrogates included, and numbers are converted with `Number()` on the number's text, which gives the same double as `JSON.parse`.

**Loader stages, in the order of Req 10.15:**

1. `readJson` fails → `invalid_json` with the offset.
2. The top-level value is not an object, has no `schemaVersion` member, or its first `schemaVersion` is not a JSON number holding a whole number → `missing_version`. A string such as `"1"` is not a number.
3. The version is below 1 or above `CURRENT_SCHEMA_VERSION` → `unsupported_version` with the version found.
4. The reader for that version checks the shape (`invalid_shape`).
5. Structure checks (`invalid_tree`).
6. Limit checks (`limit_exceeded`).
7. Canonical order, deep freeze, return the tree.

Every stage returns a value; none throws (Req 10.9, 10.12). A Load_Error is returned with no tree (Req 10.8).

**Shape check for version 1 (Req 10.5).** It walks members in text order and reports the first bad field as a path from the top, such as `["nodes", 3, "confidence"]`. A missing required field is reported when its object closes, after any bad field written inside that object. A field is bad when:
- it is not part of the shape, or appears twice;
- it has the wrong JSON type, or is `too_deep`;
- `companyId` fails any rule of Req 1.12 (including more than 160 code points);
- a Confidence is outside 0 to 1, or a time is not a whole number from 0 to 2⁵³ − 1;
- `keys` is empty or holds a character other than `0`–`9`, `*`, `#`;
- a phrase, text or label is empty after trimming;
- a label is not equal to its own trimmed lower-case form, or is repeated on the Node;
- `outcome` is not one of the five kinds, `text` is present without `kind: "prompt"` or `outcome: "message"`, or absent where needed;
- the Start_Node has any field besides `id` and `kind`.

A `-0` Confidence or time loads as `0`.

**Structure checks (Req 10.6), in this order,** each reporting the rule and one Node_Id (the smallest in code-unit order when several are involved):
1. `duplicate_node_id`;
2. `unknown_node`: an Edge names a parent or child that isn't a Node;
3. `start_count`: not exactly one Start_Node;
4. `start_has_parent`;
5. `no_parent`: a non-start Node with no Edge into it;
6. `two_parents`;
7. `cycle`: a Node not reachable from the Start_Node (with one parent each, that only happens in a cycle);
8. `outcome_has_children`;
9. `misplaced_connect`: a connect Edge not from the Start_Node, or a non-connect Edge from it;
10. `first_heard_after_last_confirmed`;
11. `matching_siblings`: two children of one parent, through the same Action, that the Merge would match (Req 3.7);
12. `node_id_mismatch`: a stored id differs from the id recomputed from its parent, Edge and content.

**Limit checks (Req 10.7), in this order:** Max_Nodes, Max_Depth, Max_Children, Max_Labels, Max_Text_Length (texts, phrases, labels, and key strings). Each reports the Limit's name and value.

**Schema evolution (Req 10.10, 10.11, 10.13).** `CURRENT_SCHEMA_VERSION` starts at 1. `schema/load.ts` keeps a table `{ 1: readV1 }`. When the saved shape changes:
- add `schema/v2.ts` with `readV2`, raise `CURRENT_SCHEMA_VERSION` to 2, and change the Serializer to write version 2;
- keep `readV1`, followed by a pure `v1ToV2` step;
- add `test/samples/schema-v2.json` and its expected tree;
- keep every older sample and its test.

Changing the Normal_Form or the Node_Id record changes Node_Ids, so it counts as a shape change: the old version's reader must recompute ids, merging Nodes that now match, and the domain tag in the hash record (`"… v1"`) moves on with it.

`test/samples/schema-v1.json` is a hand-written tree with every Node kind, every Outcome_Kind, every Action kind, a Superseded_Branch, labels and non-English text. `schema-v1.expected.ts` holds the Menu_Tree it must load as.

## Data Models

### In-memory tree

A `MenuTree` is a deep-frozen plain object. Its canonical order:
- `nodes`: pre-order walk from the Start_Node, visiting children in ascending Node_Id order (code units, which for lowercase hex is numeric order);
- `edges`: one per non-start Node, in the same order as their child Nodes;
- `labels` on each Node: ascending code-unit order.

With this order, two trees meet Tree_Equality exactly when they are deep-equal, and `treesEqual` is a deep comparison. The Merge and the Loader always return canonical trees.

Invariants every produced tree holds (checked by the properties below):
- one Start_Node, first in `nodes`, with no Edge into it and no labels;
- every other Node has exactly one Edge into it, and every Node is reachable from the Start_Node;
- the connect Action is on every Edge from the Start_Node and on no other Edge;
- Outcome_Nodes have no children;
- `firstHeard ≤ lastConfirmed` on every Edge;
- no two children of one parent, through the same Action, match each other;
- every id equals the id recomputed from its parent, Edge and content;
- every Limit holds.

### Saved JSON, Schema_Version 1

Field order is fixed, as shown. Optional fields appear only where shown.

```json
{
  "schemaVersion": 1,
  "companyId": "demo-haunted-helpline",
  "nodes": [
    { "id": "b595f28c8fe477452d658670096c622b", "kind": "start" },
    { "id": "bfc7dc9f55cae58e997de3796699b047", "kind": "prompt", "text": "press 1 for refunds",
      "confidence": 0.95, "heardAt": 1000, "labels": ["accounts", "billing", "refunds", "sales"] },
    { "id": "0adf7ee0b096e35a5ab62c07f6c9ce3a", "kind": "outcome", "outcome": "queue",
      "confidence": 0.8, "heardAt": 1010, "labels": ["refunds"] }
  ],
  "edges": [
    { "parent": "b595f28c8fe477452d658670096c622b", "child": "bfc7dc9f55cae58e997de3796699b047",
      "action": { "kind": "connect" }, "firstHeard": 900, "lastConfirmed": 1000 },
    { "parent": "bfc7dc9f55cae58e997de3796699b047", "child": "0adf7ee0b096e35a5ab62c07f6c9ce3a",
      "action": { "kind": "key", "keys": "1" }, "firstHeard": 1005, "lastConfirmed": 1005 }
  ]
}
```

| Object | Fields, in written order |
|---|---|
| top | `schemaVersion`, `companyId`, `nodes`, `edges` |
| start node | `id`, `kind: "start"` |
| prompt node | `id`, `kind: "prompt"`, `text`, `confidence`, `heardAt`, `labels` |
| outcome node | `id`, `kind: "outcome"`, `outcome`, `text` (only for `message`), `confidence`, `heardAt`, `labels` |
| edge | `parent`, `child`, `action`, `firstHeard`, `lastConfirmed` |
| action | `kind` (`connect`, `key`, `speech`, `wait`), then `keys` for key or `phrase` for speech |

The Serializer writes no white space. The example above is spaced for reading. It is shortened too: it leaves out the `person` Node of the worked example, so it is not the full result.

### Limits and the size budget (Req 11)

| Limit | Value | Reason |
|---|---|---|
| Max_Depth | 12 | Real menus seldom go deeper than about 5 levels. A level can take two Path_Steps (a key, then a wait while a second part of the prompt plays), so 10 is a likely ceiling; 12 leaves room. A route then holds at most 11 Actions. |
| Max_Children | 16 | 12 keys (`0`–`9`, `*`, `#`) plus a wait, a speech answer and two Superseded_Branches. Multi-key Actions and further menu changes are rare. |
| Max_Text_Length | 160 code points | About one menu sentence ("For billing and payments, press 2."). The call engine sends long prompts as several segments, so one segment rarely needs more. This also caps labels, phrases, key strings and Company_Ids. It is the main driver of the byte budget below. |
| Max_Labels | 4 | One Node rarely serves more than a few departments. Each label can cost up to 960 bytes, so this matters for size. |
| Max_Nodes | 50 | The most the byte budget allows at the other limits, with margin. The demo helpline needs about 10; a real company explored over a few calls needs a few dozen. Pruning is a later spec. |

**Largest stored item.** One DynamoDB item, at most 400 KB, counting the UTF-8 bytes of attribute names and values ([constraints](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/Constraints.html), [item sizes](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/CapacityUnitCalculations.html)). This design takes 400 KB as 400,000 bytes. The server stores one tree per item: the key (`companyId`, up to 160 bytes), the JSON text as a string attribute, and a few small attributes such as a version counter. It reserves 40,000 bytes for those, so **the largest JSON text the server can afford is 360,000 bytes.**

**Worst case per stored text.** `JSON.stringify` turns a code point into at most 6 bytes of UTF-8: a control character such as U+0001 becomes `\u0001` (6 ASCII bytes), and a lone surrogate becomes `\ud800` (6 bytes). A quote or backslash becomes 2 bytes, an astral character 4 bytes, and any other BMP character at most 3 bytes. So a 160-code-point text costs at most 960 bytes, plus 2 for its quotes.

**Worst-case tree** at every Limit at once: 50 Nodes, Company_Id of 160 characters, and every non-start Node costed as if it were a `message` outcome (the largest Node shape) with 160-code-point text, 4 labels of 160 code points and an Edge with a 160-code-point phrase. Ids are 32 bytes. Confidences are costed at 24 bytes (the longest a double in [0, 1] prints, for example `0.0000012345678901234567`) and times at 16 bytes (`9007199254740991`).

| Part | Bytes | How |
|---|---|---|
| `{"schemaVersion":1,"companyId":"` | 32 | |
| Company_Id | 160 | ASCII |
| `","nodes":[` | 11 | |
| Start_Node `{"id":"…","kind":"start"}` | 56 | 7 + 32 + 10 + 5 + 2 |
| 49 × Node | 243,873 | 49 × 4,977 |
| `],"edges":[` | 11 | |
| 49 × Edge, minus the last comma | 56,398 | 49 × 1,151 − 1 |
| `]}` | 2 | |
| **Total** | **300,543** | |

One Node, 4,977 bytes: the fixed text `{"id":"` (7), id (32), `","kind":"` (10), `outcome` (7), `","outcome":"` (13), `message` (7), `","text":"` (10), text (960), `","confidence":` (15), Confidence (24), `,"heardAt":` (11), time (16), `,"labels":[` (11), 4 labels of 962 bytes with 3 commas (3,851), `]}` (2), and the comma before it (1).

One Edge, 1,151 bytes: `{"parent":"` (11), id (32), `","child":"` (11), id (32), `","action":{"kind":"` (20), `speech` (6), `","phrase":"` (12), phrase (960), `"},"firstHeard":` (16), time (16), `,"lastConfirmed":` (17), time (16), `}` (1), comma (1).

A JSON document built to exactly this description measured 300,543 bytes in Node. Real trees can't reach it, because prompts can't be leaves and connect Edges have no phrase, so it is an upper bound. It is 59,457 bytes (17%) under the 360,000-byte budget and 99,457 bytes under 400,000.

**Test:** `packages/menu-map/test/limits-size.test.ts`, named `serialized tree at every Limit fits the item budget`. It builds, through `merge`, the largest tree the Limits allow (50 Nodes, a chain at depth 12, a Node with 16 children, every text, phrase and label at 160 code points of U+0001, 4 labels on every Node, 160-character Company_Id). It repeats this with lone surrogates and with 4-byte characters. For each tree it checks that the UTF-8 length of `serializeTree(tree)` is at most 300,543 and at most 360,000, and that `loadTree` loads it back. A second test checks that the hand-built upper-bound document above measures exactly 300,543 bytes, so a change to the JSON layout shows up as a failing number.

### Map_View

```ts
export type MapViewAction =
  | { readonly kind: 'connect' } | { readonly kind: 'wait' }
  | { readonly kind: 'key'; readonly keys: string }
  | { readonly kind: 'speech'; readonly phrase: string };

export interface MapViewNode {
  readonly id: NodeId;
  readonly parentId: NodeId | null;
  readonly kind: 'start' | 'prompt' | 'outcome';
  readonly outcome: OutcomeKind | null;       // Outcome_Nodes only
  readonly text: string | null;               // prompt text or message text
  readonly confidence: number | null;         // Prompt_Nodes only (Req 8.1)
  readonly labels: readonly string[];
  readonly depth: number;
  readonly active: boolean;
  readonly here: boolean;                     // the Node the call is at now
}
export interface MapViewEdge {
  readonly parentId: NodeId;
  readonly childId: NodeId;
  readonly action: MapViewAction;
  readonly firstHeard: TimeValue;
  readonly lastConfirmed: TimeValue;
  readonly status: 'current' | 'superseded';
  readonly active: boolean;
}
export interface MapView {
  readonly companyId: string;
  readonly nodes: readonly MapViewNode[];
  readonly edges: readonly MapViewEdge[];
}
```

Every field is a string, a finite number, a boolean, null, an array or a plain object. There are no `undefined` values and no optional fields (Req 8.8).

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system-essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

The library is pure, so property-based testing fits it well. Properties 1 to 39 are one each for the "FOR ALL" criteria of requirements.md, in order. Properties 40 to 49 support other criteria that the prework found testable as properties. Each property is one fast-check test, run through `checkProperty` with the shared `NUM_RUNS = 200`, and titled `Feature: menu-map, Property <n>: <title>`.

### Generators

They live in `packages/menu-map/test/support/arbitraries.ts` (random values) and `test/support/builders.ts` (trees built to a shape). Every tree a generator returns is built with `emptyTree` and `merge`, so it is a tree "produced by the Menu_Map".

Rules every generator keeps (Req 17):
- Company_Ids are kebab-case and start with a letter.
- Key_Actions hold 1 to 6 keys.
- No generated text or id holds more than 6 ASCII digits. A shrunk counterexample written into a regression test can then never look like a phone number to the Phone_Number_Check.

| Generator | Produces | Hard cases it reaches |
|---|---|---|
| `companyIdArb` | 1 to 4 segments of `[a-z0-9]{1,8}` joined by `-`, first character a letter | single-letter ids, digits after the first character |
| `maxCompanyIdArb` | kebab-case ids of exactly 160 characters | Max_Text_Length on the id |
| `invalidCompanyIdArb` | ids that break one or more rules of Req 1.12: `''` (a); 161 characters (b); upper case, space, `_` (c); leading digit or hyphen (d); trailing `-` (e); `--` (f); and ids that break two or three rules at once, such as `-A`, `a--` and `9--` | every rule, and the "first rule broken" order |
| `timeArb` | whole numbers: small (0 to 2,000,000), 0, 2⁵³ − 1, and the full range | equal times, extremes |
| `timelineArb(n)` | n nondecreasing step times, each `heardAt` ≥ its `at`, gaps of 0 included | equal Time_Values (Req 2.12) |
| `confidenceArb` | doubles in [0, 1], plus 0, 1, 0.5 and `-0` | `-0` normalisation, ties |
| `menuTextArb` | prompts built from a small vocabulary ("press", "one", "1", "for", "sales", "star", "#", "pound", "hash", "you've", "you’ve", "we're", "were", "company's", "um", "Für", "drücken", "café", "ÉCRIVEZ", "ΠΡΟΣΟΧΗ", "ΠΑΤΗΣΤΕ", "Πατήστε", "ΟΔΟΣ", "οδος", "ΣΑΣ", "НАЖМИТЕ", "ՍԵՂՄԵՔ", "İPTAL", "ǅ", "𐐔𐐯𐑅𐐯𐑉𐐯𐐻", "日本語") joined by varied white space and punctuation, with random A–Z case | frequent matches and near-misses, number words, key names, contractions, upper- and lower-case non-English letters (Greek with Σ inside and at the end of words, Cyrillic, Armenian, Turkish İ, a titlecase digraph, an astral cased script) |
| `anyTextArb` | 1 to 200 code points, each either any code point or one of `"`, `\`, LF, CR, tab, U+2028, U+0000, U+0001, `'`, `’`, `é`, `e` + U+0301, `ß`, `Σ`, `σ`, `ς`, `Α`, `İ`, `Д`, `𐐀`, `日`, `😀`, lone `\uD800`, lone `\uDFFF`, `١`, `１` | quotes, backslashes, line breaks, control characters, non-English letters, astral characters, lone surrogates, non-ASCII digits |
| `casedTextArb` | 0 to 12 code points, mostly from: Σ, σ, ς and other Greek letters in both cases; case-ignorable characters (`.`, `:`, `'`, `’`, `·`, U+0301, U+0345, U+00AD, U+200D, U+02C6, `^`); uncased characters (`,`, space, `1`); cased letters of other scripts (A, a, I, i, İ, Ì, Д, Ա, ǅ, 𐐀); sometimes any code point | every Final_Sigma context: Σ before and after cased letters with case-ignorable characters between (Property 49) |
| `maxTextArb` | texts of exactly 160 code points drawn from the same special characters | Max_Text_Length in the most expensive characters |
| `longTextArb` | 161 to 400 code points, sometimes with more than 160 leading spaces | cutting (Req 11.4), the trim-before-cut rule |
| `textArb` | `menuTextArb`, `anyTextArb`, `longTextArb`, weighted 6 : 3 : 1 | |
| `variantArb(text)` | a text the Normal_Form must judge the same. Transforms, applied in this order: whole-word number word ↔ digit, `star` ↔ `*`, `pound`/`hash` ↔ `#`, contraction ↔ full form; A–Z case changes; white space added, removed or changed (any White_Space kind) where there is already white space or at the ends; NFC ↔ NFD; filler tokens added; `’` ↔ `'`; apostrophes inserted only inside words that are not number words or key names and don't then form a listed contraction; last, 1 to 3 punctuation marks inserted anywhere, inside words too, except at excluded places (see below) | every clause of Req 3.2, 3.16 to 3.18, within the exception in Req 3.2; marks inside words, which reach the Final_Sigma case ("ΠΡΟΣΟΧΗ" → "ΠΡΟΣ,ΟΧΗ") |
| `labelArb` | `refunds`, `billing`, `sales`, `agent`, `accounts`, with variants such as ` Refunds ` and `REFUNDS`; sometimes `anyTextArb` or `longTextArb` | trimming, case, cutting |
| `keyActionArb` | 1 to 6 keys from `0`–`9`, `*`, `#`, weighted towards single keys | `1` against `12`, shared keys across calls |
| `phraseArb` | short spoken answers ("I need a refund", "agent", "billing") and their `variantArb` forms | speech matching and the phrase rule |
| `actionArb` | key, speech or wait | every Action kind after step 0 |
| `heardArb` | a prompt (`textArb`), or an outcome of each of the five kinds (`message` with `textArb`), with `confidenceArb` and 0 to 3 `labelArb` labels | every Outcome_Kind |
| `menuModelArb` | a small fictional menu: prompts with 1 to 5 key options leading to sub-prompts or outcomes, each prompt with 1 to 3 wordings, depth up to 5 | paths that overlap the way real calls do |
| `callsOnMenuArb(model)` | 1 to 8 Call_Paths that walk the model with random wordings, `timelineArb` times and labels; sometimes a "changed menu" version of the model with one child swapped | reused Nodes, Superseded_Branches |
| `validPathArb` | a Valid_Call_Path: step 0 connect, then 0 to 13 steps of `actionArb`, last `heardArb` may be an outcome, earlier ones prompts | paths deeper than Max_Depth |
| `brokenPathArb` | a valid path with 1 to 3 faults: no steps, connect missing or repeated, outcome before the end, keys `''`/`a`/` `/`1 2`, white-space-only text (U+0020, U+3000, U+0085, U+2028), Confidence NaN/−0.01/1.01/Infinity, time −1/0.5/NaN/Infinity/2⁵³, heard before action, step before the previous heard time | every criterion of Req 2.5 to 2.12, in combination |
| `treeArb` | `emptyTree(companyId)` with `callsOnMenuArb` merged in random order, sometimes followed by a few `validPathArb` paths | ordinary trees |
| `supersededTreeArb` | purpose-built: path P, then path Q equal to P up to step k but with a different Heard_Item at k for the same Action, at later times; variants where Q's item is `cut_off` or `unknown` | Superseded_Branches by construction, including the rule that a dropped call never hides a working route |
| `atMaxDepthArb` | a path of exactly 12 Edges below the Start_Node, and an "over" variant with a 13th step | Max_Depth |
| `atMaxChildrenArb` | 16 paths sharing step 0 and differing in step 1's Action (`0`–`9`, `*`, `#`, `11`–`14`, all within 1 to 6 keys), and a 17th "over" path | Max_Children |
| `atMaxLabelsArb` | a Node given 4 labels, then a step adding 2 more | Max_Labels |
| `atMaxNodesArb` | a breadth-first fill to exactly 50 Nodes (start, one prompt, prompts with up to 16 children each), and a 51st "over" path | Max_Nodes |
| `atAllLimitsArb` | all of the above at once, with every text from `maxTextArb` and a `maxCompanyIdArb` id | every Limit together (also the size test) |
| `anyTreeArb` | `treeArb`, `supersededTreeArb` and the limit builders, weighted towards `treeArb` | |
| `divergingPathsArb(tree)` | P and Q whose first k + 1 steps match (Q's are `variantArb` spellings of P's, times and confidences drawn separately), different Action keys at k + 1, then independent tails | Diverging_Paths with spelling differences in the shared part |
| `prefixArb(path)` | the first n steps of a path, n from 1 to its length | Path_Prefixes |
| `nowArb(route)` | `timeArb`, plus values before the route's Last_Confirmed | Req 7.6 |
| `shuffledJsonArb(tree)` | `serializeTree(tree)` with `nodes`, `edges` and each `labels` array shuffled | equal trees written in different orders |
| `loaderInputArb` | any string; `fc.json()` text; saved trees; saved trees with one change (field dropped, added, retyped; `schemaVersion` `"1"`, 0, 2, 1.5; duplicate id; second parent; cycle; misplaced connect; First_Heard after Last_Confirmed; matching siblings; wrong id; over a Limit); nesting up to 100,000 levels; trailing text; a leading BOM | every Load_Error code and stage |

**How `variantArb` places punctuation.** A text is handled as a list of code points, and a mark goes between two code points or at either end, never inside a surrogate pair. A *letter* is a code point of category L or M, as in the Normal_Form. The *table words* are the 13 words of step 1: `zero` to `nine`, `star`, `pound`, `hash`.

1. Pick the mark m from category P, leaving out `*`, `#`, `'` and `’`. The list is built at test time with `/\p{P}/u` over every code point (855 marks in Node 24.9), weighted towards `,` `.` `-` `!` `?` `:` `;` `(` `)` `"` `…` `–` `¿` `、` `。`.
2. Pick a place i from 0 to n, where n is the number of code points in the text t. Let t′ be t with m inserted at i.
3. Find three runs of letters:
   - **before**: the longest run of letters in t′ that ends directly before m (none if the code point before m is not a letter);
   - **after**: the longest run of letters in t′ that starts directly after m (none if the code point after m is not a letter);
   - **split**: if the code points on both sides of i in t are letters, the longest run of letters in t that holds both, which m cuts in two (none otherwise).
4. The place is excluded if any of these runs is made only of ASCII letters and, lower-cased, is a table word. Then pick another place; if every place is excluded, insert no mark.

Examples: "someone" → "some-one" is excluded (after = `one`); "phone" → "ph.one" is excluded (after = `one`); "seven" → "sev-en" is excluded (split = `seven`); "1one" → "1-one" is excluded (after = `one`); "stars" → "star.s" is excluded (before = `star`); "press one" → "press ,one" is excluded; "ΠΡΟΣΟΧΗ" → "ΠΡΟΣ,ΟΧΗ" and "sales" → "sa-les" are allowed.

Why the variant is still judged the same (Req 3.2):
- Whether a run of letters is a whole word depends only on the code points directly beside it. Inserting m changes the neighbours only of the before and after runs, and cuts only the split run. All three are checked.
- Step 1 replaces only runs made of ASCII letters that are table words. So outside the excluded places, step 1 replaces the same words in t and t′.
- Steps 2 and 3 then work code point by code point, and step 5 deletes m. So t and t′ are equal after step 5, as "Why punctuation is safe" shows.

The rule is stricter than Req 3.2's exception: it also skips a mark next to a table word that is not a whole word (such as the `one` in "1one."). That only removes cases; every pair it produces lies inside Req 3.2. Each insertion is checked against the text as it stands after the transforms before it, and punctuation goes last so no later transform can turn a neighbour into a table word. `variantArb` makes no deletions of marks: Properties 4 and 41 make the judgement symmetric, so a deletion is the same pair read the other way.

A generator self-test samples 1,000 values from `companyIdArb`, `keyActionArb` and the text generators and checks the rules above (Req 17.10, 17.11). It also checks, for 1,000 `variantArb` results with an inserted mark, that each inserted mark obeys the exclusion rule, and that the share of marks placed inside a word (letters on both sides) is above 20%, so the wider placement is really exercised.

Shared helpers: `checkTreeInvariants(tree)` checks every invariant listed in Data Models. `referenceBreaks(path)` is a plain, separate implementation of Req 2.5 to 2.12 used as an oracle.

### Property 1: First_Heard never after Last_Confirmed

*For any* Menu_Tree produced by the Menu_Map, every Edge has `firstHeard ≤ lastConfirmed`.

Generators: `anyTreeArb`.

**Validates: Requirements 1.10**

### Property 2: Produced trees respect every Limit

*For any* Menu_Tree produced by the Menu_Map, it has at most 50 Nodes, no Node deeper than 12, no Node with more than 16 children, no Node with more than 4 labels, and no stored text, phrase, label or key string longer than 160 code points.

Generators: `anyTreeArb`, with extra `longTextArb`, `atMaxLabelsArb` and "over" paths merged in.

**Validates: Requirements 1.11**

### Property 3: A Path_Error exactly when the path breaks a rule

*For any* Menu_Tree T returned by `emptyTree`, by `loadTree`, or by `merge` from such a tree, and any Call_Path P whose Company_Id is character-for-character equal to T's, `merge(T, P)` returns a Path_Error exactly when `referenceBreaks(P)` reports at least one of Req 2.5 to 2.12.

Generators: T from `emptyTree(companyIdArb)`, from `anyTreeArb` (built by `merge`), and from `loadTree(serializeTree(…))` of those; P from `validPathArb` and `brokenPathArb` (half each), given T's Company_Id.

**Validates: Requirements 2.16**

### Property 4: The Text_Matcher is symmetric

*For any* texts a and b, `sameText(a, b) === sameText(b, a)`.

Generators: pairs from `textArb`, and pairs (a, `variantArb(a)`).

**Validates: Requirements 3.3**

### Property 5: The Text_Matcher is reflexive

*For any* text a, `sameText(a, a)` is true.

Generators: `textArb`, `anyTextArb`.

**Validates: Requirements 3.4**

### Property 6: The Text_Matcher is total and stable

*For any* pair of texts, including empty, very long and lone-surrogate texts, `sameText` returns a boolean without throwing, and returns the same boolean when called again after any other `sameText` calls.

Generators: `fc.string({ unit: 'binary' })` up to 2,000 code points, `anyTextArb`, `''`, and a list of other pairs called in between.

**Validates: Requirements 3.5**

### Property 7: No two matching siblings

*For any* Menu_Tree produced by the Menu_Map, no parent Node has two child Nodes, reached through the same Action key, whose heard keys (kind, Outcome_Kind, Normal_Form) are equal.

Generators: `treeArb` built from `callsOnMenuArb` with many wordings per prompt, `supersededTreeArb`.

**Validates: Requirements 3.7**

### Property 8: Different digit sequences never match

*For any* texts a and b whose digit sequences differ, `sameText(a, b)` is false. The digit sequence is computed by a separate reference function: whole-word number words written as digits on the raw text, then the `0`–`9` in order.

Generators: `menuTextArb` with digits and number words inserted, pairs (a, a with one digit or number word added, removed, swapped or moved), `anyTextArb`.

**Validates: Requirements 3.11**

### Property 9: Equal trees merge equally

*For any* Menu_Trees T1 and T2 that meet Tree_Equality, and any Call_Path P, `merge(T1, P)` and `merge(T2, P)` give deep-equal results: equal trees with the same reports, or the same Path_Error.

Generators: T1 from `anyTreeArb`; T2 from `loadTree(shuffledJsonArb(T1))`; P from `validPathArb` or `brokenPathArb`.

**Validates: Requirements 3.13**

### Property 10: The Text_Matcher is transitive

*For any* texts a, b and c where `sameText(a, b)` and `sameText(b, c)` are true, `sameText(a, c)` is true.

Generators: a from `textArb`, b from `variantArb(a)`, c from `variantArb(b)`; also unrelated triples.

**Validates: Requirements 3.15**

### Property 11: Merging the same path twice changes nothing

*For any* Menu_Tree T and Call_Path P that merges without a Path_Error, merging P into `merge(T, P)` gives a tree equal to `merge(T, P)`.

Generators: `anyTreeArb`, `validPathArb`, and paths from `callsOnMenuArb`.

**Validates: Requirements 4.7**

### Property 12: No known branch is lost

*For any* Menu_Tree T and Call_Path P that merges without a Path_Error, the result holds every Node of T with the same id, kind and Outcome_Kind, every Edge of T with the same parent, child and Action key, and every label of every Node of T.

Generators: `anyTreeArb`, `validPathArb`, paths from `callsOnMenuArb` of a changed menu.

**Validates: Requirements 4.8**

### Property 13: Branch times only move outward

*For any* Menu_Tree T and Call_Path P that merges without a Path_Error, every Edge of T has, in the result, a `lastConfirmed` no earlier and a `firstHeard` no later than in T.

Generators: `anyTreeArb`, `validPathArb` with times both before and after T's.

**Validates: Requirements 4.9**

### Property 14: Diverging paths merge in either order

*For any* Menu_Tree T and Diverging_Paths P and Q that merge without a Path_Error, where none of the four merges reports a Limit, `merge(merge(T, P), Q)` equals `merge(merge(T, Q), P)`.

Generators: `anyTreeArb` (small), `divergingPathsArb`; cases with a Limit_Report are discarded with `fc.pre`.

**Validates: Requirements 4.10**

### Property 15: A prefix first, then the whole path, ends where the whole path ends

*For any* Menu_Tree T, Call_Path P that merges without a Path_Error, and Path_Prefix R of P, `merge(merge(T, R), P)` equals `merge(T, P)`.

Generators: `anyTreeArb`, `validPathArb`, `prefixArb`.

**Validates: Requirements 4.11**

### Property 16: The Merge is deterministic

*For any* Menu_Tree T and Call_Path P, two calls of `merge(T, P)` give deep-equal results: equal trees with identical Limit_Report lists in the same order and identical `collision` fields, or identical Path_Errors.

Generators: `anyTreeArb`, `validPathArb`, `brokenPathArb`.

**Validates: Requirements 4.12**

### Property 17: A merge changes only what the call passed through

*For any* Menu_Tree T and Call_Path P that merges without a Path_Error, every Edge of T that P does not pass through keeps both times, and every Node of T that P does not reach keeps its text, Confidence, `heardAt` and labels.

Generators: `anyTreeArb`, `validPathArb`, paths from `callsOnMenuArb`.

**Validates: Requirements 4.13**

### Property 18: A newer call's branches become current

*For any* Menu_Tree T and Valid_Call_Path P whose times are all later than every time in T, where the merge reports no Limit, every Edge P passes through that leads to a Prompt_Node or a Known_Outcome is the Current_Branch in the result.

Generators: `anyTreeArb` with times up to 1,000,000; `validPathArb` shifted to start after T's latest time; Limit cases discarded.

**Validates: Requirements 5.7**

### Property 19: An older call never changes the current branch

*For any* Menu_Tree T and Valid_Call_Path P whose times are all earlier than every time in T, where the merge reports no Limit, every parent and Action key that has in T a Branch to a Prompt_Node or Known_Outcome has the same Current_Branch in the result as in T.

Generators: `anyTreeArb` with times from 10⁹; `validPathArb` with times below 10⁶, often walking T's own menu so it reuses T's Branches.

**Validates: Requirements 5.10**

### Property 20: A saved route exists in the tree

*For any* Menu_Tree T, valid Goal_Label G and Time_Value N for which `findRoute` returns a Saved_Route, following the Current_Branch for connect and then the Current_Branch for each of the route's Actions in turn always finds a Branch, ends at a Node carrying G, and passes through Branches whose earliest `lastConfirmed` equals the route's Last_Confirmed. The route holds no connect Action, at most 11 Actions, and `keysAndWaitsOnly` is true exactly when it holds no speech Action.

Generators: `anyTreeArb` with labels from `labelArb`; G from `labelArb` variants; N from `timeArb`.

**Validates: Requirements 6.10**

### Property 21: No_Route reasons are exact

*For any* Menu_Tree T and valid Goal_Label G, `findRoute` returns `no_matching_goal` exactly when no Node carries G, `only_superseded` exactly when some Node carries G but none is reachable through Current_Branches only, and a Saved_Route otherwise. A separate reference walk decides each case.

Generators: `anyTreeArb`, `supersededTreeArb` with labels placed only below Superseded_Branches, G from `labelArb` and from labels absent from the tree.

**Validates: Requirements 6.11**

### Property 22: The route a newer call took is the one found

*For any* Menu_Tree T and Valid_Call_Path P ending in a Known_Outcome that carries a valid label G, where every time in P is later than every time in T and the merge reports no Limit, `findRoute(merge(T, P), G, now)` returns a Saved_Route whose Actions equal P's Actions without connect (speech phrases judged by `sameText`) and whose Last_Confirmed equals P's first step time.

Generators: `anyTreeArb`, `validPathArb` ending in `queue`, `person` or `message` with G among its labels, times shifted after T's; Limit cases discarded.

**Validates: Requirements 6.12**

### Property 23: Route finding is deterministic and "now" changes only trust

*For any* Menu_Tree T, valid Goal_Label G and Time_Values N1 and N2, two calls with N1 give equal results and leave T unchanged, and the call with N2 gives the same Actions, target and Last_Confirmed, or the same No_Route reason.

Generators: `anyTreeArb`, `labelArb`, `timeArb` pairs.

**Validates: Requirements 6.13**

### Property 24: Trust_Score stays in [0, 1]

*For any* Menu_Tree, Goal_Label and valid now for which a Saved_Route is returned, its Trust_Score is a number in [0, 1]. The same holds for `trustScore(lastConfirmed, c, now)` on any valid times and any c in [0, 1].

Generators: `anyTreeArb` with `labelArb`, `timeArb` including 2⁵³ − 1 and values before Last_Confirmed; `confidenceArb` for the direct form.

**Validates: Requirements 7.2**

### Property 25: Trust never rises as time passes

*For any* Menu_Tree T, Goal_Label G and valid N1 < N2 for which both calls return Saved_Routes with the same Actions, the Trust_Score at N2 is at most the Trust_Score at N1.

Generators: `anyTreeArb`, `labelArb`, ordered pairs from `timeArb`, including pairs on both sides of the route's Last_Confirmed.

**Validates: Requirements 7.3**

### Property 26: Older or less sure routes never score higher

*For any* two routes R1 and R2 scored at the same valid now, with R1's Last_Confirmed ≤ R2's and R1's lowest Confidence ≤ R2's, `trustScore(R1) ≤ trustScore(R2)`.

Generators: `timeArb` for now and two ordered Last_Confirmed values; two ordered values from `confidenceArb`. Tested on `trustScore` directly, and on pairs of Saved_Routes from one `anyTreeArb` tree.

**Validates: Requirements 7.4**

### Property 27: Trust_Score is deterministic

*For any* Menu_Tree T, Goal_Label G and valid N, repeated calls to `findRoute(T, G, N)` give the same Trust_Score.

Generators: `anyTreeArb`, `labelArb`, `timeArb`.

**Validates: Requirements 7.5**

### Property 28: The Map_View is plain JSON

*For any* Menu_Tree T and Active_Path A (or none) for which `buildMapView` returns a Map_View, the view holds only strings, finite numbers, booleans, null, arrays and plain objects, with no `undefined`, and `JSON.parse(JSON.stringify(view))` deep-equals it.

Generators: `anyTreeArb`; A from the paths the tree was built with and their prefixes, or none.

**Validates: Requirements 8.8**

### Property 29: Drawn Nodes keep their place as the tree grows

*For any* Menu_Tree T and Valid_Call_Path P, every Node id in the Map_View of T appears in the Map_View of `merge(T, P)` with the same parent id and kind.

Generators: `anyTreeArb`, `validPathArb`, paths from `callsOnMenuArb`.

**Validates: Requirements 8.9**

### Property 30: Equal trees give equal Map_Views

*For any* Menu_Trees T1 and T2 equal under Tree_Equality and any Active_Path A, `buildMapView(T1, A)` and `buildMapView(T2, A)` are deep-equal, Node and Edge order included.

Generators: T1 from `anyTreeArb`, T2 from `loadTree(shuffledJsonArb(T1))`, A as in Property 28.

**Validates: Requirements 8.10**

### Property 31: Equal trees save to identical text

*For any* Menu_Trees T1 and T2 equal under Tree_Equality, however their Nodes, Edges and labels were ordered or added, `serializeTree(T1) === serializeTree(T2)`, on every call.

Generators: T1 from `anyTreeArb`; T2 from `loadTree(shuffledJsonArb(T1))`, and from merging the same commuting paths in another order.

**Validates: Requirements 9.4**

### Property 32: Save then load gives the same tree

*For any* Menu_Tree T produced by the Menu_Map, `loadTree(serializeTree(T))` succeeds and gives a tree equal to T, with every time and Confidence the same number under `Object.is`.

Generators: `anyTreeArb` including `emptyTree` alone, `supersededTreeArb`, every Outcome_Kind and Action kind through `heardArb` and `actionArb`, texts and labels from `anyTextArb` and `maxTextArb`, and the trees from `atMaxDepthArb`, `atMaxChildrenArb`, `atMaxLabelsArb`, `atMaxNodesArb` and `atAllLimitsArb`.

**Validates: Requirements 9.5**

### Property 33: Save, load, save gives identical text

*For any* Menu_Tree T produced by the Menu_Map, saving the tree loaded from `serializeTree(T)` gives text identical to `serializeTree(T)`.

Generators: as Property 32.

**Validates: Requirements 9.6**

### Property 34: The Loader is total and stable

*For any* string S, `loadTree(S)` returns either a tree or a Load_Error without throwing, and a second call returns a deep-equal result.

Generators: `loaderInputArb`.

**Validates: Requirements 10.12**

### Property 35: A loaded tree is never half-valid

*For any* string S for which `loadTree` returns a tree, `checkTreeInvariants` passes: every rule of Req 1, no matching siblings, and every Limit.

Generators: `loaderInputArb`, weighted towards saved trees with one change so that many inputs load.

**Validates: Requirements 10.14**

### Property 36: Limits hold after any run of merges

*For any* Menu_Tree T that satisfies every Limit (the empty tree included) and any list of Call_Paths merged one after another, keeping the tree when a merge returns a Path_Error, the final tree satisfies every Limit, every merge's Limit_Reports are in rising step index with same-step reports in `LIMIT_REPORT_ORDER`, at most one `max_text_length` report per step, and none after the stopping step, and `loadTree(serializeTree(final))` succeeds.

Generators: T from `emptyTree` and the limit builders; 1 to 10 paths from `validPathArb`, `brokenPathArb`, "over" paths and `longTextArb` texts.

**Validates: Requirements 11.6**

### Property 37: A merge that hit a Limit repeats exactly

*For any* Menu_Tree T that satisfies every Limit and Valid_Call_Path P whose merge returns a Limit_Report, merging P again into the result gives an equal tree and the same Limit_Report list.

Generators: the limit builders with their "over" paths; `validPathArb` with `longTextArb` texts and extra labels; T from `atAllLimitsArb`.

**Validates: Requirements 11.7**

### Property 38: Arguments are never changed

*For any* exported function and any arguments, a `structuredClone` of each argument taken before the call deep-equals the argument after the call, including calls that return a Path_Error, a Load_Error, a No_Route or a route error.

Generators: per function: `emptyTree` (`companyIdArb`, `invalidCompanyIdArb`), `merge` (`anyTreeArb`, `validPathArb`, `brokenPathArb`), `sameText` and `normalForm` (`textArb`), `branchStatus` (tree, its ids and random ids), `findRoute` (tree, `labelArb`, `timeArb` and invalid values), `buildMapView` (tree, paths or none), `serializeTree`, `loadTree` (`loaderInputArb`), `treesEqual`.

**Validates: Requirements 12.2**

### Property 39: Deep-equal inputs give equal results

*For any* exported function and two deep-equal argument lists, the two calls give equal results (Tree_Equality for trees, deep equality otherwise), whatever other exported functions were called before or between them.

Generators: as Property 38, with the second argument list from `structuredClone` and a random list of other calls run in between.

**Validates: Requirements 12.5**

### Property 40: Allowed differences are judged the same

*For any* text a and any variant b of a that changes only what Req 3.2, 3.16, 3.17 and 3.18 allow, outside the exception in Req 3.2, `sameText(a, b)` is true.

Generators: `menuTextArb`, `anyTextArb`, `variantArb`, with punctuation placed inside words as "How `variantArb` places punctuation" defines.

**Validates: Requirements 3.2, 3.16, 3.17, 3.18**

### Property 41: The Text_Matcher is equality of Normal_Forms

*For any* texts a and b, `sameText(a, b) === (normalForm(a) === normalForm(b))`.

Generators: pairs from `textArb`, and (a, `variantArb(a)`).

**Validates: Requirements 3.14, 3.19, 3.21**

### Property 42: Same Node_Id exactly when the Merge would match

*For any* parent id, two Actions and two prepared Heard_Items, `childNodeId` gives equal ids exactly when the Actions are the same under Req 3.9 and the items match under Req 3.6 and 3.10 (same kind, same Outcome_Kind, and `sameText` on prompt and `message` texts), judged by a separate reference function. A prompt and an outcome never share an id.

Generators: `keyActionArb`, `phraseArb` with variants, wait; `heardArb` with variants of each text.

**Validates: Requirements 4.6, 3.6, 3.9, 3.10, 3.12**

### Property 43: A merged path can be walked in the result

*For any* Menu_Tree T and Valid_Call_Path P whose merge reports no structural Limit and no collision, walking P in the result with `childNodeId` finds a Node for every step, the walk's parent at step i is the Node of step i − 1 (the Start_Node for step 0), and `buildMapView(result, P)` marks exactly P's Nodes, P's Edges and the Start_Node active, with `here` on the last Node only.

Generators: `anyTreeArb`, `validPathArb`.

**Validates: Requirements 4.1, 8.3**

### Property 44: SHA-256 matches a reference

*For any* byte array up to 1,000 bytes, `sha256(bytes)` equals the digest from `node:crypto`.

Generators: `fc.uint8Array({ maxLength: 1000 })`, with lengths around the 55, 56, 63 and 64 byte block edges weighted up.

**Validates: Requirements 4.6**

### Property 45: The JSON reader agrees with JSON.parse

*For any* string S up to 1,000 levels deep, `readJson(S)` succeeds exactly when `JSON.parse(S)` does, and for any JSON value V the reader's result for `JSON.stringify(V)` converts to a value deep-equal to V.

Generators: `fc.json()`, `fc.jsonValue()`, `anyTextArb`, valid JSON with one character changed, inserted or removed.

**Validates: Requirements 10.4, 10.9**

### Property 46: The Path_Error chosen follows the fixed order

*For any* Menu_Tree T and Call_Path P with one or more faults, `merge(T, P)` returns the single Path_Error that a reference function picks by the order of Req 2.15: `empty_path`, then `invalid_company_id` with the first rule of Req 1.12 broken, then `company_mismatch`, then the lowest-index step at fault and its lowest-numbered criterion. A Company_Id error has `stepIndex: null` and holds no part of either Company_Id, and two inputs with the same code and rule give deep-equal errors.

Generators: `brokenPathArb` with 1 to 3 faults at random indices, combined with a Company_Id that is equal to T's, a different valid id from `companyIdArb`, or one from `invalidCompanyIdArb`.

**Validates: Requirements 2.15, 1.12, 2.5, 2.6, 2.7, 2.8, 2.9, 2.10, 2.11, 2.12, 2.13**

### Property 47: Exactly one Current_Branch per group, chosen by the rule

*For any* Menu_Tree, every group of Edges with the same parent and Action key has exactly one Current_Branch, and it is the one a reference sort picks by rule 3 of the tie rules.

Generators: `supersededTreeArb`, `treeArb`, and hand-built groups with equal `lastConfirmed` values.

**Validates: Requirements 5.2, 5.3, 5.4, 8.2**

### Property 48: Map_View lists every Node and Edge once, parents first

*For any* Menu_Tree T, `buildMapView(T)` lists every Node of T once with each Node after its parent and with the right depth, and every Edge once in the order of its child Node, with `status` equal to `branchStatus` for that child.

Generators: `anyTreeArb`.

**Validates: Requirements 8.1, 8.2**

### Property 49: Lower-casing is context-free after the sigma step

*For any* texts a and b and any code point m, where joining does not pair a lone high surrogate with a lone low surrogate, `lowerFold(a + m + b) === lowerFold(a) + lowerFold(m) + lowerFold(b)`; and for any m of category P, `lowerFold(m) === m`. So deleting a mark before or after steps 2 and 3 gives the same string.

Generators: a and b from `casedTextArb` and `menuTextArb`; m from the code points of category P, from Σ, σ, ς and the case-ignorable characters of `casedTextArb`, and from any code point.

**Validates: Requirements 3.2, 3.14**

## Error Handling

Principles:
- No exported function throws for any argument of its declared type, and the Loader never throws for any string. Errors are values in `Result`.
- An error returns no tree and no reports (Req 2.14, 10.8).
- No error holds a Company_Id value, which could be a phone number typed by mistake (Req 1.12). Path_Errors hold a code and a step index only.
- The Merge checks a Call_Path's shape at runtime too, because the server passes values that came from its own state machine. Any value outside the declared types (a missing field, an unknown kind, text on a `queue` outcome) is `malformed_step` at that step.

| Function | Error | When |
|---|---|---|
| `emptyTree` | `invalid_company_id` with the first rule broken, (a) to (f) | Req 1.12 |
| `merge` | `empty_path` | no steps (checked first, Req 2.15) |
| | `invalid_company_id` with the first rule broken, `stepIndex: null` | the path's Company_Id breaks Req 1.12 (checked second) |
| | `company_mismatch`, `stepIndex: null` | valid but different Company_Id (checked third) |
| | `malformed_step`, `misplaced_connect`, `outcome_not_last`, `invalid_keys`, `empty_text`, `invalid_confidence`, `invalid_time`, `time_order` | Req 2.6 to 2.12, lowest step index first, then this order |
| `merge` (not an error) | Limit_Reports in `LIMIT_REPORT_ORDER` within a step; `collision` holding a Collision_Report | Req 11; a Node_Id collision (Req 4.6, 11.9) |
| `branchStatus` | `unknown_node`, `start_node` | Req 5.8 |
| `findRoute` | `invalid_goal_label`, then `invalid_time` | Req 6.9, 7.7 |
| `buildMapView` | any `merge` Path_Error; `not_in_tree` | Req 8.5, 8.6 |
| `loadTree` | `invalid_json` (offset), `missing_version`, `unsupported_version` (version found), `invalid_shape` (field path, reason; for a bad Company_Id the path `["companyId"]` and reason `invalid_company_id`, with no rule), `invalid_tree` (rule, Node_Id), `limit_exceeded` (Limit, value) | Req 10, in the order of 10.15; Req 1.12 |

What the server is expected to do with them belongs to the `call-engine` spec. The library only makes each case distinct.

Repository checks fail with a non-zero exit and a file and line for each problem: ESLint for lint rules, `tsc` for types, Vitest for tests, the phone check for numbers.

## Testing Strategy

The library is pure, so property tests carry most of the weight (`testing.md`). Unit tests cover fixed examples, error cases and the repository set-up. There is no I/O to replace, so nothing in the package is mocked.

### Property tests

- fast-check 4.11.0, one test per property above, in `packages/menu-map/test/*.property.test.ts`.
- 200 runs each, from the shared setting; no property sets its own (Req 13.11).
- Each test is titled `Feature: menu-map, Property <n>: <title>`, and calls a named predicate from `test/support/predicates.ts` so a regression test can call the same predicate (Req 16.3).
- A failure prints the title, seed, path and shrunk counterexample. Replay with `FC_SEED` and `FC_PATH` as described in Workspace set-up.

### Regression tests (Req 16)

- One file per shrunk counterexample: `test/regressions/property-<n>-seed-<seed>.test.ts`, titled `Property <n> (<title>) regression, seed <seed>`.
- The counterexample is a literal in the file. The test calls the property's predicate on it, with no generator and no randomness.
- Added in the same commit as the fix. Never skipped, weakened, deleted or edited afterwards.
- If the property itself seems wrong, the counterexample, property name and reason go to the User, and nothing changes until the User decides (Req 16.7).

### Example tests in `packages/menu-map/test/`

| File | Covers |
|---|---|
| `normal-form.test.ts` | every row of the examples table, the Greek rows included; each contraction; each number word and key name in mixed case; "someone", "one's", "were"; the cases of the exception in Req 3.2 ("one-two", "'one", "star-t"); exhaustive checks over every code point that steps 2, 3, 5 and 10 never add or remove `0`–`9`, that no digit composes with any combining mark, and that `toLowerCase` is idempotent; that only Σ, σ and ς lower-case to a string holding σ or ς; that every code point of category P lower-cases to itself; and a context check: for every code point c, `lowerFold` of `A c Σ`, `AΣ c`, `AΣ c A`, `c Σ`, `Σ c Σ` and `A c Σ c` equals `lowerFold` of each code point joined (6.7 million checks, 2.3 s measured on this machine). The context check finds 2,238,035 differences if step 3 is left out, so it catches this class of bug. |
| `company-id.test.ts` | each rule of Req 1.12 in order (a) to (f), with ids that break several rules reporting the first; two ids breaking the same first rule give deep-equal errors; the error never contains the input |
| `sha256.test.ts` | the NIST values above and the CAVP short and long message files |
| `node-id.test.ts` | the four ids of the worked example; the field encoding of lone surrogates |
| `merge.test.ts` | Req 2.4 to 2.13 one case each, equal times accepted; Req 4.2, 4.3, 4.5; tie rules 1, 2 and 5 in both merge orders; the worked example; Req 5.1, 5.9; Req 11.3, 11.4 (a step with a long prompt, a long label and a long phrase gets one `max_text_length` report), 11.5; Req 11.8 with `'1'.repeat(161)` built at test time, also with a 200-code-point prompt in the same step (still exactly one report); report order within a step per `LIMIT_REPORT_ORDER` (`max_text_length` before `max_labels`; `max_depth` with `max_nodes`, and `max_children` with `max_nodes`, on one stopping step); tie rule 2 with equal dates in both merge orders; a forced collision: the Merge's internal core takes the id function as a parameter, and this test passes one that returns the same id for two different Nodes |
| `branch-status.test.ts` | Req 5.2, 5.3 (all branches `cut_off`/`unknown`), 5.6, 5.8 |
| `route.test.ts` | the worked example's route and Trust_Score; Req 6.1, 6.4, 6.6 to 6.9; Req 7.6, 7.7 |
| `trust.test.ts` | the two worked examples (0.9487 and 0.1000, to 4 places) |
| `map-view.test.ts` | Req 8.1 fields per Node kind, 8.4, 8.5, 8.6 |
| `serialize.test.ts` | the version 1 JSON example field by field; no status, no time of saving (Req 5.5, 9.2) |
| `load.test.ts` | each Load_Error code and each `invalid_tree` rule and Limit once; the order of Req 10.15 with inputs that break two stages; `"1"` as a version; 100,000-level nesting; empty string; trailing text; `-0` loads as `0` |
| `samples.test.ts` | `samples/schema-v1.json` loads to `schema-v1.expected.ts` (Req 10.10) |
| `limits-size.test.ts` | `serialized tree at every Limit fits the item budget` and the exact 300,543-byte bound (Req 11.2) |
| `api.test.ts` | the exported names and types (Req 1.1, 2.1 to 2.3, 3.1, 5.6, 11.1, 10.13) |
| `generators.test.ts` | the generator self-test (Req 17.10, 17.11) |

### Repository tests in `scripts/test/` (the `repo` Vitest project)

| File | Covers |
|---|---|
| `phone-check.test.ts` | runs the scanner on temporary git repos with samples built at test time: `+` with 8 and 15 digits, with spaces, hyphens, dots and parentheses; 3-3-4 groups with each separator and with parentheses; Time_Values, dates, versions and hex that must pass; a file with a NUL byte skipped; masking keeps at most two digits; no skip comment works (Req 17.2 to 17.7, 17.9) |
| `eslint-rules.test.ts` | ESLint `RuleTester` for `on-hold/import-boundaries` (each import form; spikes from outside; spike to spike ignored; menu-map importing another `@on-hold/` package, a subpath, a relative path outside, a Node built-in with and without `node:`) and for the JSON rules; `ESLint#lintText` on files under `packages/menu-map/src` for every banned use in Req 12.3 and 12.4 (one error each) and clean code with `new Date(t)` (Req 12.6) |
| `workspace.test.ts` | `pnpm-workspace.yaml` lists only `apps/*` and `packages/*`; root `engines.node` and exact `packageManager`; the Vitest projects list excludes `spikes/`; every dependency version is exact; menu-map's name (Req 13.1, 13.2, 13.6, 13.9) |
| `ci-workflow.test.ts` | `ci.yml`: push on `'**'`, `ubuntu-24.04`, `timeout-minutes: 15`, the four check steps with `!cancelled()`, the test step through `run-offline.sh`, no `secrets.` anywhere (Req 14.1 to 14.7) |

These tests start child processes (`git`, the scanner) but open no network connection.

### Checks that need a real run

- **CI:** the first push shows the four steps, the printed versions, and the network self-check passing online and offline (Req 14.1, 14.2, 14.4). A push with a deliberately failing lint step on a branch shows the other checks still running (Req 14.6). These are recorded in the task report, not in `docs/runs.md`, which is for phone calls.
- **Wrong Node (Req 13.3):** run `pnpm install` once under a Node 22 binary and check it stops with the required version in the message.
- **Fresh clone (Req 13.4):** the CI install step on a clean runner with no `.env` covers it.

### Commands

- `pnpm test`: all tests once (Vitest `run` mode).
- `pnpm lint`, `pnpm typecheck`, `pnpm check:phones`.
- One property: `pnpm vitest run -t "Property 14"`.
