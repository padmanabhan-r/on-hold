# Implementation Plan: menu-map

## Overview

The plan has two required batches and an optional section for later.

Batch 1 sets up the repository (pnpm workspace, TypeScript, Vitest with fast-check, ESLint with the purity rules, the phone-number check and CI), then builds the text matching, SHA-256 and Node_Ids of `@on-hold/menu-map` with their first properties. Batch 2 builds the Merge, branch status, routes and trust, the Map_View, saving and loading, and the public API, in the order the modules depend on each other in design.md.

Tasks 1 to 12 are required. Tasks 13 to 20 hold every other part of the design as optional sub-tasks (`- [ ]*`), planned for later. Each property test comes straight after the code it tests. Each required top-level task leaves `pnpm lint`, `pnpm typecheck` and `pnpm test` passing (and `pnpm check:phones` from task 3 on), and ends with one commit pushed to `origin main`. Each batch ends with a checkpoint that stops for review.

Paths below are relative to the repository root unless they start with `src/` or `test/`, which are inside `packages/menu-map/`.

## Tasks

### Batch 1 (required): workspace, lint, phone check, CI, text matching and Node_Ids

- [x] 1. Set up the pnpm workspace, TypeScript, Vitest and the shared fast-check settings
  - _Requirements: 13.1, 13.2, 13.4, 13.5, 13.6, 13.7, 13.8, 13.9, 13.10, 13.11, 15.7_

  - [x] 1.1 Write the root `package.json` and `pnpm-workspace.yaml`
    - Root `package.json` as in design.md: `private`, `type: module`, `license: MIT`, `packageManager: "pnpm@10.33.2"`, `engines.node: ">=24.0.0 <25.0.0"`, scripts `lint`, `typecheck`, `test`. The `check:phones` script is added in task 3.
    - Exact dev dependency versions, no `^` or `~`: typescript 6.0.3, vitest 5.1.1, vite 8.3.8, eslint 10.15.0, typescript-eslint 8.73.0, @types/node 24.19.2.
    - `pnpm-workspace.yaml` lists only `apps/*` and `packages/*`, with `engineStrict: true`. Nothing under `spikes/` is listed.
    - _Requirements: 13.1, 13.2, 13.4, 13.7, 13.8_

  - [x] 1.2 Write `tsconfig.base.json` and the root `tsconfig.json`
    - Base options from design.md: `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `module`/`moduleResolution: nodenext`, `verbatimModuleSyntax`, `erasableSyntaxOnly`, `allowImportingTsExtensions`, `noEmit`.
    - The root `tsconfig.json` type-checks `scripts/` and the root config files, with `types: ["node"]`.
    - _Requirements: 13.5, 13.8_

  - [x] 1.3 Create the `packages/menu-map` package skeleton
    - `package.json`: name `@on-hold/menu-map`, `exports: "./src/index.ts"`, a `typecheck` script running `tsc -p tsconfig.json && tsc -p tsconfig.test.json`, fast-check 4.11.0 under `devDependencies` only.
    - `tsconfig.json` (src only, `lib: ["ES2024"]`, `types: []`) and `tsconfig.test.json` (src and test, `types: ["node"]`), both extending the base.
    - `src/index.ts` holding only `export {};` for now.
    - _Requirements: 13.5, 13.6_

  - [x] 1.4 Write `vitest.config.ts` and the shared fast-check settings
    - Build `projects` from the folders under `apps/` and `packages/` that hold a `package.json`, plus an inline `repo` project for `scripts/test/**/*.test.ts`. Each package project includes `test/**/*.test.ts`. Leave `passWithNoTests` at its default (false).
    - `test/support/fast-check-setup.ts`, registered as a `setupFiles` entry for menu-map, calls `fc.configureGlobal({ numRuns: NUM_RUNS })` with `NUM_RUNS = 200`.
    - `test/support/check.ts` exports `checkProperty(property)`, which calls `fc.assert(property, replay())`. `replay()` returns `{ seed, path }` only when both `FC_SEED` and `FC_PATH` are set.
    - _Requirements: 13.7, 13.9, 13.10, 13.11_

  - [x] 1.5 Write a first `eslint.config.js`
    - ESLint 10 flat config with `typescript-eslint` as the parser for `.ts` files.
    - `globalIgnores(['spikes/**', '**/node_modules/**'])`. `pnpm lint` runs `eslint . --max-warnings 0`.
    - _Requirements: 13.8, 15.7_

  - [x] 1.6 Write a short `scripts/test/workspace.test.ts`
    - `pnpm-workspace.yaml` lists only `apps/*` and `packages/*`; the Vitest projects list holds no folder under `spikes/`.
    - Root `engines.node` is exactly `>=24.0.0 <25.0.0`; `packageManager` is `pnpm@` with an exact major.minor.patch; every dependency version in every workspace `package.json` is exact.
    - The menu-map package is named `@on-hold/menu-map`.
    - _Requirements: 13.1, 13.2, 13.6, 13.9_

  - [x] 1.7 Write `test/fast-check-setup.test.ts` in menu-map
    - The global fast-check `numRuns` equals `NUM_RUNS` and is at least 100.
    - `replay()` returns `{ seed, path }` only when both `FC_SEED` and `FC_PATH` are set, and nothing when either is missing.
    - This also gives the menu-map project a test file, so `pnpm test` doesn't fail with "no test files" while `passWithNoTests` is false.
    - _Requirements: 13.10, 13.11_

  - [x] 1.8 Install and run the checks
    - Run `pnpm install` to create `pnpm-lock.yaml`, then `pnpm install --frozen-lockfile`, `pnpm lint`, `pnpm typecheck` and `pnpm test`. All exit 0.
    - _Requirements: 13.4, 13.7, 13.8_

  - [x] 1.9 Commit and push
    - Read the staged diff (`git diff --staged`), then commit "Set up pnpm workspace" and push to `origin main`.
    - _Requirements: 13.4, 13.7, 13.8_

- [x] 2. Add the core purity lint rules
  - _Requirements: 12.3, 12.4, 12.6, 13.8, 13.11_

  - [x] 2.1 Add the purity and property-test rules to `eslint.config.js`
    - For `packages/menu-map/src/**`: the `no-restricted-properties`, `no-restricted-syntax` and `no-restricted-globals` rules from design.md's purity table, including the `globalThis` forms.
    - For `packages/menu-map/test/**/*.property.test.ts`: `no-restricted-syntax` bans a `numRuns` key and calls to `fc.assert` and `fc.check`.
    - Built-in ESLint rules only. No custom plugin.
    - _Requirements: 12.3, 12.4, 12.6, 13.11_

  - [x] 2.2 Write `scripts/test/eslint-rules.test.ts` with `ESLint#lintText`
    - A file under `packages/menu-map/src` using `Date.now()`, `Math.random()`, `globalThis.fetch` and `process.env` gets an error from each of the three purity rules, each with its line.
    - Clean code that calls `new Date(t)` gets none.
    - A file under `packages/menu-map/test/` named `*.property.test.ts` with a `numRuns` key and a direct `fc.assert` call is reported.
    - _Requirements: 12.3, 12.4, 12.6, 13.11_

  - [x] 2.3 Commit and push
    - Run `pnpm lint`, `pnpm typecheck` and `pnpm test`, read the staged diff, commit "Add purity lint rules" and push to `origin main`.
    - _Requirements: 13.7, 13.8_

- [x] 3. Add the phone-number check
  - _Requirements: 17.2, 17.3, 17.4, 17.5, 17.6, 17.7, 17.8, 17.9_

  - [x] 3.1 Write `scripts/check-phone-numbers.ts`
    - List files with `git ls-files -z` through `execFileSync`; skip any file holding a NUL byte; scan the rest line by line as UTF-8.
    - Patterns A and B exactly as in design.md. On a match, print `path:line` and the match with every digit but the last two replaced by `X`, then exit 1.
    - No allow-list and no skip comment.
    - Add the `check:phones` script to the root `package.json`.
    - _Requirements: 17.2, 17.3, 17.4, 17.5, 17.6, 17.7_

  - [x] 3.2 Rewrite the example number in `.env.example`
    - Replace the example number in the comment with `+1XXXXXXXXXX`. Change nothing else, and don't open `.env`.
    - _Requirements: 17.8_

  - [x] 3.3 Write `scripts/test/phone-check.test.ts`
    - Run the scanner on temporary local git repos. Build every sample number at test time from pieces that match neither pattern as committed, for example `'+' + '9'.repeat(10)`.
    - Cases: `+` with 8 and 15 digits, with spaces, hyphens, dots and parentheses; 3-3-4 groups with each separator and with parentheses; Time_Values, dates, versions and hex that pass; a file with a NUL byte skipped; masking keeps at most two digits; no skip comment works.
    - _Requirements: 17.2, 17.3, 17.4, 17.5, 17.6, 17.7, 17.9_

  - [x] 3.4 Commit and push
    - Run `pnpm lint`, `pnpm typecheck`, `pnpm test` and `pnpm check:phones` on the whole repo, which must now pass. Read the staged diff, commit "Add phone number check" and push to `origin main`.
    - _Requirements: 17.2, 17.8_

- [x] 4. Add the CI workflow
  - _Requirements: 13.4, 14.1, 14.2, 14.3, 14.5, 14.6, 14.7, 16.4, 16.5_

  - [x] 4.1 Write `.github/workflows/ci.yml`
    - Look up the commit SHAs of `actions/checkout` v7.0.1, `pnpm/action-setup` v6.1.1 and `actions/setup-node` v7.1.0, and pin each with the version in a comment.
    - Push on `'**'`, `ubuntu-24.04`, `timeout-minutes: 15`, `permissions: contents: read`, `persist-credentials: false`. Node from `package.json`, pnpm from `packageManager`, and a `Versions` step that prints both.
    - `pnpm install --frozen-lockfile`, then Lint, Typecheck, Test (`pnpm test`, run directly) and the phone check as four steps, each with `if: ${{ !cancelled() }}` so the others run when one fails. No `secrets.` anywhere.
    - No network sandbox in this task (see task 14).
    - _Requirements: 13.4, 14.1, 14.2, 14.3, 14.5, 14.6, 14.7, 16.4, 16.5_

  - [x] 4.2 Commit and push
    - Run `pnpm lint`, `pnpm typecheck`, `pnpm test` and `pnpm check:phones`, read the staged diff, commit "Add CI workflow" and push to `origin main`. This push starts the first CI run.
    - _Requirements: 14.1_

- [x] 5. Add types, limits, the Company_Id check, the Normal_Form, SHA-256 and Node_Ids
  - _Requirements: 1.1, 1.12, 2.1, 2.2, 2.3, 3.1, 3.2, 3.5, 3.6, 3.9, 3.10, 3.11, 3.12, 3.14, 3.16, 3.17, 3.18, 3.19, 3.20, 3.21, 3.22, 4.6, 10.13, 11.1, 11.4, 11.9, 12.3_

  - [x] 5.1 Write `src/limits.ts`, `src/result.ts` and `src/types.ts`
    - Limits, `CURRENT_SCHEMA_VERSION = 1` and `TRUST_HALF_AGE_MS` as in design.md.
    - `Result`, the public types, the error and report types, and `LIMIT_REPORT_ORDER`.
    - Export them from `src/index.ts`.
    - _Requirements: 1.1, 2.1, 2.2, 2.3, 10.13, 11.1, 11.9_

  - [x] 5.2 Write `src/company-id.ts`
    - Check rules (a) to (f) of Req 1.12 in order and return `{ code: 'invalid_company_id', rule }` for the first rule broken, holding no part of the value.
    - _Requirements: 1.12_

  - [x] 5.3 Write `src/text/word-lists.ts` and `src/text/code-points.ts`
    - Number words, key names, the full contraction list and the filler words from design.md.
    - Code-point length and cut to n code points, never splitting a surrogate pair.
    - _Requirements: 3.16, 3.17, 3.18, 3.20, 11.4_

  - [x] 5.4 Write `src/text/normal-form.ts`
    - `lowerFold` (steps 2 and 3, the sigma step included), `normalForm` (steps 1 to 10 in design.md's order) and `sameText`. No setting, state or locale is read.
    - Export `normalForm` and `sameText` from `src/index.ts`.
    - _Requirements: 3.1, 3.2, 3.5, 3.11, 3.14, 3.16, 3.17, 3.18, 3.19, 3.21, 3.22_

  - [x] 5.5 Write `test/normal-form.test.ts` on the examples table
    - Every row of design.md's examples table, the Greek rows included.
    - _Requirements: 3.1, 3.2, 3.11, 3.14, 3.16, 3.17, 3.18, 3.19_

  - [x] 5.6 Write `src/hash/sha256.ts`
    - SHA-256 over a `Uint8Array` per FIPS 180-4, in plain TypeScript, unsigned with `>>> 0`. No `crypto`, no Node built-in.
    - _Requirements: 4.6, 12.3_

  - [x] 5.7 Write `test/sha256.test.ts`
    - The four NIST values in design.md: empty, `abc`, the 448-bit message, and one million `a`.
    - _Requirements: 4.6_

  - [x] 5.8 Write `src/node-id.ts`
    - `startNodeId(companyId)` and `childNodeId(parent, action, heard)` from the length-prefixed UTF-16 record in design.md, first 16 bytes of SHA-256 as 32 lowercase hex characters.
    - _Requirements: 3.6, 3.9, 3.10, 3.12, 4.6_

  - [x] 5.9 Write `test/node-id.test.ts`
    - The four Node_Ids of design.md's worked example.
    - _Requirements: 4.6_

  - [x] 5.10 Commit and push
    - Run `pnpm lint`, `pnpm typecheck`, `pnpm test` and `pnpm check:phones`, read the staged diff, commit "Add Normal_Form and Node_Ids" and push to `origin main`.
    - _Requirements: 13.7, 13.8, 14.1_

- [x] 6. Add the text generators and the first Text_Matcher properties
  - _Requirements: 3.2, 3.3, 3.11, 3.15, 3.16, 3.17, 3.18, 16.1, 17.1_

  - [x] 6.1 Write the text generators in `test/support/arbitraries.ts`
    - `menuTextArb`, `anyTextArb`, `maxTextArb`, `longTextArb` and `textArb` as in design.md's generator table. No generated text holds more than 6 ASCII digits.
    - A separate reference `digitSequence(text)` in `test/support/` for Property 8.
    - _Requirements: 3.11, 17.1_

  - [x] 6.2 Write `variantArb` and `test/support/predicates.ts`
    - `variantArb(text)` with the transforms in design.md's order, and punctuation placed by the before/after/split exclusion rule.
    - Create `test/support/predicates.ts`; each property below adds its named predicate there.
    - _Requirements: 3.2, 3.16, 3.17, 3.18_

  - [x] 6.3 Write property test: Property 4, The Text_Matcher is symmetric
    - **Property 4: The Text_Matcher is symmetric**
    - **Validates: Requirements 3.3**
    - In `test/normal-form.property.test.ts`, through `checkProperty` and a named predicate. If it fails, follow "Failing properties" in the Notes.
    - _Requirements: 3.3_

  - [x] 6.4 Write property test: Property 8, Different digit sequences never match
    - **Property 8: Different digit sequences never match**
    - **Validates: Requirements 3.11**
    - In `test/normal-form.property.test.ts`, using the reference `digitSequence`. If it fails, follow "Failing properties" in the Notes.
    - _Requirements: 3.11_

  - [x] 6.5 Write property test: Property 10, The Text_Matcher is transitive
    - **Property 10: The Text_Matcher is transitive**
    - **Validates: Requirements 3.15**
    - In `test/normal-form.property.test.ts`. If it fails, follow "Failing properties" in the Notes.
    - _Requirements: 3.15_

  - [x] 6.6 Write property test: Property 40, Allowed differences are judged the same
    - **Property 40: Allowed differences are judged the same**
    - **Validates: Requirements 3.2, 3.16, 3.17, 3.18**
    - In `test/normal-form.property.test.ts`. If it fails, follow "Failing properties" in the Notes.
    - _Requirements: 3.2, 3.16, 3.17, 3.18_

  - [x] 6.7 Commit and push
    - Run `pnpm lint`, `pnpm typecheck`, `pnpm test` and `pnpm check:phones`, read the staged diff, commit "Add Text_Matcher properties" and push to `origin main`.
    - _Requirements: 13.7, 13.8, 14.1, 16.1_

- [x] 7. Checkpoint: batch 1
  - Ensure all tests pass, ask the user if questions arise.
  - Locally: `pnpm lint`, `pnpm typecheck`, `pnpm test` and `pnpm check:phones` pass.
  - With `gh run list` and `gh run view`, check that the CI run for the last push passed, that each of the four check steps shows its own result, and that the `Versions` step printed Node 24 and pnpm 10.33.2.
  - Stop for review.
  - _Requirements: 13.7, 13.8, 14.1, 14.2, 14.5_

### Batch 2 (required): Merge, branch status, routes, Map_View, saving and loading

- [x] 8. Add tree helpers, path validation and the Merge
  - _Requirements: 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8, 1.9, 1.12, 2.4, 2.5, 2.6, 2.7, 2.8, 2.9, 2.10, 2.11, 2.12, 2.13, 2.14, 2.15, 3.6, 3.8, 3.10, 3.12, 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 5.1, 5.9, 9.4, 11.3, 11.4, 11.5, 11.8, 11.9_

  - [x] 8.1 Write `src/tree/index.ts`, `src/tree/canonical.ts` and `src/tree/equal.ts`
    - `TreeIndex` maps; canonical order (pre-order, children by ascending Node_Id, labels in code-unit order) and deep freeze; `treesEqual` as a deep comparison. Export `treesEqual`.
    - _Requirements: 1.3, 9.4_

  - [x] 8.2 Write `emptyTree` in `src/merge.ts`
    - Return a frozen tree with only the Start_Node, or the Company_Id error. Export it.
    - _Requirements: 1.2, 1.12_

  - [x] 8.3 Write `src/path/validate.ts`
    - Checks in the order of Req 2.15: `empty_path`, `invalid_company_id`, `company_mismatch`, then each step from index 0 with `malformed_step` first and then Req 2.6 to 2.12.
    - _Requirements: 2.5, 2.6, 2.7, 2.8, 2.9, 2.10, 2.11, 2.12, 2.13, 2.15_

  - [x] 8.4 Write `src/path/prepare.ts`
    - Keys checked and left unchanged; over 160 keys flagged so the Merge stops with one `max_text_length` report and prepares no texts.
    - Texts and phrases trimmed, then cut to 160 code points. Labels trimmed, lower-cased, cut, trimmed again, de-duplicated.
    - At most one `max_text_length` report per step. `-0` Confidence and time become `0`.
    - _Requirements: 4.5, 11.4, 11.8_

  - [x] 8.5 Write `merge` in `src/merge.ts`
    - Validate, build the index, walk the steps as in design.md: long keys stop first, prepare, compute the child id, reuse with the phrase, time, hearing and label rules, or add a new Node after the depth, children and node checks.
    - On a collision, stop and fill `collision`. Return the canonical, frozen tree with `limitReports` in rising step index and `LIMIT_REPORT_ORDER`.
    - The internal core takes the id function as a parameter; `merge` passes `childNodeId`. Export `merge`.
    - _Requirements: 1.3, 1.4, 1.5, 1.6, 1.7, 1.8, 1.9, 2.4, 2.14, 3.6, 3.8, 3.10, 3.12, 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 5.1, 5.9, 11.3, 11.4, 11.5, 11.8, 11.9_

  - [x] 8.6 Write the worked-example test in `test/merge.test.ts`
    - Design.md's worked example: calls A, B and C in every order give the stated ids, text, Confidence, labels, times and the `max_labels` report.
    - _Requirements: 3.8, 4.2, 4.3, 4.4, 4.5, 11.5_

  - [x] 8.7 Write the limit and collision tests in `test/merge.test.ts`
    - Req 11.3; Req 11.4 with a long prompt, label and phrase in one step giving one `max_text_length` report; Req 11.5.
    - Req 11.8 with `'1'.repeat(161)` built at test time, and again with a 200-code-point prompt in the same step: exactly one report, nothing of that step merged.
    - Report order within a step: `max_text_length` before `max_labels`; `max_depth` with `max_nodes`; `max_children` with `max_nodes`.
    - A forced collision through the core with an id function that returns one id for two different Nodes: earlier steps kept, `collision` filled, no Limit_Report for that step.
    - _Requirements: 4.6, 11.3, 11.4, 11.5, 11.8, 11.9_

  - [x] 8.8 Commit and push
    - Run `pnpm lint`, `pnpm typecheck`, `pnpm test` and `pnpm check:phones`, read the staged diff, commit "Add menu tree merge" and push to `origin main`.
    - _Requirements: 13.7, 13.8, 14.1_

- [x] 9. Add the tree generators and the core merge properties
  - _Requirements: 4.7, 4.8, 4.10, 4.11, 11.3, 11.5, 16.1, 17.1, 17.10, 17.11_

  - [x] 9.1 Write the value generators in `test/support/arbitraries.ts`
    - `companyIdArb`, `maxCompanyIdArb`, `timeArb`, `timelineArb`, `confidenceArb`, `labelArb`, `keyActionArb` (1 to 6 keys), `phraseArb`, `actionArb` and `heardArb`, as in design.md's generator table.
    - Company_Ids are kebab-case and start with a letter. No text or id holds more than 6 ASCII digits.
    - _Requirements: 17.1, 17.10, 17.11_

  - [x] 9.2 Write the path generators in `test/support/arbitraries.ts`
    - `validPathArb`, `brokenPathArb` (used by Property 36 in task 11) and `prefixArb(path)`.
    - _Requirements: 4.11, 17.11_

  - [x] 9.3 Write the menu and tree builders in `test/support/builders.ts`
    - `menuModelArb`, `callsOnMenuArb` (with the "changed menu" variant), `treeArb` and `supersededTreeArb`. Every tree is built with `emptyTree` and `merge`.
    - _Requirements: 4.8, 17.1_

  - [x] 9.4 Write the limit builders and the remaining tree helpers in `test/support/builders.ts`
    - `atMaxDepthArb`, `atMaxChildrenArb`, `atMaxLabelsArb`, `atMaxNodesArb` and `atAllLimitsArb`, each with its "over" path; `anyTreeArb`; `divergingPathsArb(tree)`.
    - _Requirements: 4.10, 11.3, 11.5, 17.11_

  - [x] 9.5 Write property test: Property 11, Merging the same path twice changes nothing
    - **Property 11: Merging the same path twice changes nothing**
    - **Validates: Requirements 4.7**
    - In `test/merge.property.test.ts`. If it fails, follow "Failing properties" in the Notes.
    - _Requirements: 4.7_

  - [x] 9.6 Write property test: Property 12, No known branch is lost
    - **Property 12: No known branch is lost**
    - **Validates: Requirements 4.8**
    - In `test/merge.property.test.ts`. If it fails, follow "Failing properties" in the Notes.
    - _Requirements: 4.8_

  - [x] 9.7 Write property test: Property 15, A prefix first, then the whole path, ends where the whole path ends
    - **Property 15: A prefix first, then the whole path, ends where the whole path ends**
    - **Validates: Requirements 4.11**
    - In `test/merge.property.test.ts`. If it fails, follow "Failing properties" in the Notes.
    - _Requirements: 4.11_

  - [x] 9.8 Write property test: Property 14, Diverging paths merge in either order
    - **Property 14: Diverging paths merge in either order**
    - **Validates: Requirements 4.10**
    - In `test/merge.property.test.ts`; cases with a Limit_Report are discarded with `fc.pre`. If it fails, follow "Failing properties" in the Notes.
    - _Requirements: 4.10_

  - [x] 9.9 Commit and push
    - Run `pnpm lint`, `pnpm typecheck`, `pnpm test` and `pnpm check:phones`, read the staged diff, commit "Add core merge properties" and push to `origin main`.
    - _Requirements: 13.7, 13.8, 14.1, 16.1_

- [x] 10. Add branch status, the Route_Finder and the Trust_Score
  - _Requirements: 5.2, 5.3, 5.4, 5.5, 5.6, 5.7, 5.8, 5.10, 6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 6.7, 6.8, 6.9, 6.10, 7.1, 7.3, 7.6, 7.7, 16.1_

  - [x] 10.1 Write `src/branch-status.ts`
    - `currentBranches(index)` groups Edges by parent and action key and picks one per group by tie rule 3. `branchStatus(tree, childId)` returns status and times, `unknown_node` or `start_node`. Nothing is stored. Export `branchStatus`.
    - _Requirements: 5.2, 5.3, 5.4, 5.5, 5.6, 5.8_

  - [x] 10.2 Write `test/branch-status.test.ts`
    - Req 5.2 (a `cut_off` with a later time doesn't replace a prompt), 5.3 (all branches `cut_off` or `unknown`), 5.6, and 5.8 for an unknown id and the Start_Node.
    - _Requirements: 5.2, 5.3, 5.6, 5.8_

  - [x] 10.3 Write property test: Property 18, A newer call's branches become current
    - **Property 18: A newer call's branches become current**
    - **Validates: Requirements 5.7**
    - In `test/branch-status.property.test.ts`. If it fails, follow "Failing properties" in the Notes.
    - _Requirements: 5.7_

  - [x] 10.4 Write property test: Property 19, An older call never changes the current branch
    - **Property 19: An older call never changes the current branch**
    - **Validates: Requirements 5.10**
    - In `test/branch-status.property.test.ts`. If it fails, follow "Failing properties" in the Notes.
    - _Requirements: 5.10_

  - [x] 10.5 Write `src/trust.ts`
    - `trustScore(lastConfirmed, lowestConfidence, now)` = `c × H / (H + max(0, now − lastConfirmed))` with `H = TRUST_HALF_AGE_MS`.
    - _Requirements: 7.1, 7.6_

  - [x] 10.6 Write `test/trust.test.ts`
    - The two worked examples: 0.9487 and 0.1000, to 4 places.
    - _Requirements: 7.1_

  - [x] 10.7 Write `src/route.ts`
    - Goal_Label check, then `now` check; walk Current_Branches only from the Start_Node; choose by tie rule 4; return a Saved_Route with `trustScore` and `keysAndWaitsOnly`, or `only_superseded` / `no_matching_goal`. Export `findRoute`.
    - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 6.7, 6.8, 6.9, 7.1, 7.7_

  - [x] 10.8 Write `test/route.test.ts`
    - Design.md's worked example: route `[key "1"]` to `queue`, Last_Confirmed 1000, Trust_Score about 0.7989.
    - Req 6.1, 6.4, 6.6, 6.7, 6.8, 6.9, 7.6 and 7.7, one case each.
    - _Requirements: 6.1, 6.3, 6.4, 6.5, 6.6, 6.7, 6.8, 6.9, 7.6, 7.7_

  - [x] 10.9 Write property test: Property 20, A saved route exists in the tree
    - **Property 20: A saved route exists in the tree**
    - **Validates: Requirements 6.10**
    - In `test/route.property.test.ts`. If it fails, follow "Failing properties" in the Notes.
    - _Requirements: 6.10_

  - [x] 10.10 Write property test: Property 25, Trust never rises as time passes
    - **Property 25: Trust never rises as time passes**
    - **Validates: Requirements 7.3**
    - In `test/trust.property.test.ts`, with ordered pairs from `timeArb` on both sides of the route's Last_Confirmed. If it fails, follow "Failing properties" in the Notes.
    - _Requirements: 7.3_

  - [x] 10.11 Commit and push
    - Run `pnpm lint`, `pnpm typecheck`, `pnpm test` and `pnpm check:phones`, read the staged diff, commit "Add branch status and saved routes" and push to `origin main`.
    - _Requirements: 13.7, 13.8, 14.1, 16.1_

- [x] 11. Add the Map_View, the Serializer, the Loader and the public API
  - _Requirements: 1.1, 1.12, 2.1, 2.2, 2.3, 3.1, 5.5, 5.6, 8.1, 8.2, 8.3, 8.4, 8.5, 8.6, 8.7, 8.8, 9.1, 9.2, 9.3, 9.5, 10.1, 10.2, 10.3, 10.4, 10.5, 10.6, 10.7, 10.8, 10.9, 10.10, 10.11, 10.13, 10.15, 11.1, 11.2, 11.6, 12.1, 16.1_

  - [x] 11.1 Write `src/map-view.ts`
    - Validate an Active_Path as the Merge does; walk it with `childNodeId` and return `not_in_tree` for the first step with no matching Branch; list Nodes in canonical order with `depth`, `active` and `here`, and Edges in child order with `status` from `currentBranches`. No `undefined` and no optional fields. Export `buildMapView`.
    - _Requirements: 8.1, 8.2, 8.3, 8.4, 8.5, 8.6, 8.7, 8.8_

  - [x] 11.2 Write `src/schema/serialize.ts`
    - Write `schemaVersion` and the tree's fields in design.md's fixed order, with `JSON.stringify` on each string and number and no white space. Export `serializeTree`.
    - _Requirements: 5.5, 9.1, 9.2, 9.3_

  - [x] 11.3 Write `src/schema/v1.ts` over the value `JSON.parse` returns
    - Read fields with `Object.keys` and `Object.hasOwn`, in the order `JSON.parse` gives them; report the first bad field as a path with its `ShapeReason`; a bad Company_Id as `["companyId"]` with `invalid_company_id` and no rule; `-0` loaded as `0`.
    - Check only the known fields to the schema's depth of 4 and never walk deeper, so deeply nested input is reported as a wrong type, not walked by recursion.
    - _Requirements: 1.12, 10.5, 10.9_

  - [x] 11.4 Write `src/schema/structure.ts`
    - The twelve `invalid_tree` checks in design.md's order, each naming the rule and the smallest Node_Id involved, then the `limit_exceeded` checks in order.
    - _Requirements: 10.6, 10.7_

  - [x] 11.5 Write `src/schema/load.ts`
    - `JSON.parse` inside `try`/`catch`; anything it throws becomes `invalid_json`, with `offset` taken from the position in the error message when there is one and `0` otherwise. The empty string, trailing text and a leading BOM all fail `JSON.parse`.
    - Then the stages of Req 10.15, the version table `{ 1: readV1 }`, canonical order and deep freeze at the end. Never throws. Export `loadTree`.
    - _Requirements: 10.1, 10.2, 10.3, 10.4, 10.8, 10.9, 10.11, 10.13, 10.15_

  - [x] 11.6 Add the schema version 1 sample
    - `test/samples/schema-v1.json` (every Node kind, Outcome_Kind and Action kind, a Superseded_Branch, labels, non-English text) and `test/samples/schema-v1.expected.ts`.
    - `test/samples.test.ts`: the sample loads with no Load_Error into a tree equal to the expected one.
    - _Requirements: 10.10, 10.11_

  - [x] 11.7 Write property test: Property 32, Save then load gives the same tree
    - **Property 32: Save then load gives the same tree**
    - **Validates: Requirements 9.5**
    - In `test/schema.property.test.ts`. If it fails, follow "Failing properties" in the Notes.
    - _Requirements: 9.5_

  - [x] 11.8 Write `checkTreeLimits` and property test: Property 36, Limits hold after any run of merges
    - Add `checkTreeLimits(tree)` to `test/support/invariants.ts`: every Limit checked on the tree, independently of the Merge's code.
    - **Property 36: Limits hold after any run of merges**
    - **Validates: Requirements 11.6**
    - In `test/schema.property.test.ts`, with `brokenPathArb`, the "over" paths and `longTextArb` texts. It needs `serializeTree` and `loadTree`, so it sits here rather than in task 9. If it fails, follow "Failing properties" in the Notes.
    - _Requirements: 11.6_

  - [x] 11.9 Write `test/limits-size.test.ts`
    - `serialized tree at every Limit fits the item budget`: build through `merge` the largest trees the Limits allow, with U+0001, lone surrogates and 4-byte characters; each saves to at most 300,543 UTF-8 bytes and at most 360,000, and loads back.
    - A second test: the hand-built upper-bound document measures exactly 300,543 bytes.
    - _Requirements: 11.2_

  - [x] 11.10 Finish `src/index.ts`
    - Export only the public names in design.md's function and type lists, and check every exported value is frozen.
    - _Requirements: 1.1, 3.1, 5.6, 11.1, 12.1_

  - [x] 11.11 Write `test/api.test.ts`
    - The exported names and types, the Limits as whole numbers of at least 1, and `CURRENT_SCHEMA_VERSION === 1`.
    - _Requirements: 1.1, 2.1, 2.2, 2.3, 3.1, 5.6, 10.13, 11.1_

  - [x] 11.12 Commit and push
    - Run `pnpm lint`, `pnpm typecheck`, `pnpm test` and `pnpm check:phones`, read the staged diff, commit "Add map view, saving and loading" and push to `origin main`.
    - _Requirements: 13.7, 13.8, 14.1, 16.1_

- [ ] 12. Checkpoint: batch 2
  - Ensure all tests pass, ask the user if questions arise.
  - Locally: `pnpm lint`, `pnpm typecheck`, `pnpm test` and `pnpm check:phones` pass.
  - With `gh run list` and `gh run view`, check that the CI run for the last push passed, that each of the four check steps shows its own result, and that the `Versions` step printed Node 24 and pnpm 10.33.2.
  - Check that each of Properties 4, 8, 10, 11, 12, 14, 15, 18, 19, 20, 25, 32, 36 and 40 has exactly one test, titled `Feature: menu-map, Property <n>: <title>`.
  - Stop for review.
  - _Requirements: 13.7, 13.8, 14.1, 14.5, 16.4, 16.5_

### Optional, for later

Every sub-task below is optional (`- [ ]*`). The groups run after task 12, in any order the User chooses, and each ends with its own commit.

- [ ] 13. Later: lint plugin and JSON rules
  - _Requirements: 12.3, 13.5, 13.8, 15.1, 15.2, 15.3, 15.4, 15.5, 15.6, 15.7_

  - [ ]* 13.1 Write the `on-hold/import-boundaries` rule in `scripts/eslint/plugin.js`
    - Read specifiers from `import` (including `import type`), `export … from`, `import()` with a string or plain template literal, `require()` with a string literal, and `import x = require(…)`.
    - Report `no-spikes-import`, `menu-map-workspace-import`, `menu-map-outside-import` and `menu-map-node-builtin` (using `isBuiltin`) as design.md describes, checking paths as strings. Turn the rule on in `eslint.config.js`.
    - _Requirements: 12.3, 15.1, 15.2, 15.3, 15.4, 15.6_

  - [ ]* 13.2 Write the JSON rules in `scripts/eslint/plugin.js`
    - Add @eslint/json 2.1.1 (exact) to the root dev dependencies.
    - `on-hold/no-runtime-deps` on `packages/menu-map/package.json` (`json/json`): one report per entry under `dependencies`, `peerDependencies` or `optionalDependencies`, with its line.
    - `on-hold/package-scripts`: every `apps/*/package.json` and `packages/*/package.json` has a `typecheck` script.
    - `on-hold/strict-tsconfig` (`json/jsonc`): fails any tsconfig that sets `strict` or an option `strict` enables to `false`.
    - _Requirements: 13.5, 13.8, 15.5, 15.6_

  - [ ]* 13.3 Write the import-boundary tests in `scripts/test/eslint-rules.test.ts`
    - `RuleTester` cases for each import form; a spike import from outside `spikes/`; menu-map importing another `@on-hold/` package, a subpath, a relative path outside the package, and a Node built-in with and without `node:`.
    - Each failing case checks the rule name and line. A spike-to-spike import is not reported, because `spikes/**` is ignored.
    - _Requirements: 12.3, 15.1, 15.2, 15.3, 15.4, 15.6, 15.7_

  - [ ]* 13.4 Write the JSON-rule tests and the full purity tests in `scripts/test/eslint-rules.test.ts`
    - JSON rules: a `dependencies` entry is reported with its line, a `devDependencies` entry is not; a missing `typecheck` script; `strict: false` and `strictNullChecks: false`.
    - `ESLint#lintText`: every banned use in Req 12.3 and 12.4 gives exactly one error with its line.
    - _Requirements: 12.3, 12.4, 13.5, 13.8, 15.5, 15.6_

  - [ ]* 13.5 Commit and push
    - Run all checks, read the staged diff, commit "Add import boundary and JSON lint rules" and push to `origin main`.
    - _Requirements: 13.7, 13.8_

- [ ] 14. Later: Node version check, CI network sandbox and CI checks
  - _Requirements: 13.3, 14.1, 14.4, 14.5, 14.6, 14.7_

  - [ ]* 14.1 Check the Node version guard
    - Run `pnpm install` once under a Node 22 binary and check it stops with an error naming the required Node version. If no Node 22 binary is on the machine, say so in the task report instead.
    - _Requirements: 13.3_

  - [ ]* 14.2 Write `scripts/ci/assert-network.ts`
    - `online`: connect to `github.com:443`, print the address reached, exit 0; exit non-zero if it fails.
    - `offline <address>`: try the name and the address, each with a 5-second limit; exit 0 only if both fail.
    - This script is not a test and is never run by `pnpm test`.
    - _Requirements: 14.4_

  - [ ]* 14.3 Write `scripts/ci/run-offline.sh`
    - As sketched in design.md: the `online` control, then `sudo unshare --net`, `ip link set lo up`, `setpriv` back to the runner user, the `offline` check, then the command. Mark it executable.
    - _Requirements: 14.4_

  - [ ]* 14.4 Run the CI test step through `run-offline.sh`
    - Change the Test step in `.github/workflows/ci.yml` to `scripts/ci/run-offline.sh pnpm test`, keeping its `!cancelled()` condition.
    - _Requirements: 14.4_

  - [ ]* 14.5 Write `scripts/test/ci-workflow.test.ts`
    - Read `ci.yml` and check: push on `'**'`, `ubuntu-24.04`, `timeout-minutes: 15`, the four check steps with `!cancelled()`, the test step run through `scripts/ci/run-offline.sh`, Node from `package.json` and pnpm from `packageManager`, and no `secrets.`.
    - _Requirements: 14.1, 14.4, 14.5, 14.6, 14.7_

  - [ ]* 14.6 Commit, push and check the sandbox
    - Run all checks, read the staged diff, commit "Block network in CI test step" and push to `origin main`.
    - In the test step's log, check that the `online` control passed outside the namespace and the `offline` check passed inside it, before any test ran. If the namespace approach fails on the runner, stop and tell the user; don't switch to another method without the user's decision.
    - _Requirements: 14.1, 14.4_

  - [ ]* 14.7 Check that one failing step doesn't stop the others
    - Ask the user whether to push a throwaway branch with a deliberate lint failure to see the other three checks still run. Do it only with a yes, and delete that branch afterwards only with a yes.
    - _Requirements: 14.6_

- [ ] 15. Later: deeper text-matching tests
  - _Requirements: 1.12, 2.13, 3.2, 3.4, 3.5, 3.11, 3.14, 3.16, 3.17, 3.18, 3.19, 3.20, 3.21, 3.22, 16.1, 17.10, 17.11_

  - [ ]* 15.1 Write `test/company-id.test.ts`
    - Each rule in order; ids that break several rules report the first (`-abc`, `a--`, `A-1`); two ids breaking the same first rule give deep-equal errors; the error never contains the input.
    - _Requirements: 1.12, 2.13_

  - [ ]* 15.2 Add the remaining examples to `test/normal-form.test.ts`
    - Each contraction; each number word and key name in mixed case; "someone", "one's", "were"; the exception cases "one-two", "'one", "star-t".
    - _Requirements: 3.2, 3.11, 3.16, 3.17, 3.18, 3.20_

  - [ ]* 15.3 Write the code-point checks in `test/normal-form.test.ts`
    - Over every code point: steps 2, 3, 5 and 10 never add or remove `0`–`9`; NFC changes no `0`–`9`; no digit composes with any combining mark; `toLowerCase` is idempotent; only Σ, σ and ς lower-case to a string holding σ or ς; every code point of category P lower-cases to itself.
    - _Requirements: 3.2, 3.11, 3.22_

  - [ ]* 15.4 Write the sigma context check in `test/normal-form.test.ts`
    - For every code point c, `lowerFold` of `A c Σ`, `AΣ c`, `AΣ c A`, `c Σ`, `Σ c Σ` and `A c Σ c` equals `lowerFold` of each code point joined.
    - Also run the same check on plain `toLowerCase` and assert it finds at least one difference.
    - _Requirements: 3.2, 3.14_

  - [ ]* 15.5 Write `casedTextArb` and the generator self-test
    - `casedTextArb` in `test/support/arbitraries.ts` as in design.md's generator table.
    - `test/generators.test.ts`: 1,000 samples each show kebab-case Company_Ids starting with a letter, Key_Actions of 1 to 6 keys, and no text or id with more than 6 ASCII digits; for 1,000 `variantArb` results with an inserted mark, each mark obeys the exclusion rule, and more than 20% of marks sit inside a word.
    - _Requirements: 3.2, 3.16, 3.17, 3.18, 17.10, 17.11_

  - [ ]* 15.6 Write property test: Property 49, Lower-casing is context-free after the sigma step
    - **Property 49: Lower-casing is context-free after the sigma step**
    - **Validates: Requirements 3.2, 3.14**
    - In `test/normal-form.property.test.ts`. If it fails, follow "Failing properties" in the Notes.
    - _Requirements: 3.2, 3.14_

  - [ ]* 15.7 Write property test: Property 5, The Text_Matcher is reflexive
    - **Property 5: The Text_Matcher is reflexive**
    - **Validates: Requirements 3.4**
    - In `test/normal-form.property.test.ts`. If it fails, follow "Failing properties" in the Notes.
    - _Requirements: 3.4_

  - [ ]* 15.8 Write property test: Property 6, The Text_Matcher is total and stable
    - **Property 6: The Text_Matcher is total and stable**
    - **Validates: Requirements 3.5**
    - In `test/normal-form.property.test.ts`. If it fails, follow "Failing properties" in the Notes.
    - _Requirements: 3.5_

  - [ ]* 15.9 Write property test: Property 41, The Text_Matcher is equality of Normal_Forms
    - **Property 41: The Text_Matcher is equality of Normal_Forms**
    - **Validates: Requirements 3.14, 3.19, 3.21**
    - In `test/normal-form.property.test.ts`. If it fails, follow "Failing properties" in the Notes.
    - _Requirements: 3.14, 3.19, 3.21_

  - [ ]* 15.10 Commit and push
    - Run all checks, read the staged diff, commit "Add deeper text matching tests" and push to `origin main`.
    - _Requirements: 13.7, 13.8, 14.1, 16.1_

- [ ] 16. Later: deeper SHA-256 and Node_Id tests
  - _Requirements: 3.6, 3.9, 3.10, 3.12, 4.6, 16.1_

  - [ ]* 16.1 Add the NIST CAVP files to `test/sha256.test.ts`
    - The CAVP byte-oriented short and long message files, copied into `test/samples/`. Check that `pnpm check:phones` passes on them before committing.
    - _Requirements: 4.6_

  - [ ]* 16.2 Write property test: Property 44, SHA-256 matches a reference
    - **Property 44: SHA-256 matches a reference**
    - **Validates: Requirements 4.6**
    - In `test/sha256.property.test.ts`, comparing with `node:crypto`. If it fails, follow "Failing properties" in the Notes.
    - _Requirements: 4.6_

  - [ ]* 16.3 Add the lone-surrogate case to `test/node-id.test.ts`
    - Lone surrogates encode as distinct code units.
    - _Requirements: 4.6_

  - [ ]* 16.4 Write property test: Property 42, Same Node_Id exactly when the Merge would match
    - **Property 42: Same Node_Id exactly when the Merge would match**
    - **Validates: Requirements 4.6, 3.6, 3.9, 3.10, 3.12**
    - In `test/node-id.property.test.ts`, against a separate reference match function. If it fails, follow "Failing properties" in the Notes.
    - _Requirements: 4.6, 3.6, 3.9, 3.10, 3.12_

  - [ ]* 16.5 Commit and push
    - Run all checks, read the staged diff, commit "Add deeper SHA-256 and Node_Id tests" and push to `origin main`.
    - _Requirements: 13.7, 13.8, 14.1, 16.1_

- [ ] 17. Later: deeper merge tests and properties
  - _Requirements: 1.2, 1.3, 1.4, 1.5, 1.9, 1.10, 1.11, 1.12, 2.4, 2.5, 2.6, 2.7, 2.8, 2.9, 2.10, 2.11, 2.12, 2.13, 2.14, 2.15, 3.7, 3.8, 4.2, 4.3, 4.4, 4.5, 4.9, 4.12, 4.13, 5.1, 5.9, 9.4, 11.7, 16.1_

  - [ ]* 17.1 Write `invalidCompanyIdArb` and the reference oracle
    - `invalidCompanyIdArb` in `test/support/arbitraries.ts`, and `referenceBreaks(path)` in `test/support/`, a plain separate implementation of Req 2.5 to 2.12.
    - _Requirements: 1.12, 2.5, 2.6, 2.7, 2.8, 2.9, 2.10, 2.11, 2.12_

  - [ ]* 17.2 Write `test/tree.test.ts`
    - `emptyTree` with a valid id gives one Start_Node and no Edges, and two calls give equal trees; an invalid id gives the error.
    - `treesEqual` on equal and unequal trees; canonical order on a hand-built tree.
    - _Requirements: 1.2, 1.3, 1.12, 9.4_

  - [ ]* 17.3 Write the validation tests in `test/merge.test.ts`
    - Req 2.4 to 2.13, one case each, including a one-step path and equal Time_Values accepted.
    - After a Path_Error, the given tree and path are unchanged and no tree or report is returned.
    - _Requirements: 2.4, 2.5, 2.6, 2.7, 2.8, 2.9, 2.10, 2.11, 2.12, 2.13, 2.14_

  - [ ]* 17.4 Write the growth and tie-rule tests in `test/merge.test.ts`
    - Req 4.2, 4.3, 4.5, 5.1 and 5.9.
    - Tie rules 1, 2 (also with equal dates) and 5, each in both merge orders.
    - _Requirements: 3.8, 4.2, 4.3, 4.4, 4.5, 5.1, 5.9_

  - [ ]* 17.5 Write `checkTreeInvariants(tree)` in `test/support/invariants.ts`
    - Every invariant listed in design.md's Data Models, checked independently of the Merge's own code paths, reusing `checkTreeLimits`.
    - _Requirements: 1.3, 1.4, 1.5, 1.9, 1.10, 1.11, 3.7_

  - [ ]* 17.6 Write property test: Property 1, First_Heard never after Last_Confirmed
    - **Property 1: First_Heard never after Last_Confirmed**
    - **Validates: Requirements 1.10**
    - In `test/merge.property.test.ts`. If it fails, follow "Failing properties" in the Notes.
    - _Requirements: 1.10_

  - [ ]* 17.7 Write property test: Property 2, Produced trees respect every Limit
    - **Property 2: Produced trees respect every Limit**
    - **Validates: Requirements 1.11**
    - In `test/merge.property.test.ts`. If it fails, follow "Failing properties" in the Notes.
    - _Requirements: 1.11_

  - [ ]* 17.8 Write property test: Property 7, No two matching siblings
    - **Property 7: No two matching siblings**
    - **Validates: Requirements 3.7**
    - In `test/merge.property.test.ts`. If it fails, follow "Failing properties" in the Notes.
    - _Requirements: 3.7_

  - [ ]* 17.9 Write property test: Property 46, The Path_Error chosen follows the fixed order
    - **Property 46: The Path_Error chosen follows the fixed order**
    - **Validates: Requirements 2.15, 1.12, 2.5, 2.6, 2.7, 2.8, 2.9, 2.10, 2.11, 2.12, 2.13**
    - In `test/merge.property.test.ts`. If it fails, follow "Failing properties" in the Notes.
    - _Requirements: 2.15, 1.12, 2.5, 2.6, 2.7, 2.8, 2.9, 2.10, 2.11, 2.12, 2.13_

  - [ ]* 17.10 Write property test: Property 16, The Merge is deterministic
    - **Property 16: The Merge is deterministic**
    - **Validates: Requirements 4.12**
    - In `test/merge.property.test.ts`. If it fails, follow "Failing properties" in the Notes.
    - _Requirements: 4.12_

  - [ ]* 17.11 Write property test: Property 13, Branch times only move outward
    - **Property 13: Branch times only move outward**
    - **Validates: Requirements 4.9**
    - In `test/merge.property.test.ts`. If it fails, follow "Failing properties" in the Notes.
    - _Requirements: 4.9_

  - [ ]* 17.12 Write property test: Property 17, A merge changes only what the call passed through
    - **Property 17: A merge changes only what the call passed through**
    - **Validates: Requirements 4.13**
    - In `test/merge.property.test.ts`. If it fails, follow "Failing properties" in the Notes.
    - _Requirements: 4.13_

  - [ ]* 17.13 Write property test: Property 37, A merge that hit a Limit repeats exactly
    - **Property 37: A merge that hit a Limit repeats exactly**
    - **Validates: Requirements 11.7**
    - In `test/merge.property.test.ts`. If it fails, follow "Failing properties" in the Notes.
    - _Requirements: 11.7_

  - [ ]* 17.14 Commit and push
    - Run all checks, read the staged diff, commit "Add deeper merge tests" and push to `origin main`.
    - _Requirements: 13.7, 13.8, 14.1, 16.1_

- [ ] 18. Later: hand-written JSON reader and deeper loader tests
  - _Requirements: 1.12, 2.16, 3.13, 5.5, 9.1, 9.2, 9.3, 9.4, 9.6, 10.1, 10.2, 10.3, 10.4, 10.5, 10.6, 10.7, 10.8, 10.9, 10.12, 10.14, 10.15, 16.1_

  - [ ]* 18.1 Write `src/schema/json-reader.ts`
    - Iterative RFC 8259 reader with an explicit stack; members kept in text order with duplicates; values deeper than 64 levels become `too_deep`; `{ offset }` on any syntax error, the empty string or trailing text.
    - _Requirements: 10.4, 10.9_

  - [ ]* 18.2 Write property test: Property 45, The JSON reader agrees with JSON.parse
    - **Property 45: The JSON reader agrees with JSON.parse**
    - **Validates: Requirements 10.4, 10.9**
    - In `test/json-reader.property.test.ts`. If it fails, follow "Failing properties" in the Notes.
    - _Requirements: 10.4, 10.9_

  - [ ]* 18.3 Move the Loader onto `readJson`
    - `load.ts` calls `readJson` instead of `JSON.parse`, so `invalid_json` carries the exact offset.
    - `v1.ts` reads `JsonValue` members in text order, so a field that appears twice is reported, and the first bad field follows the text even for integer-like keys.
    - _Requirements: 10.4, 10.5, 10.9, 10.15_

  - [ ]* 18.4 Write `test/serialize.test.ts`
    - The version 1 JSON shape field by field; no branch status and no time of saving in the text; the tree is unchanged after the call.
    - _Requirements: 5.5, 9.1, 9.2, 9.3_

  - [ ]* 18.5 Write `test/load.test.ts`
    - Each Load_Error code, each `invalid_tree` rule and each Limit once; inputs that break two stages get the earlier code; `"1"` as a version; 100,000-level nesting; the empty string; trailing text; `-0` loads as `0`.
    - _Requirements: 1.12, 10.1, 10.2, 10.3, 10.4, 10.5, 10.6, 10.7, 10.8, 10.9, 10.15_

  - [ ]* 18.6 Write the loader generators
    - In `test/support/arbitraries.ts`: `shuffledJsonArb(tree)` and `loaderInputArb` as in design.md.
    - _Requirements: 9.4, 10.12, 10.14_

  - [ ]* 18.7 Write property test: Property 33, Save, load, save gives identical text
    - **Property 33: Save, load, save gives identical text**
    - **Validates: Requirements 9.6**
    - In `test/schema.property.test.ts`. If it fails, follow "Failing properties" in the Notes.
    - _Requirements: 9.6_

  - [ ]* 18.8 Write property test: Property 31, Equal trees save to identical text
    - **Property 31: Equal trees save to identical text**
    - **Validates: Requirements 9.4**
    - In `test/schema.property.test.ts`. If it fails, follow "Failing properties" in the Notes.
    - _Requirements: 9.4_

  - [ ]* 18.9 Write property test: Property 34, The Loader is total and stable
    - **Property 34: The Loader is total and stable**
    - **Validates: Requirements 10.12**
    - In `test/schema.property.test.ts`. If it fails, follow "Failing properties" in the Notes.
    - _Requirements: 10.12_

  - [ ]* 18.10 Write property test: Property 35, A loaded tree is never half-valid
    - **Property 35: A loaded tree is never half-valid**
    - **Validates: Requirements 10.14**
    - In `test/schema.property.test.ts`, with `checkTreeInvariants` from task 17.5. If it fails, follow "Failing properties" in the Notes.
    - _Requirements: 10.14_

  - [ ]* 18.11 Write property test: Property 3, A Path_Error exactly when the path breaks a rule
    - **Property 3: A Path_Error exactly when the path breaks a rule**
    - **Validates: Requirements 2.16**
    - In `test/merge.property.test.ts`, with trees from `emptyTree`, `merge` and `loadTree`, and `referenceBreaks` from task 17.1. If it fails, follow "Failing properties" in the Notes.
    - _Requirements: 2.16_

  - [ ]* 18.12 Write property test: Property 9, Equal trees merge equally
    - **Property 9: Equal trees merge equally**
    - **Validates: Requirements 3.13**
    - In `test/merge.property.test.ts`, with T2 from `loadTree(shuffledJsonArb(T1))`. If it fails, follow "Failing properties" in the Notes.
    - _Requirements: 3.13_

  - [ ]* 18.13 Commit and push
    - Run all checks, read the staged diff, commit "Add JSON reader and deeper loader tests" and push to `origin main`.
    - _Requirements: 13.7, 13.8, 14.1, 16.1_

- [ ] 19. Later: deeper branch status, route and trust properties
  - _Requirements: 5.2, 5.3, 5.4, 6.11, 6.12, 6.13, 7.2, 7.4, 7.5, 7.6, 8.2, 16.1_

  - [ ]* 19.1 Write property test: Property 47, Exactly one Current_Branch per group, chosen by the rule
    - **Property 47: Exactly one Current_Branch per group, chosen by the rule**
    - **Validates: Requirements 5.2, 5.3, 5.4, 8.2**
    - In `test/branch-status.property.test.ts`, against a reference sort. If it fails, follow "Failing properties" in the Notes.
    - _Requirements: 5.2, 5.3, 5.4, 8.2_

  - [ ]* 19.2 Write `nowArb(route)` in `test/support/arbitraries.ts`
    - `timeArb` plus values before the route's Last_Confirmed.
    - _Requirements: 7.6_

  - [ ]* 19.3 Write property test: Property 21, No_Route reasons are exact
    - **Property 21: No_Route reasons are exact**
    - **Validates: Requirements 6.11**
    - In `test/route.property.test.ts`, against a separate reference walk. If it fails, follow "Failing properties" in the Notes.
    - _Requirements: 6.11_

  - [ ]* 19.4 Write property test: Property 22, The route a newer call took is the one found
    - **Property 22: The route a newer call took is the one found**
    - **Validates: Requirements 6.12**
    - In `test/route.property.test.ts`. If it fails, follow "Failing properties" in the Notes.
    - _Requirements: 6.12_

  - [ ]* 19.5 Write property test: Property 23, Route finding is deterministic and "now" changes only trust
    - **Property 23: Route finding is deterministic and "now" changes only trust**
    - **Validates: Requirements 6.13**
    - In `test/route.property.test.ts`. If it fails, follow "Failing properties" in the Notes.
    - _Requirements: 6.13_

  - [ ]* 19.6 Write property test: Property 24, Trust_Score stays in [0, 1]
    - **Property 24: Trust_Score stays in [0, 1]**
    - **Validates: Requirements 7.2**
    - In `test/trust.property.test.ts`. If it fails, follow "Failing properties" in the Notes.
    - _Requirements: 7.2_

  - [ ]* 19.7 Write property test: Property 26, Older or less sure routes never score higher
    - **Property 26: Older or less sure routes never score higher**
    - **Validates: Requirements 7.4**
    - In `test/trust.property.test.ts`. If it fails, follow "Failing properties" in the Notes.
    - _Requirements: 7.4_

  - [ ]* 19.8 Write property test: Property 27, Trust_Score is deterministic
    - **Property 27: Trust_Score is deterministic**
    - **Validates: Requirements 7.5**
    - In `test/trust.property.test.ts`. If it fails, follow "Failing properties" in the Notes.
    - _Requirements: 7.5_

  - [ ]* 19.9 Commit and push
    - Run all checks, read the staged diff, commit "Add route and trust properties" and push to `origin main`.
    - _Requirements: 13.7, 13.8, 14.1, 16.1_

- [ ] 20. Later: Map_View tests and purity properties
  - _Requirements: 4.1, 8.1, 8.2, 8.3, 8.4, 8.5, 8.6, 8.8, 8.9, 8.10, 12.2, 12.5, 16.1_

  - [ ]* 20.1 Write `test/map-view.test.ts`
    - Req 8.1 fields for each Node kind; 8.4 nothing active with no Active_Path; 8.5 a mismatched Company_Id and a rejected path; 8.6 a step not in the tree.
    - _Requirements: 8.1, 8.4, 8.5, 8.6_

  - [ ]* 20.2 Write property test: Property 48, Map_View lists every Node and Edge once, parents first
    - **Property 48: Map_View lists every Node and Edge once, parents first**
    - **Validates: Requirements 8.1, 8.2**
    - In `test/map-view.property.test.ts`. If it fails, follow "Failing properties" in the Notes.
    - _Requirements: 8.1, 8.2_

  - [ ]* 20.3 Write property test: Property 43, A merged path can be walked in the result
    - **Property 43: A merged path can be walked in the result**
    - **Validates: Requirements 4.1, 8.3**
    - In `test/map-view.property.test.ts`. If it fails, follow "Failing properties" in the Notes.
    - _Requirements: 4.1, 8.3_

  - [ ]* 20.4 Write property test: Property 28, The Map_View is plain JSON
    - **Property 28: The Map_View is plain JSON**
    - **Validates: Requirements 8.8**
    - In `test/map-view.property.test.ts`. If it fails, follow "Failing properties" in the Notes.
    - _Requirements: 8.8_

  - [ ]* 20.5 Write property test: Property 29, Drawn Nodes keep their place as the tree grows
    - **Property 29: Drawn Nodes keep their place as the tree grows**
    - **Validates: Requirements 8.9**
    - In `test/map-view.property.test.ts`. If it fails, follow "Failing properties" in the Notes.
    - _Requirements: 8.9_

  - [ ]* 20.6 Write property test: Property 30, Equal trees give equal Map_Views
    - **Property 30: Equal trees give equal Map_Views**
    - **Validates: Requirements 8.10**
    - In `test/map-view.property.test.ts`. If it fails, follow "Failing properties" in the Notes.
    - _Requirements: 8.10_

  - [ ]* 20.7 Write property test: Property 38, Arguments are never changed
    - **Property 38: Arguments are never changed**
    - **Validates: Requirements 12.2**
    - In `test/purity.property.test.ts`, over every exported function. If it fails, follow "Failing properties" in the Notes.
    - _Requirements: 12.2_

  - [ ]* 20.8 Write property test: Property 39, Deep-equal inputs give equal results
    - **Property 39: Deep-equal inputs give equal results**
    - **Validates: Requirements 12.5**
    - In `test/purity.property.test.ts`, with a random list of other calls run in between. If it fails, follow "Failing properties" in the Notes.
    - _Requirements: 12.5_

  - [ ]* 20.9 Commit and push
    - Run all checks, read the staged diff, commit "Add map view tests and purity properties" and push to `origin main`.
    - _Requirements: 13.7, 13.8, 14.1, 16.1_

## Notes

- **Required and optional.** Tasks 1 to 12 are required. Every sub-task marked `- [ ]*` (tasks 13 to 20) is optional and planned for later. Each of Properties 1 to 49 has exactly one task: 4, 8, 10, 11, 12, 14, 15, 18, 19, 20, 25, 32, 36 and 40 in the required tasks, the other 35 in tasks 15 to 20.
- **Where the required set falls short of design.md until the optional tasks are done.**
  - The Loader uses `JSON.parse` (task 11.5). Its `invalid_json` offset is only as exact as the engine's error message. A field that appears twice is not reported, because `JSON.parse` keeps the last one, and integer-like keys come first in `JSON.parse` order, so the first bad field can differ from text order (Req 10.5). Task 18.3 removes both gaps.
  - CI runs `pnpm test` with the network open (Req 14.4); task 14 adds the sandbox.
  - No import-boundary rule (Req 15.1 to 15.6), no runtime-dependency rule, and no `strict-tsconfig` rule (Req 13.5 relies on the base tsconfig until task 13).
- **Running tasks.** Run one required batch at a time, in order, and stop at its checkpoint for review. Optional groups run only when the User asks.
- **Green at every commit.** Each top-level task ends with `pnpm lint`, `pnpm typecheck` and `pnpm test` passing, and `pnpm check:phones` from task 3 on, then one commit and a push to `origin main`. Read the staged diff before committing. Messages are short and imperative, with no co-author or tool trailers. Checkpoint tasks change no files and make no commit. If a checkpoint finds a failure, fix it in a new small commit, push, and check again.
- **Failing properties (Requirement 16).** If a property fails:
  - fix the Menu_Map code, and add a Regression_Test in `packages/menu-map/test/regressions/property-<n>-seed-<seed>.test.ts`, titled `Property <n> (<title>) regression, seed <seed>`, in the same commit as the fix;
  - the Regression_Test holds the shrunk counterexample as a literal and calls the property's named predicate from `test/support/predicates.ts`, with no generator and no randomness;
  - never skip, weaken or delete a property or a Regression_Test, and never change a counterexample;
  - if the property, a generator rule or a requirement looks wrong, stop and show the User the shrunk counterexample, the property's name and the reason. Change nothing until the User decides.
- **Property tests.** Each is one fast-check test titled `Feature: menu-map, Property <n>: <title>`, run through `checkProperty` with the shared `NUM_RUNS`, never with its own `numRuns`. Each calls a named predicate added to `test/support/predicates.ts`. To replay a failure: `FC_SEED=<seed> FC_PATH=<path> pnpm vitest run -t "Property <n>"`.
- **Exports.** Each module task adds its public names to `src/index.ts`; task 11.10 checks the final list.
- **Schema changes.** Changing the saved shape, a Normal_Form step or the Node_Id record is a schema change (Req 10.11) and needs the User's go-ahead first. Moving the Loader from `JSON.parse` to `readJson` (task 18.3) changes no saved shape.
- **Limits on the work.** No task touches `spikes/`, `.env`, Twilio or any phone number. No test opens a network connection. `assert-network.ts` (task 14.2) is a CI script, not a test. The phone-check tests build sample numbers at test time (Req 17.9). Generated Company_Ids are made up and kebab-case.
- **Versions.** Use the exact versions pinned in design.md: TypeScript 6.0.3, Vitest 5.1.1, Vite 8.3.8, fast-check 4.11.0, ESLint 10.15.0, typescript-eslint 8.73.0, @types/node 24.19.2, pnpm 10.33.2 through `packageManager`, and @eslint/json 2.1.1 when task 13 adds it. Look up the CI action SHAs at task time.
- **Steering.** `structure.md` already lists `scripts/` and `.github/`. Any other steering change needs the User's request.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2", "1.3", "1.5"] },
    { "id": 2, "tasks": ["1.4"] },
    { "id": 3, "tasks": ["1.6", "1.7"] },
    { "id": 4, "tasks": ["1.8"] },
    { "id": 5, "tasks": ["1.9"] },
    { "id": 6, "tasks": ["2.1"] },
    { "id": 7, "tasks": ["2.2"] },
    { "id": 8, "tasks": ["2.3"] },
    { "id": 9, "tasks": ["3.1", "3.2"] },
    { "id": 10, "tasks": ["3.3"] },
    { "id": 11, "tasks": ["3.4"] },
    { "id": 12, "tasks": ["4.1"] },
    { "id": 13, "tasks": ["4.2"] },
    { "id": 14, "tasks": ["5.1"] },
    { "id": 15, "tasks": ["5.3", "5.6"] },
    { "id": 16, "tasks": ["5.2", "5.4", "5.7"] },
    { "id": 17, "tasks": ["5.5", "5.8"] },
    { "id": 18, "tasks": ["5.9"] },
    { "id": 19, "tasks": ["5.10"] },
    { "id": 20, "tasks": ["6.1"] },
    { "id": 21, "tasks": ["6.2"] },
    { "id": 22, "tasks": ["6.3"] },
    { "id": 23, "tasks": ["6.4"] },
    { "id": 24, "tasks": ["6.5"] },
    { "id": 25, "tasks": ["6.6"] },
    { "id": 26, "tasks": ["6.7"] },
    { "id": 27, "tasks": ["8.1", "8.3", "8.4"] },
    { "id": 28, "tasks": ["8.2"] },
    { "id": 29, "tasks": ["8.5"] },
    { "id": 30, "tasks": ["8.6"] },
    { "id": 31, "tasks": ["8.7"] },
    { "id": 32, "tasks": ["8.8"] },
    { "id": 33, "tasks": ["9.1"] },
    { "id": 34, "tasks": ["9.2"] },
    { "id": 35, "tasks": ["9.3"] },
    { "id": 36, "tasks": ["9.4"] },
    { "id": 37, "tasks": ["9.5"] },
    { "id": 38, "tasks": ["9.6"] },
    { "id": 39, "tasks": ["9.7"] },
    { "id": 40, "tasks": ["9.8"] },
    { "id": 41, "tasks": ["9.9"] },
    { "id": 42, "tasks": ["10.1", "10.5"] },
    { "id": 43, "tasks": ["10.2", "10.6", "10.7"] },
    { "id": 44, "tasks": ["10.3", "10.8"] },
    { "id": 45, "tasks": ["10.4"] },
    { "id": 46, "tasks": ["10.9"] },
    { "id": 47, "tasks": ["10.10"] },
    { "id": 48, "tasks": ["10.11"] },
    { "id": 49, "tasks": ["11.1", "11.3", "11.4"] },
    { "id": 50, "tasks": ["11.2"] },
    { "id": 51, "tasks": ["11.5"] },
    { "id": 52, "tasks": ["11.6"] },
    { "id": 53, "tasks": ["11.7"] },
    { "id": 54, "tasks": ["11.8"] },
    { "id": 55, "tasks": ["11.9"] },
    { "id": 56, "tasks": ["11.10"] },
    { "id": 57, "tasks": ["11.11"] },
    { "id": 58, "tasks": ["11.12"] },
    { "id": 59, "tasks": ["13.1"] },
    { "id": 60, "tasks": ["13.2"] },
    { "id": 61, "tasks": ["13.3"] },
    { "id": 62, "tasks": ["13.4"] },
    { "id": 63, "tasks": ["13.5"] },
    { "id": 64, "tasks": ["14.1", "14.2", "14.3"] },
    { "id": 65, "tasks": ["14.4"] },
    { "id": 66, "tasks": ["14.5"] },
    { "id": 67, "tasks": ["14.6"] },
    { "id": 68, "tasks": ["14.7"] },
    { "id": 69, "tasks": ["15.1", "15.2"] },
    { "id": 70, "tasks": ["15.3"] },
    { "id": 71, "tasks": ["15.4"] },
    { "id": 72, "tasks": ["15.5"] },
    { "id": 73, "tasks": ["15.6"] },
    { "id": 74, "tasks": ["15.7"] },
    { "id": 75, "tasks": ["15.8"] },
    { "id": 76, "tasks": ["15.9"] },
    { "id": 77, "tasks": ["15.10"] },
    { "id": 78, "tasks": ["16.1", "16.3"] },
    { "id": 79, "tasks": ["16.2"] },
    { "id": 80, "tasks": ["16.4"] },
    { "id": 81, "tasks": ["16.5"] },
    { "id": 82, "tasks": ["17.1", "17.2", "17.5"] },
    { "id": 83, "tasks": ["17.3"] },
    { "id": 84, "tasks": ["17.4"] },
    { "id": 85, "tasks": ["17.6"] },
    { "id": 86, "tasks": ["17.7"] },
    { "id": 87, "tasks": ["17.8"] },
    { "id": 88, "tasks": ["17.9"] },
    { "id": 89, "tasks": ["17.10"] },
    { "id": 90, "tasks": ["17.11"] },
    { "id": 91, "tasks": ["17.12"] },
    { "id": 92, "tasks": ["17.13"] },
    { "id": 93, "tasks": ["17.14"] },
    { "id": 94, "tasks": ["18.1", "18.4", "18.6"] },
    { "id": 95, "tasks": ["18.2", "18.3"] },
    { "id": 96, "tasks": ["18.5"] },
    { "id": 97, "tasks": ["18.7"] },
    { "id": 98, "tasks": ["18.8"] },
    { "id": 99, "tasks": ["18.9"] },
    { "id": 100, "tasks": ["18.10"] },
    { "id": 101, "tasks": ["18.11"] },
    { "id": 102, "tasks": ["18.12"] },
    { "id": 103, "tasks": ["18.13"] },
    { "id": 104, "tasks": ["19.1", "19.2"] },
    { "id": 105, "tasks": ["19.3"] },
    { "id": 106, "tasks": ["19.4"] },
    { "id": 107, "tasks": ["19.5"] },
    { "id": 108, "tasks": ["19.6"] },
    { "id": 109, "tasks": ["19.7"] },
    { "id": 110, "tasks": ["19.8"] },
    { "id": 111, "tasks": ["19.9"] },
    { "id": 112, "tasks": ["20.1"] },
    { "id": 113, "tasks": ["20.2"] },
    { "id": 114, "tasks": ["20.3"] },
    { "id": 115, "tasks": ["20.4"] },
    { "id": 116, "tasks": ["20.5"] },
    { "id": 117, "tasks": ["20.6"] },
    { "id": 118, "tasks": ["20.7"] },
    { "id": 119, "tasks": ["20.8"] },
    { "id": 120, "tasks": ["20.9"] }
  ]
}
```
