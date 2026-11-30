# Implementation Plan: pwa

## Overview

The plan has nine tasks in two batches, all required. Batch 1 (tasks 1 to 5) builds `@on-hold/protocol` with the first recorded demo call, the `apps/web` scaffold, the replay source and call-state reducer, and the three screens, then stops at a checkpoint on a real phone. Batch 2 (tasks 6 to 9) adds the return call that follows the saved route, runs the Impeccable critique, audit and polish with the finish review, and stops for review.

Each task other than the checkpoints leaves `pnpm lint`, `pnpm typecheck`, `pnpm test` and `pnpm check:phones` passing, and ends with one commit pushed to `origin main`. The bullets under each task come from design.md and add no work beyond the task's own text.

## Tasks

### Batch 1: protocol, web scaffold, replay and screens

- [x] 1. `packages/protocol`: the event types and the recorded demo call, with a test that replaying it through `menu-map` gives a valid map. (Also: invent the fictional company's name and its spooky phone menu here; the demo helpline built later uses the same name and menu.)
  - Package `@on-hold/protocol` with `src/index.ts`, `events.ts`, `parse.ts`, `start.ts`, `recording.ts` (Recording, `DEMO_JOIN_WINDOW_SECONDS = 30`), `call-path.ts` (`toCallPath`), `recordings/demo-company.ts` and `recordings/first-call.ts`. Its only runtime dependency is `@on-hold/menu-map`.
  - The Demo_Company's Company_Id is `demo-helpline`. "Mournful Manor Utilities" is only a proposal: confirm it or pick another name that belongs to no real company or brand, and write the spooky menu with it.
  - The First_Recording follows design.md's plan: two menus, keys `2` then `1`, hold, `person_detected` about 50 s, the honesty notice line, then the joined and missed endings. No audio and no phone number.
  - Example tests in `packages/protocol/test/`: `parse.test.ts` (each event type and each error reason), `call-path.test.ts` (`toCallPath` cases), `recordings.test.ts` (JSON round trip and parse of every event, no number-like field, the `package.json` dependencies, the shape, offsets, notice and endings, and both endings merged into `emptyTree('demo-helpline')` with no Limit_Report and a null collision).
  - Read the staged diff, commit "Add call protocol and first demo recording" and push to `origin main`.
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 3.1, 3.2, 3.3, 3.4, 3.5, 3.6_

- [x] 2. `apps/web`: Vite, React and TypeScript, the manifest and service worker, routes for the three screens, and the web build, lint, typecheck and tests in the root scripts and in CI.
  - `@on-hold/web` with the versions in design.md's table, `index.html`, `vite.config.ts` (`server.allowedHosts` and `preview.allowedHosts` set to `['.trycloudflare.com']`, never `true`), `vite/precache-plugin.ts`, `src/main.tsx`, `App.tsx` and `router.ts` (`/`, `/call`, `/saved`, `/saved/<companyId>`).
  - `public/manifest.webmanifest` ("On Hold", `start_url: '/'`, `standalone`, `#1c1e21`, 192 and 512 px PNG icons), `public/icons/README.md` with the icons' provenance, `public/sw.js` (install, activate, fetch, `notificationclick`), and `src/pwa/register.ts`, which registers only in a secure context.
  - Root wiring: a `typecheck` script and a `build` script, the `apps/web` Vitest project (`test/**/*.test.{ts,tsx}`, jsdom, `test/support/setup.ts` with the React Flow shims), `**/*.tsx` in `eslint.config.js`, the two packages in `scripts/test/workspace.test.ts`, a phone-check case for a file under each package, and a "Build web" step in `.github/workflows/ci.yml` after Install.
  - README: the two-terminal dev server and `cloudflared` quick tunnel commands, with the warning that anyone with the URL can load the dev server.
  - Example tests: the manifest fields, and `sw-harness.ts` running `sw.js` in `node:vm` to check install, the offline fallback, and the `notificationclick` focus and open paths.
  - Read the staged diff, commit "Add web app scaffold" and push to `origin main`.
  - _Requirements: 10.1, 10.2, 10.3, 10.4, 10.5, 10.6, 10.7, 10.8_

- [x] 3. The replay source and the call-state reducer (events to screen state), with example tests.
  - `src/calls/event-source.ts` (the `EventSource` interface), `replay-source.ts` (`ReplaySource` with an injected clock and timers, the joined and missed endings, `end()`), and `call-state.ts` (`reduceCall`, `formatDuration`, the seconds left to join).
  - The reducer merges `toCallPath(events)` into the tree loaded at call start and builds the Map_View; on a Path_Error it sets `mapError` and keeps the last tree and view.
  - Example tests under Vitest fake timers: delivery order and the 100 ms bound, both endings, `end()`, the notice before either ending, the status table, hold time with the 59:59 and 1:00:00 edges, the countdown never below 0, repeated `seq` ignored, the map error path, and transcript lines dropped after the user joins.
  - Read the staged diff, commit "Add replay source and call state" and push to `origin main`.
  - _Requirements: 2.1, 2.3, 2.4, 2.7, 2.8, 4.1, 4.6, 5.1, 5.3, 5.5, 6.1, 6.3_

- [x] 4. The three screens built with Impeccable in the chosen direction: Start, Live call, Saved menus and past calls. (Impeccable steps are required: `/impeccable shape` was done for the app as one product; build with the skill in The Table Buzzer direction per apps/web/.impeccable/surfaces/src.md, reading its craft-floor before UI edits.)
  - Run `.kiro/skills/impeccable/scripts/impeccable context` once, and read `.kiro/skills/impeccable/reference/craft-floor.md` before any UI edit. Tokens in `src/styles/tokens.css` take their values from `src.md` without copying its text.
  - `CallProvider.tsx` (reducer, 1 s tick, save on end, notification on `person_answered`, `join()` at most once), `map/grid-layout.ts` and `map/to-flow.ts`, `store/local-store.ts` and `store/past-calls.ts`, `pwa/notify.ts`, the components listed in design.md (`LiveMap`, `MenuNodeView`, `KeyEdge`, `PagerRing`, `MapList`, `StatusPanel`, `HoldTimer`, `TranscriptLine`, `JoinPanel`, `EndCall`, `NotifyControl`, `Banner`), and the routes `StartScreen`, `LiveCallScreen` and `SavedScreen`.
  - Example tests with `FakeEventSource` and the same screen test against `ReplaySource`: layout and flow ids and unchanged cells, the Start rules, the Live call in each status, End call confirm and cancel, the live regions, reduced motion, keyboard use, notification permission only on tap, storage with a fake `Storage` (replace, cap at 50, corrupt entries, write failure, forget), and the Saved screen.
  - Read the staged diff, commit "Add start, live call and saved screens" and push to `origin main`.
  - _Requirements: 2.2, 2.5, 2.6, 3.7, 4.2, 4.3, 4.4, 4.5, 4.7, 5.2, 5.4, 5.6, 5.7, 6.2, 6.4, 6.5, 6.6, 6.7, 6.8, 7.1, 7.2, 7.3, 7.4, 7.5, 7.6, 8.1, 8.2, 8.3, 8.4, 8.5, 8.6, 8.7, 8.12, 9.2, 9.3, 9.4, 9.5, 9.6, 9.7_

- [x] 5. Checkpoint. Start the dev server and a `cloudflared` quick tunnel, give the user the HTTPS link to open on their phone, check the map draws itself at 390 px wide, take a screenshot at that width and one at laptop width, and stop.
  - Ensure all tests pass, ask the user if questions arise.
  - Use the README's commands: `pnpm --filter @on-hold/web dev --port 5173 --strictPort`, then `cloudflared tunnel --url http://localhost:5173`.
  - Save the screenshots in `apps/web/.impeccable/review/`, which git ignores, and show them to the user.
  - Write the result in `docs/runs.md`, commit "Record phone check of the web app" and push to `origin main`.
  - Stop for review.
  - _Requirements: 4.2, 9.6, 9.7, 10.7_

### Batch 2: return call, critique, audit, polish

- [x] 6. A second recorded call to the same company that follows the saved route (`findRoute`) and skips the menu, so "Call again" shows the payoff.
  - **Replaced, not built here:** the call-engine spec's saved route took this task's place. Its task 10 puts the app on the live WebSocket with "Call again" dialling the saved route by `SendDigits`, so no second recording was made.
  - `packages/protocol/src/recordings/return-call.ts`: the same prompts and keys pressed straight away, a shorter hold, `person_detected` at least 20 s sooner, both endings and the notice line.
  - `apps/web/src/calls/plan-call.ts`: Call again runs `findRoute` on the loaded tree with the Past_Call's Goal_Label and the browser clock, calls `useReturnRoute(true)` only for a keys-and-waits Saved_Route, and otherwise plays the First_Recording. The Live call screen shows "Following the saved route" with Last_Confirmed as a date.
  - Example tests: the Return_Recording parses, is at least 20 s sooner, and merged after the First_Recording adds no Node; Call again picks each Recording in the cases of Req 8.9 and 8.10.
  - Read the staged diff, commit "Add return call on the saved route" and push to `origin main`.
  - _Requirements: 1.6, 3.3, 3.5, 3.6, 8.8, 8.9, 8.10, 8.11_

- [x] 7. `/impeccable critique` and `/impeccable audit` at phone and laptop widths, then fix what they find.
  - Done in the lab-at-night redesign: critique (two isolated assessments) and audit at 390 × 844 and 1280 × 800, fixed in "Fix critique and audit findings".
  - Run both at 390 × 844 and at 1280 px, then fix the findings. Read `craft-floor.md` before the fixes.
  - Keep every existing test passing; a fix that changes behaviour updates its test without weakening it.
  - Read the staged diff, commit "Fix critique and audit findings" and push to `origin main`.
  - _Requirements: 9.1, 9.2, 9.5, 9.6, 9.7_

- [x] 8. `/impeccable polish`, then the finish review and `DESIGN.md`, as the brief's FINISH line asks.
  - Done in "Polish the web app and add DESIGN.md": polish, the finish review with two verdict passes, `apps/web/DESIGN.md` and both icons carrying their origin.
  - The FINISH line in `src.md`: the finish review, the verdict, `apps/web/DESIGN.md`, and every shipping raster (the two icons) carrying its provenance.
  - Read the staged diff, commit "Polish the web app and add DESIGN.md" and push to `origin main`.
  - _Requirements: 3.7, 6.4, 9.1, 9.4_

- [x] 9. Checkpoint: stop for review.
  - Web lint, typecheck, test and build pass; results and the deploy check are in `docs/runs.md`.
  - Ensure all tests pass, ask the user if questions arise.
  - Locally: `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm check:phones` and the web build pass, and the CI run for the last push passed.
  - Stop for review.
  - _Requirements: 10.5, 10.6, 10.8_

## Notes

- **All required.** Every task is required, and there are no optional tasks and no property-test tasks. Tests are example tests with Vitest and Testing Library, as design.md's Testing Strategy states; the tree logic is covered by menu-map's properties, and menu-map is never mocked.
- **Batches.** Run one batch at a time and stop at its checkpoint for review.
- **Green at every commit.** Read the staged diff before each commit. Messages are short and imperative, with no co-author or tool trailers. Never commit `.env`, phone numbers, recordings of real people or large binaries.
- **Limits on the work.** No task places a phone call, calls a server, or touches Twilio, `.env` or `spikes/`. No test opens a network connection.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1"] },
    { "id": 1, "tasks": ["2"] },
    { "id": 2, "tasks": ["3"] },
    { "id": 3, "tasks": ["4"] },
    { "id": 4, "tasks": ["6"] },
    { "id": 5, "tasks": ["7"] },
    { "id": 6, "tasks": ["8"] }
  ]
}
```
