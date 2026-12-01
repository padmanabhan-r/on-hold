# Design Document: pwa

## Overview

This spec adds two workspace packages. `packages/protocol` (`@on-hold/protocol`) holds the Call_Event types, their parser, the Recording type and the two demo Recordings. `apps/web` (`@on-hold/web`) is the installable React app. Every screen reads one `EventSource`. Here that source is `ReplaySource`, which plays a Recording in the browser with no server and no phone call. The `call-engine` spec later adds a WebSocket source behind the same interface.

The app never builds the map itself. A pure reducer turns Call_Events into a Call_Path, calls `merge` on the tree loaded at call start, and hands the result to `buildMapView`. `@on-hold/menu-map` is used exactly as it is.

### Main design decisions
- **Few dependencies.** The design adds no router (three routes and the History API come to about 40 lines), no state library (`useReducer` plus context), no PWA plugin (a hand-written service worker plus a 20-line Vite plugin that lists the build files), and no schema library (a hand-written parser, so `protocol` depends only on `menu-map`, Req 1.7).
- **The Demo_Company is invented in task 1.** Its Company_Id is fixed now as `demo-helpline`, so it does not depend on the name. Task 1 chooses the name and the spooky menu. "Mournful Manor Utilities" is only a proposal: task 1 confirms it, or picks another name that belongs to no real company or brand. The demo helpline in `call-engine` reuses both.
- **Recordings are TypeScript modules** in `protocol`. They are bundled into the app's JavaScript, so the service worker caches them with the app shell (Req 10.3). They hold no audio (Req 3.5).
- **The Join_Window** is `DEMO_JOIN_WINDOW_SECONDS = 30`, one constant in `protocol`, read by both the replay and the UI.
- **Join is neutral.** `join()` takes no argument, and the button says "Join" with no hint of phone or browser (open decision 2).
- **Reduced motion wins over the brief.** The brief says the pager ring "steps instead of chasing" under reduced motion. Req 9.4 allows no looping animation, so under reduced motion the ring is static and its state shows only in which dots are lit and their colour.
- **The React Flow attribution is hidden** (`proOptions.hideAttribution`), because the product rules allow no other product named in the UI. React Flow is MIT-licensed, and its maintainers say non-commercial projects may remove the attribution ([discussion](https://github.com/xyflow/xyflow/discussions/3369)). The README credits it.

### How Impeccable was used, and the direction
- `/impeccable init` wrote `apps/web/PRODUCT.md`: users, purpose, principles and the open questions.
- `/impeccable shape` shaped the three screens (Start, Live call, Saved menus and past calls) together as one product. The brief is `apps/web/.impeccable/surfaces/src.md`.
- The decision round (concept seeds in operate mode, `seed:c74a917403e80f6f`) chose **The Table Buzzer**, modelled on a restaurant coaster pager. It has a graphite bar and footer, a light grey ground, and the map on white. Colour appears only in the map and the alert: amber while working or holding, green when a person answers, red only for ending or errors. The type is Archivo, bold and tight, with tabular figures. Its signature is the pager ring of twelve dots on the current node: steady in the menu, chasing while on hold, fully lit when a person answers.
- The direction contract stays in `src.md`. Source files use its values (colours, type, the ring) as CSS tokens, but no file copies the contract's text.
- The build is code-led: no screen is mocked in a design tool first. Tasks 7 and 8 run `/impeccable critique`, `/impeccable audit` and `/impeccable polish`, then the finish review and its verdict, and write `apps/web/DESIGN.md`. Every shipping raster (the two icons) records its provenance. This is the brief's FINISH line.

### Facts checked against current documentation
- React Flow: [quick start](https://reactflow.dev/learn). Import `@xyflow/react/style.css`, and give `<ReactFlow>` a parent with a width and height. [Migrate to v13](https://reactflow.dev/learn/troubleshooting/migrate-to-v13): v13 needs React 18 or later, its styles sit in the CSS layer `xyflow`, `colorMode` is replaced by `forceColorMode`, a unitless `fitViewOptions.padding` is in pixels, and `useStore` is gone (we use no store hooks). [Testing](https://reactflow.dev/learn/advanced-use/testing): jsdom needs the documented `ResizeObserver`, `DOMMatrixReadOnly`, `offsetWidth`/`offsetHeight` and `getBBox` shims, and tests must `waitFor` edges.
- [`ServiceWorkerRegistration.showNotification`](https://developer.mozilla.org/en-US/docs/Web/API/ServiceWorkerRegistration/showNotification) throws `TypeError` if the worker is not active or permission was denied. Setting `navigate` would skip `notificationclick`, so we don't set it.
- [`Notification.requestPermission`](https://developer.mozilla.org/en-US/docs/Web/API/Notification/requestPermission_static) returns a promise of `granted`, `denied` or `default` (`default` means denied), and it should be called from a user interaction.
- [`Clients.openWindow`](https://developer.mozilla.org/en-US/docs/Web/API/Clients/openWindow) needs transient activation, which a notification click gives. `WindowClient.url` doesn't change on single-page navigation, so the worker must not match windows by URL.
- [Secure contexts](https://developer.mozilla.org/en-US/docs/Web/Security/Secure_Contexts): HTTPS and `localhost` are secure. Only secure contexts can register a service worker. Feature-detect with `window.isSecureContext`.
- [Web app manifest](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Manifest): `name`, `start_url`, `display`, `theme_color`, and `icons` with `sizes`. Served as `manifest.webmanifest` (`application/manifest+json`).
- [Vite server options](https://vite.dev/config/server-options): `server.allowedHosts` defaults to `[]`, and a leading `.` allows all subdomains. `true` is unsafe (DNS rebinding). `server.fs.deny` blocks `.env` and `.env.*` by default, but not files in `public/`.
- [Cloudflare quick tunnels](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/do-more-with-tunnels/trycloudflare/): `cloudflared tunnel --url http://localhost:<port>` prints a random `*.trycloudflare.com` HTTPS address with no account. The hostname changes on each run, anyone with the URL can reach the service, there is a 200 in-flight request limit, and Server-Sent Events are not supported.

### Versions (read from the npm registry while writing this design)
| Package | Version | Where |
|---|---|---|
| `react`, `react-dom` | 19.3.1 | web |
| `@xyflow/react` | 13.0.3 (peers: React >= 18) | web |
| `@fontsource-variable/archivo` | 5.3.0 (self-hosted font, works offline) | web |
| `@vitejs/plugin-react` | 6.3.0 (peer `vite ^8`) | web dev |
| `@types/react` / `@types/react-dom` | 19.3.3 / 19.3.0 | web dev |
| `@testing-library/react` / `dom` / `user-event` | 16.3.3 / 10.4.2 / 14.6.13 | web dev |
| `jsdom` | 29.1.1 (newest release that supports the root's Node `>=24.0.0` range; 30+ needs Node 24.15 and `engineStrict` is on) | web dev |
| `vite`, `vitest`, `typescript`, `eslint` | stay at the root pins 8.3.8, 5.1.1, 6.0.3, 10.15.0 (latest 8.4.0 and 5.1.2; no bump in this spec) | root |

Considered and not chosen: `react-router` 8.5.3 (more than three routes need), `happy-dom` 21.0.4 (the React Flow test shims are documented for jsdom), `vite-plugin-pwa` (a plugin and a generated worker for what a 60-line hand-written worker does).

## Architecture

```mermaid
flowchart LR
  subgraph protocol["@on-hold/protocol"]
    EV[CallEvent types + parseCallEvent] --- REC[Recordings: first, return]
    CP[toCallPath]
  end
  subgraph web["@on-hold/web"]
    RS[ReplaySource] -->|CallEvents, connection| PROV[CallProvider: reducer]
    PROV --> SCR[Start / Live call / Saved screens]
    SCR -->|start, join, end| RS
    PROV --> LS[(localStorage)]
    PROV --> NT[notify: showNotification]
    SW[sw.js] -->|postMessage open-live-call| SCR
  end
  REC --> RS
  PROV --> CP
  PROV -->|merge, buildMapView, serializeTree, loadTree, findRoute| MM["@on-hold/menu-map"]
  CP --> MM
```

```
packages/protocol/src/  index.ts · events.ts · parse.ts · start.ts (StartRequest, StartResult, StartRefusal)
                        recording.ts (Recording, DEMO_JOIN_WINDOW_SECONDS) · call-path.ts (toCallPath)
                        recordings/demo-company.ts · recordings/first-call.ts (task 1) · recordings/return-call.ts (task 6)
packages/protocol/test/ parse.test.ts · call-path.test.ts · recordings.test.ts
apps/web/  index.html · vite.config.ts · vite/precache-plugin.ts · public/{sw.js, manifest.webmanifest, icons/}
  src/  main.tsx · App.tsx · router.ts · companies.ts · styles/{tokens.css, app.css}
        calls/{event-source.ts, replay-source.ts, call-state.ts, CallProvider.tsx, plan-call.ts}
        map/{grid-layout.ts, to-flow.ts}   store/{local-store.ts, past-calls.ts}   pwa/{register.ts, notify.ts}
        components/{LiveMap.tsx, MenuNodeView.tsx, KeyEdge.tsx, PagerRing.tsx, MapList.tsx, StatusPanel.tsx,
                    HoldTimer.tsx, TranscriptLine.tsx, JoinPanel.tsx, EndCall.tsx, NotifyControl.tsx, Banner.tsx}
        routes/{StartScreen.tsx, LiveCallScreen.tsx, SavedScreen.tsx}
  test/ *.test.ts(x) · support/{fake-source.ts, fake-storage.ts, react-flow-shims.ts, sw-harness.ts, setup.ts}
```
The helper folder is `vite/`, not `build/`, because `.gitignore` ignores `build/`. Routes: `/` Start, `/call` Live call, `/saved` and `/saved/<companyId>` Saved menus and past calls. `main.tsx` builds one `ReplaySource` and passes it to `<App source={…}>`. Screens see only `useCall()`, which wraps that source (Req 2.2).

## Components and Interfaces

### Call events (`protocol/src/events.ts`, Req 1)
Every event has `callId: string` (1 to 64 of `[a-z0-9-]`), `at: TimeValue`, and `seq: number` (an integer, 0 upward). On top of that, `type` is one of:
`call_started {companyId, goalLabel}` · `menu_heard {text, confidence}` · `key_pressed {keys, reason}` · `speech_said {text}` · `transcript_line {text, speaker: 'menu'|'assistant'|'agent'}` · `on_hold {}` · `person_detected {confidence}` · `user_joined {}` · `call_ended {status: 'ended'|'missed'|'cut_off'}` · `summary {text}`.
`goalLabel` (the department aimed for, for example `refunds`) and `confidence` are the extra fields `toCallPath` needs for menu-map Heard_Items and Saved_Routes. No field holds a phone number (Req 1.3). `keys` match `^[0-9*#]+$`. Texts are non-empty strings.
`parseCallEvent(value: unknown): Result<CallEvent, {field: string; reason: 'not_object'|'unknown_type'|'missing'|'wrong_type'|'not_allowed'|'unknown_field'}>` checks the type first, then each field in declaration order, then any extra keys. It returns a frozen copy (Req 1.4, 1.5). `Result` is menu-map's type.

### Event source (`web/src/calls/event-source.ts`, Req 2.1)
```ts
interface StartRequest { readonly companyId: string; readonly reason: string }      // protocol/start.ts
type StartResult = { ok: true; callId: string } | { ok: false; refusal: StartRefusal };
interface StartRefusal { readonly cap: 'calls_per_user_per_day' | 'service_minutes_per_day' | 'rate_limit'; readonly resetsAt: TimeValue }
interface EventSource {
  start(request: StartRequest): Promise<StartResult>;
  onEvent(listener: (event: CallEvent) => void): () => void;        // returns unsubscribe
  onConnection(listener: (state: 'connected' | 'lost') => void): () => void;
  join(): void;
  end(): void;
}
```

### Replay source (`replay-source.ts`, Req 2.3, 2.7, 2.8, 6.3)
`new ReplaySource({ first, returnCall, clock: () => number, timers: { setTimeout, clearTimeout } })`. Tests pass Vitest fake timers and a fake clock. `useReturnRoute(yes: boolean)` sits outside `EventSource`. Only `plan-call.ts` calls it, just before `start`, to pick the Recording (Req 8.9, 8.10). The flag resets after each start.
- `start` resolves `{ok: true, callId}` in a microtask. It then schedules each `main` entry at its `offsetMs` after the start request, and stamps each event at delivery with `at = clock()`, the running `seq` and the `callId`. The timer error stays under the 100 ms limit.
- An ending starts only after the last `main` entry has been delivered, so the honesty notice (Req 3.6) always comes before it. It starts on `join()` while waiting (the joined ending) or `DEMO_JOIN_WINDOW_SECONDS` after `person_detected` was delivered (the missed ending). Ending offsets are relative to that trigger. A later `join()` is ignored.
- `end()` clears every timer and synchronously delivers `call_ended {status: 'ended'}` with the next `seq`. It does nothing once a `call_ended` has been delivered. The replay always reports `connected`.

### Call state (`call-state.ts`, Req 2.4, 2.5, 4.1, 4.6, 5, 6.1, 6.2)
`reduceCall(state: CallState, input: CallInput): CallState` is a pure function. Its inputs are `{kind:'event', event}`, `{kind:'connection', state}`, `{kind:'tick', now}` and `{kind:'join_requested'}`. `CallState` holds the start tree, the received `seq` set, the events so far, the Call_Status, the hold intervals, the latest transcript line, `personAt`, `joinRequested`, the last good `MenuTree`, the `MapView`, `mapError: boolean`, `connection`, the summary, and `now`.
- A repeated `seq` returns the same state object (Req 2.4).
- The Call_Status follows Req 5.1. Transcript lines received after `user_joined` are dropped (Req 5.5).
- `menu_heard`, `on_hold` or `person_detected` sets `path = toCallPath(events)`, then `merge(startTree, path)`, then `buildMapView(result.tree, path)`. If either returns `ok: false`, the reducer sets `mapError` and keeps the previous tree and view. Limit and collision reports are ignored for display. Before the first `menu_heard`, the view is `buildMapView(startTree)`.
- Hold seconds come from Req 5.3. Each `on_hold.at` is paired with the `at` of the next event that changes the status, and an open interval runs to `now`. `formatDuration(s)` gives `m:ss` up to `59:59` and `h:mm:ss` from `1:00:00`. Seconds left to join: `max(0, 30 − floor((now − personAt)/1000))`.
- `CallProvider` runs the reducer, ticks once a second with an injectable clock, saves to the Local_Store when the call ends, fires the notification on `person_answered`, and wraps `join()` so it is called at most once per call while seconds are left (Req 6.2).

### toCallPath (`protocol/src/call-path.ts`, Req 3.4, 8.11)
`toCallPath(events: readonly CallEvent[]): CallPath | null` returns `null` until the first `menu_heard`.
- The first `menu_heard` gives step 0: action `connect`, `at` from `call_started`, and a prompt.
- A `key_pressed` or `speech_said` becomes the pending action. The next `menu_heard` or `on_hold` closes a step with that action, or `wait` if none is pending. The step's `at` is the action's time and `heardAt` the closing event's time.
- `on_hold` adds the outcome `queue`, and `person_detected` adds `person`. A `person_detected` that follows `on_hold` replaces the queue outcome of the last step, because an outcome must be the last step (menu-map Req 2.7).
- Both outcomes carry `goalLabels: [goalLabel]`, and prompts carry `[]`. Because every merge starts from the tree loaded at call start, only the final outcome is saved.
- The same rule holds across calls. When the path ends in `queue` or `person` and the start tree already ends that route (same parent, same Action) in the other one of the two, from an earlier call, `updateMap` sets that Outcome_Node aside before the merge. Otherwise a second call's hold would sit beside the first call's person as a superseded Branch with the same key. The route keeps one ending, and the call's stage takes its grid cell. Any other ending on the same Action (`message`, a prompt) is a changed menu and stays superseded.

### Map (`map/`, `LiveMap.tsx`, Req 4.2 to 4.5, 4.7, 9.4)
- `placeNew(layout: ReadonlyMap<NodeId, Cell>, view: MapView): Map<NodeId, Cell>` keeps every existing cell. Each new node, in view order (parents first), gets `row = depth` and `col = max(parentCol, maxColInRow + 1)`. The position is `{x: col·176, y: row·112}` for a 152 × 72 node. The provider keeps the layout for the whole session, so a drawn node never moves (Req 4.3). The Saved screen builds a fresh layout.
- `toFlow(view, layout)` makes one React Flow node per Map_View node (`id` = Node_Id, `type: 'menu'`) and one edge per Map_View edge (`id = childId`, `source = parentId`, `target = childId`, `type: 'key'`), and nothing else (Req 4.2).
- `KeyEdge` draws the keys in small circles through `EdgeLabelRenderer`. Superseded edges are dashed.
- `MenuNodeView` shows the prompt text clamped to three lines, or the outcome in words. `PagerRing` is drawn only when `here` is true: steady amber in the menu, a slow amber chase on hold, all twelve dots green when a person answers. Under `prefers-reduced-motion: reduce`, no transition or animation runs (Req 9.4).
- React Flow props: `nodesDraggable`, `nodesConnectable`, `elementsSelectable`, `nodesFocusable` and `edgesFocusable` all false, and `fitView` with `fitViewOptions.padding: 24`. After the view grows, the map calls `fitView` again unless the user has panned or zoomed (`onMoveStart` with an event). The `<Controls>` buttons are styled to 44 px (Req 9.2).
- The head line shows the short names of the active nodes, in path order, joined by " › " (Req 4.5), and wraps rather than truncates. A node's short name (`map/node-names.ts`) is "Main menu" for the first menu, else the label of the option that led to it, else a clipped first sentence; an outcome is named in words, a queue as "<option> queue" when the option is a short noun phrase. The full prompt stays in the Map_List and the node's accessible name. `MapList` is an `<ol>` with one entry per active step: what was heard and the action taken, "Pressed 2" for a key (Req 4.7). It is the map's text equivalent.

### Screens (Req 3.7, 5, 6, 7, 8.6, 9)
- **Start.** "Try it" for the Demo_Company comes first and is the largest control. It carries the tags "Fictional company · Simulated agent · About a minute". Below it are the reason line (pre-filled, 1 to 200 characters after trimming, with an inline error and Try it disabled when out of range), the company list in plain text, any cap refusal message ("Today's demo calls are used up; they reset at 21:00"), and a secure-context notice. While a call is live, "Back to your call" replaces Try it (Req 7.6). Tapping Try it trims the reason, calls `start`, and navigates to `/call` when it resolves.
- **Own call, the account or reference number** (added 1 Dec 2026, the owner's decision; safety.md "The account or reference number"). Below "What it's about, in one line", an optional field "Account or reference number", with the hint "Entered only if the company's phone menu asks for it, on this call only. Never saved or shown." It is checked on Start my call with `checkAccountNumber` from the protocol package (letters, digits, spaces and dashes, 4 to 20 letters and digits; a card number, phone number or Social Security number is refused). A refusal is said at the field, which takes focus and `aria-invalid`, and nothing is sent. An empty field sends nothing; a typed one goes as `accountNumber` in the start request. The page keeps it only in the form's state; it is not written to storage, past calls or the summary.
- **Design-review fixes** (1 Dec 2026). The sample call is a crooked paper sticker (`SampleSticker`) in the phone bar's corner and at the foot of the laptop sidebar's list, hidden while a call runs; New call is the real-call flow only, with "How a call goes" beside it on a laptop and folded under it on a phone. The hold timer reads "Time on hold" everywhere and says "Not on hold yet" before a hold, not 0:00; when a person answers on a phone it shrinks to one line ("Held 0:36") and the status line gives way to the Join panel. A call's end leads with the summary (focus moves there whoever ended it; on a phone before a small map), says what next when missed, and on the recorded preview Join plays Morgan's one recorded line (`/audio/morgan-hello.mp3`) and ends on a green "You're through" card with a link to the live app. Map prompt boxes are wide and short (124 × 42) with a one-line name of at most 20 characters; a tap shows the menu's full words. Each page sets its tab title and moves focus to its heading. No standing contact address.
- **Second review** (1 Dec 2026, later). The sticker is larger (22 px action) and calmer: no amber light, a −1.5° tilt, its facts visible on phones, at the head of each app page under the phone bar (no longer the bar's far corner) and at the foot of the laptop sidebar's list; no copy names judges. Where a page has nothing else to start (an empty Past calls or Saved menus, the sign-in step, the recorded build's New call), a sample card with the green call button offers it in the page and the sticker steps aside. The recorded sample is honest at every step: after Join the status reads "Sample: you'd be on the line with Morgan now", its summary's "You joined the call." becomes "In a real call you'd have joined here.", and Past calls tag it Sample with "Reached a person (sample)". Its end card offers Run the sample again (Call again after a miss), restarting in place, and Call a real company (call.hammerlimbo.site); the saved menu and Past calls are text links. Once joined or ended the hold time is one line and the path list reads "The path it took". Map labels are centred in every box.
- **Live call.** A graphite bar holds On Hold and End call. Then come the company with its FICTIONAL tag and the reason, the head line, the map (at least 45% of the height and 338 px at Phone_Width), the status text and hold timer (64 px, tabular figures), the latest transcript line with its speaker label ("Menu", "Assistant", "Simulated agent"), the Map_List, and the footer "Recorded demo, no phone call is placed. You can put the phone down." At 960 px and wider the layout becomes a grid: the map in the main column, and the status, timer and transcript in a 360 px side column (Req 9.7).
- **Who's talking** (added 1 Dec 2026; Req 6.12). Listen in now plays both sides, and each `listen_audio` message may carry `speakers: {assistant, company}`. `calls/talking.ts` (pure) turns them into two lights, each lit from the moment its sound plays (`LISTEN_DELAY_S` after it arrives) until `HOLD_MS` after the last 100 ms of it; a `speech_said` line with no fresh audio lights On Hold for an estimate of the phrase's length. `components/TalkingNow.tsx` shows the On Hold pill (amber, the Listen in colour) and the company's (neutral), each with the word "speaking" when lit, an `aria-live="polite"` sentence, and a pulse only with motion allowed. Checked headlessly at 390 and 1280 px: no overflow; on a phone the company's pill wraps to its own row.
- **Take over and hand back** (added 1 Dec 2026, the owner's request; Req 6.9 to 6.11). Live calls only: the Event_Source's optional `takeOver()`, `handBack()` and `sendDigits()`. Under Listen in, while `connected`, `in_menu` or `on_hold`: "Rather talk to it yourself?" with a Take over pill like Listen in's; no confirm step, since Hand back undoes it. The tap sends `take_over` and answers the ring that follows; the row says "Putting you on the line…". On `user_took_over` the status reads "You took over. On Hold stopped listening", the hold stops counting, the map's current node carries a green "You took over here" flag (`hereFlag` through `toFlow`), and the panel "You're on the line" holds a 3×4 keypad (its tones go down the user's leg through the Voice SDK's `sendDigits`, never to the server) and Hand back, with the hint "On Hold keeps waiting and rings you when a person answers." On a phone the panel takes the footer's place and the map gives up height (and fits the last rows, as at the person-answered moment); on a laptop it sits in the side column under the hold time. A phone join (real calls) rings the phone instead and shows no keypad. Hand back sends `hand_back` and never hangs up the page's leg first; `handed_back` brings Take over back. `toCallPath` stops at `user_took_over`. Checked headlessly at 390×844, 375×667 and 1280×800: no overflow; the hold time stays above the footer with the Take over row; on the line the map stays in view above the keys.
- **Status texts** (Req 5.2): `dialling` "Dialling", `connected` "Connected, listening to the menu" (from the `call_answered` Call_Event, added 1 Dec 2026 so the page leaves Dialling when the line answers, not at the first words heard), `in_menu` "In the menu, pressing keys", `on_hold` "Hold music, listening for a person", `person_answered` "A person answered", `joined` "You joined. Transcription stopped", `taken_over` "You took over. On Hold stopped listening" (added 1 Dec 2026 with take over), `missed` "Missed. The assistant apologised and ended the call", `ended` "Call ended", `cut_off` "The call was cut off". A polite live region announces each status, and an assertive one announces `person_answered`. The timer and the countdown are in no live region (Req 9.3).
- **Person answered** (Req 6.1, 6.4). `JoinPanel` replaces the footer. It holds "A person answered", a full-width 72 px Join button (larger than any other control) and "Join within N s". The screen edge takes a 6 px green frame. The extra panel and frame are what tell this state apart in greyscale.
- **End call** (Req 5.7) swaps in an inline confirmation, "End the call?" with "End call" and "Keep waiting". It is not a native dialog, so it works the same in jsdom. After the end the screen shows the final status, the total hold, the summary, and "Start another call".
- **Saved** (Req 8.6, 8.7, 8.12): a list of companies with saved menus, the read-only map with each branch's Last_Confirmed as a date, past calls newest first with "Call again", empty-state texts, and "Forget saved data" with a confirmation.
- **Accessibility:** WCAG 2.2 AA. A visible 3 px focus outline, Tab order that follows the screen, native buttons everywhere, and contrast at least 4.5:1 for text (amber is used only on the white map, never as text on grey).

### Notifications and service worker (Req 6.5 to 6.8, 10.1 to 10.4)
- `NotifyControl` calls `Notification.requestPermission()` only in its click handler. When permission is `denied`, notifications are unsupported, or `!isSecureContext` or no registration exists, it shows "Notifications are off; keep this page open".
- On `person_answered`, `notify.ts` calls `(await navigator.serviceWorker.ready).showNotification('A person answered', {body: '<Demo_Company> (fictional): join within 30 seconds.', tag: 'person-answered', data: {path: '/call'}})`, once per call.
- `register.ts`: if `isSecureContext` and the browser has `serviceWorker`, it registers `/sw.js` with scope `/` and listens for `{type: 'open-live-call'}` messages, which navigate to `/call`.
- `public/sw.js` is plain JavaScript with named handlers.
  - `install` fetches `/precache.json`, written by `vite/precache-plugin.ts` in `generateBundle` from the bundle file names plus `/`, the manifest and the icons, and caches every file in `on-hold-<hash>`. A 404 (the dev server) sets pass-through mode.
  - `activate` deletes older caches and calls `clients.claim()`.
  - `fetch` serves same-origin GETs from the cache first. A navigation tries the network and falls back to the cached `/`.
  - `notificationclick` closes the notification. With `clients.matchAll({type: 'window', includeUncontrolled: true})`, it focuses the first window and posts `open-live-call` to it, or else calls `openWindow('/call')`.
- The manifest has `name` and `short_name` "On Hold", `start_url: '/'`, `display: 'standalone'`, `theme_color` and `background_color` `#1c1e21`, and PNG icons at 192 and 512 px. We draw the icons as SVG and export them ourselves, and `public/icons/README.md` records their provenance.

### Build, CI and tunnel (Req 10.5 to 10.8)
- Both packages get a `typecheck` script. Web uses `module: esnext`, `moduleResolution: bundler`, `jsx: react-jsx` and `lib: [dom, es2024]`, and has a `build` script (`tsc -p tsconfig.json && vite build`).
- In the root `vitest.config.ts`, the project include becomes `test/**/*.test.{ts,tsx}`, and `projectSettings['apps/web']` adds `environment: 'jsdom'` and `test/support/setup.ts` (React Flow shims and cleanup).
- `eslint.config.js` adds `**/*.tsx` to the TypeScript block. `scripts/test/workspace.test.ts` gets the two new packages.
- CI adds a step "Build web" (`pnpm --filter @on-hold/web build`) after Install, with the same `if` guard. The build needs no keys and no network: fonts come from `node_modules` and there is no CDN.
- The Phone_Number_Check already scans every git-tracked file. A case in `scripts/test/phone-check.test.ts` shows that it flags a file under `apps/web` and one under `packages/protocol`.
- `vite.config.ts` sets `server.allowedHosts` and `preview.allowedHosts` to `['.trycloudflare.com']`, never `true`. Cloudflare controls where those names resolve, so they can't be pointed at a local address. The default `server.fs.deny` keeps the repository's `.env` unserved, and `public/` holds no secrets.
- README, in two terminals: `pnpm --filter @on-hold/web dev --port 5173 --strictPort`, then `cloudflared tunnel --url http://localhost:5173`. Open the printed `https://…trycloudflare.com` address on the phone. The README warns that anyone with the URL can load the dev server while the tunnel runs.

## Data Models

- **Recording** (`protocol/recording.ts`): `{ companyId: 'demo-helpline'; main: readonly Entry[]; joined: readonly Entry[]; missed: readonly Entry[] }`. Each `Entry` is `{ offsetMs: number; event: CallEventBody }`, where the body is the event without `callId`, `at` and `seq`.
- **First_Recording** (planned, task 1): `call_started` 0 → main menu `menu_heard` about 2 s → key `2` → the refunds menu → key `1` → `on_hold` about 14 s → menu and hold transcript lines → `person_detected` about 50 s → the notice line about 51 s. Endings: joined is `user_joined` +0, `call_ended(ended)` +6 s, `summary` +6.5 s. Missed is the apology line +0, `call_ended(missed)` +4 s, `summary` +4.5 s. The check for Req 3.2 is strict: `person_detected` + 30 s window + the last joined offset ≤ 90 s, so it holds however late the user joins.
- **Return_Recording** (task 6): the same prompts and keys, with keys pressed straight away and a shorter hold. `person_detected` comes at least 20 s earlier (Req 8.11).
- **Local_Store** (`localStorage`, behind `LocalStore` over a `Storage` so tests can pass a fake that throws):
  - `on-hold:v1:tree:<companyId>` holds `serializeTree(tree)`. It is written when the call ends, from the last tree that merged without a Path_Error (Req 8.1), and read with `loadTree` (Req 8.3).
  - `on-hold:v1:past-calls` holds a JSON array of `PastCall { id, date: TimeValue, companyId, reason, goalLabel, status, holdSeconds, summary: string | null }`, oldest first, at most 50 (Req 8.2). It holds no transcript and no number. The entry is written on `call_ended` and updated when `summary` arrives.
- **Company list** (`companies.ts`): `[{ id: 'demo-helpline', name, fictional: true, agentSimulated: true, defaultReason, goalLabel: 'refunds' }]`.

## Error Handling

| Case | Behaviour |
|---|---|
| Event fails `parseCallEvent` (a later WebSocket source) | The source drops it. Replay events are checked by `recordings.test.ts`. |
| Repeated `seq` | Ignored, state unchanged (Req 2.4). |
| Connection `lost` | The banner "Connection lost, reconnecting" shows and the last state stays (Req 2.5). |
| Start refused by a cap | Stay on Start, keep the reason, name the cap and the reset time (Req 2.6). |
| `merge` or `buildMapView` returns a Path_Error | Keep the last map and Map_List, show "The map couldn't be updated" until the next good update, and keep updating everything else (Req 4.6). |
| `loadTree` error, or a malformed Past_Call | Remove that entry, show the stated message, carry on (Req 8.4). |
| `setItem` throws (quota or private mode) | Show "Couldn't save this call on this device" and keep the end-of-call screen (Req 8.5). |
| Notifications unavailable, or `showNotification` rejects | Show the "Notifications are off" text. The page alert still shows (Req 6.8). |
| Insecure context | No service worker. Start shows "Install and notifications aren't available on this connection" and replay still works (Req 10.4). |
| `findRoute` error, No_Route, or a route that isn't keys-only | Play the First_Recording (Req 8.10). |

## Testing Strategy

The user chose example tests only, with Vitest, Testing Library and `user-event`. The Correctness Properties section is left out because the tree logic is already covered by menu-map's fast-check properties, and this spec's code is UI, wiring and fixed recordings. The replay and the reducer run under `vi.useFakeTimers()` with an injected clock. Screen tests use `FakeEventSource`, a real implementation of `EventSource` that the test drives. It is not a mock of the code under test, and the same screen test also runs against `ReplaySource` (Req 2.2). menu-map is never mocked.

- `protocol`: a parser test for each event type and each error reason; every Recording event goes through JSON round trip and parse (Req 1.4 to 1.6); no number-like field; `package.json` dependencies (Req 1.7); the Recording shape, offsets, notice and endings (Req 3.1 to 3.3, 3.6); both endings merged into `emptyTree('demo-helpline')` give no Limit_Report and a null collision (Req 3.4); the return Recording adds no node and is at least 20 s sooner (Req 8.11); `toCallPath` cases.
- `replay-source`: delivery order and the 100 ms bound, the joined and missed endings, `end()`, and the notice delivered before either ending (Req 2.3, 2.7, 2.8, 6.3).
- `call-state`: the status table, hold time and formatting edges (59:59 and 1:00:00), the countdown never below 0, dedupe, the map error path, and the transcript stopping (Req 2.4, 4.1, 4.6, 5.1 to 5.6, 6.1).
- `grid-layout` and `to-flow`: node and edge counts and ids match the view, and existing cells are unchanged after the view grows (Req 4.2, 4.3).
- Screens: the Start rules (Req 7), the Live call per status (Req 4.4, 4.5, 4.7, 5, 6.1, 6.2, 6.4), End call confirm and cancel, the live regions, reduced motion through a `matchMedia` stub, keyboard-only use of every control (Req 9.3 to 9.5), and Saved and Call again (Req 8.6 to 8.10, 8.12).
- Storage with a fake `Storage`: replace, cap at 50, corrupt entries, write failure, forget (Req 8.1 to 8.5).
- Notifications and service worker: `sw-harness.ts` loads `public/sw.js` in a `node:vm` context with fake `self`, `caches` and `clients`, and checks install, the offline fallback, and the `notificationclick` focus and open paths. Permission is requested only on tap (Req 6.5 to 6.8, 10.3). The manifest fields are checked (Req 10.1).
- Checked by hand at the checkpoints and written down in `docs/runs.md`, since jsdom can't measure them: the 390 × 844 and 1280 px layouts (Req 9.6, 9.7), WCAG AA with an automated checker plus a screen-reader pass (Req 9.1), touch targets (Req 9.2), offline replay after one load (Req 10.3), and a phone over the tunnel (Req 10.7).

## Task map
1. `protocol`: events, parser, the Demo_Company name and menu, the First_Recording, `toCallPath`, and a test that replays the recording through menu-map.
2. `web` scaffold: Vite, manifest and icons, `sw.js` and the precache plugin, the router, root scripts, the Vitest project and CI.
3. `ReplaySource` and the call-state reducer.
4. The three screens: `/impeccable shape` was already run for the product; this task builds Start, Live call (map, ring, Map_List, Join, notifications) and Saved.
5. Checkpoint: a phone over the tunnel, plus screenshots at 390 px and 1280 px.
6. The Return_Recording and Call again through `findRoute`.
7. `/impeccable critique` and `/impeccable audit`, and fixes for what they find.
8. `/impeccable polish`, the finish review and its verdict, and `apps/web/DESIGN.md`.
9. Final checkpoint.
