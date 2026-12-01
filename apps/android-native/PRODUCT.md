# Product

This record covers the native Android app in `apps/android-native`. It shares product truth with the web app (`apps/web/PRODUCT.md`) and records what is different on Android. It was written from the approved `android-app` spec (`.kiro/specs/android-app/`), the steering files in `.kiro/steering/` and the web's PRODUCT.md, not from a fresh interview. The few facts that are inferences rather than spec text are marked *(inferred)*.

## Platform

android

A native app in Kotlin and Jetpack Compose with Material 3, themed with On Hold's own look. It is in development and not shipped yet (owner's decision, 1 Dec 2026): Android ships as the trusted web activity in `apps/android`, the web app itself. This app will replace it as an update to the same Play listing `site.hammerlimbo.onhold` once it is in step with the web app, with a versionCode above the trusted web activity's. It is a native design language, not a copy of the web page: Material 3 structure, system Back, edge to edge, Compose motion, haptics, TalkBack and the system animation setting.

## Stack

Decided in the `android-app` spec: Kotlin with AGP 9.5.3's built-in Kotlin, Jetpack Compose (BOM 2026.11.01), Material 3, Navigation Compose, `material3-window-size-class`, DataStore with kotlinx.serialization, `core-splashscreen`. `minSdk` 26, `targetSdk` 36. Tests: JUnit 4, kotlinx-coroutines-test, Robolectric and Roborazzi. No Firebase, no network, no `INTERNET` permission.

## Users

- **Hackathon judges** (Kiroween 2026, Frankenstein category). They install the app from Play, open it with no instructions, and reach the live demo call with one tap in under a minute. Free for judges until 30 Jan 2027.
- **Anyone who calls customer service**, trying On Hold on their phone before it can place real calls from the app. They see what it does: the menu worked through for them, the hold waited out, the moment a person answers. They often hold the phone one-handed, or put it down face up, or lock it and wait for the alert.
- **Tablet users** on 7-inch and 10-inch screens, where the map gets the room of a wide window.

## Product Purpose

On Hold sits on customer-service calls for you: it places the call, presses the right keys in the automated menu, waits on hold and brings you in the moment a real person answers (see `apps/web/PRODUCT.md`).

This version of the Android app plays the recorded demo call to the fictional Cobweb Lane Power and Light exactly as the web app does, and keeps the saved menu and past calls on the phone. Success is the moment that sells it, on a phone: you start the demo, watch the menu map draw itself while the hold timer runs, put the phone down or lock it, and are called back by a notification the moment a person answers.

## Positioning

The call is made visible. The live menu map, drawn branch by branch as the call works through the company's phone menu, is the hero of the app. Everything else on the live-call screen (hold timer, waveform, transcript, "The path so far", Join) supports it. The map on Android is the same map as on the web: it is built once by `packages/menu-map` and exported as JSON, and the app only draws it.

## Operating Context

- **Start:** a headline ("Companies put a robot between you and their people. On Hold hands you the person."), an animated preview of a menu map drawing itself, and one "Call Cobweb Lane" card. One tap starts the demo. No sign-up and no "Your own call" in this version.
- **Live call:** the map draws itself while the replay runs: dialling, menus heard, keys pressed, hold, a person answering, the call ending. The screen is glanced at, not watched.
- **Phone down or locked:** the replay keeps running in a short foreground service. When a person answers, a local notification with sound and vibration calls the user back.
- **A person answers:** the green moment with a large Join, a sound and a haptic. The user has 30 s (`DEMO_JOIN_WINDOW_SECONDS`) to tap Join. Join plays the recording's `joined` ending; letting the window pass plays the `missed` ending, in which the assistant apologises and ends the call.
- **After the call:** the menu and a call record are saved on the phone. The Saved screen lists saved menus and past calls; the Plans screen shows prices marked "Coming soon".
- Screens: Start, Live call, Saved (menus and past calls), Plans. On a wide window (tablet), the live call keeps the map large and moves the timer, waveform, transcript, path and Join into a side panel; the other screens use wider columns.

## Capabilities and Constraints

- **Replay only.** No server connection, no real call, no audio, no push. The replay follows `apps/web/src/calls/replay-source.ts` and `call-state.ts`: main entries at their offsets, a 30 s join window from `person_detected`, an ending only after the last main entry, End sends `call_ended` with status `ended`, and a return call replays the same recording.
- **Join is simulated.** It picks the `joined` ending. No audio connection is made, and the app says so next to Join.
- **No Kotlin port of the menu map.** `scripts/export-android-demo.ts` writes the recording and one map view per event; the app draws those views and never rebuilds the tree.
- **Background:** a `shortService` foreground service (about 3 minutes; the longest demo call is about 87 s). Notification permission is asked before the first demo call on Android 13 and later; if it is denied, the replay and the in-app green moment still run.
- **Storage:** DataStore on the phone. Saved menus keyed by company, call records appended. Kept after restart.
- **Plans:** First call free, One call $3.99, 3 calls $9.99, 10 calls $29.99, Plus $8.99 a month, each "Coming soon", with no payment button. Payments come later, after the hackathon.
- **Menu map terms** (from `packages/menu-map`): prompt nodes (what the menu said) and outcome nodes (`queue`, `person`, `message`, `cut_off`, `unknown`), joined by actions (key presses, speech, waiting, connecting). Nodes carry `active`, `here`, `kind` and `depth`; edges carry `status` and `active`.
- **Out of scope for this version:** the server's app WebSocket, "Your own call", sign-up, ringing the user's phone, real in-app joining, push, any language other than English.
- **Open:** what system Back does on a live call (leave the screen with the call running, or ask before ending it). Decide when the live-call screen's Back behaviour is designed.

## Brand Commitments

- Name: **On Hold**. English only. Apache 2.0 licence.
- The launcher icon and splash come from `apps/web/public/icons` (an amber ring and a white box on graphite); no other artwork. There is no wordmark beyond the name set in type.
- No other product is named or compared with. The app shows no other company's logo; a company appears as plain text.
- Honest labels: Cobweb Lane Power and Light is labelled fictional and its agent simulated wherever either appears, and Join is labelled a simulated join with no audio connection.
- The Halloween theme lives in the demo helpline's content (its menu, voice and hold music). The app itself stays clear enough for a first try.
- The assistant is honest: it never claims to be a person.
- **Binding visual direction from the user:** "the lab at night", the world of `apps/web/DESIGN.md`: a near-black graphite canvas with a faint grid, electric green `#2fd16a` for live and "a person answered", amber `#f5a524` for holding, stitched seams between panels, and the Archivo font (OFL, bundled). Native Android motion, edge to edge, haptics on each key press and when a person answers, and a still version of every animation under the system's reduced-motion setting.

## Evidence on Hand

- **The recorded demo call** (`FIRST_RECORDING` in `packages/protocol/src/recording.ts`): main entries up to 51 s, `person_detected` at 50 s, with `joined` and `missed` endings. It is the only content the app plays.
- **The web app's shipped design** in `apps/web/DESIGN.md` and `apps/web/src/styles/tokens.css`, with measured contrast figures on the canvas.
- **Icons** in `apps/web/public/icons` (`icon.svg`, `icon-192.png`, `icon-512.png`), already used by `apps/android`.
- **Archivo** is available from the web's `@fontsource-variable/archivo` 5.3.0 under the OFL; Android needs it as a font resource. *(inferred: the TTF source is chosen in task 1.4.)*
- No real users, testimonials, usage numbers or reviews exist. Do not invent them. Plan prices are planned prices, shown only as "Coming soon".

## Product Principles

1. **The map is the call.** The live menu map carries the story; timer, transcript and status support it, on phones and tablets.
2. **Put the phone down.** The replay keeps running when the screen is off, and the person-answered alert reaches the user without the app open.
3. **The person answering comes first.** When someone picks up, nothing on screen competes with Join.
4. **One tap, no instructions.** A first-time user reaches the live demo call in under a minute.
5. **Honest about what is real.** The fictional company, the simulated agent and the simulated join are labelled as such.

## Accessibility & Inclusion

- WCAG AA contrast for all text (Requirement 8.4), checked by a unit test over the token pairs.
- Every control and every menu-map node has a TalkBack label (Requirement 8.3). The map also reads as "The path so far", a plain ordered list.
- Under the system's reduced-motion setting (animator duration scale 0, "Remove animations"), every animation shows a still frame of the same state (Requirement 8.5).
- The person-answered alert never relies on sound or colour alone: text, haptic, sound and, in the background, a notification.
- Large touch targets for one-handed use, 48 dp at least. Type in sp so it follows the system font size. *(inferred from Material 3 and the web's 44 px target rule.)*
