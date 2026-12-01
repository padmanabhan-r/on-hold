# Implementation Plan: android-app

> **Decision, 1 Dec 2026 (the owner):** "Either a proper android that is in sync with web or no android", then "Let's continue building native in separate folder too." What ships on Android now is the trusted web activity in `apps/android`, which opens the live web app at https://call.hammerlimbo.site/app full screen, so the Android app is always the same product as the web app (task 13). The native app in `apps/android-native` stays in development in its own folder, with its tests, as the future replacement on the same Play listing (`site.hammerlimbo.onhold`); it is not shipped until it is in step with the web app, and its versionCode must then be above the trusted web activity's. Tasks 1 to 12 describe the native app.

## Overview

Kotlin and Jetpack Compose in `apps/android-native`, plus one TypeScript exporter, `scripts/export-android-demo.ts`. The work comes in seven steps, each closed by a lint-and-test run and one small commit. The exporter turns the shared menu map into JSON. Kotlin replays it and draws it, and never ports the menu map.

**Commit step** (the last sub-task of every top-level task):
- Run `JAVA_HOME="/Applications/Android Studio.app/Contents/jbr/Contents/Home" ./gradlew lint test` in `apps/android-native` and fix anything that fails. Then run `pnpm check:phones`. When the exporter changed, also run `pnpm lint` and `pnpm typecheck` at the repo root, which cover `scripts/**/*.ts`.
- Stage by path only: `git add apps/android-native`, plus `git add scripts/export-android-demo.ts` when it changed. Never use `git add -A` or `git add .`.
- `git diff --staged --name-only` must list only paths under `apps/android-native/` and `scripts/export-android-demo.ts`; unstage anything else. No staged file is over 1 MB.
- Read `git diff --staged` before committing. It must contain no signing properties, no keystore, no `.env` and no phone number.
- Commit with a short imperative message and no trailers. Then `git push origin main`. If the push is rejected because another chat pushed first, wait a minute, run `git pull --rebase origin main`, and push again.

## Tasks

- [x] 1. The project: Gradle, Compose, theme, signing, release build and README
  - [x] 1.1 Run `/impeccable init` for platform android in `apps/android-native`
    - Seed it from `apps/web/PRODUCT.md` and `apps/web/src/styles/tokens.css`. It writes `apps/android-native/PRODUCT.md` and `DESIGN.md`. No screen is designed before this.
    - _Requirements: 8.1, 8.4_
  - [x] 1.2 Create the Gradle build
    - Kotlin DSL `settings.gradle.kts` and `build.gradle.kts`, a single `:app` module, and `gradle/libs.versions.toml` pinned to the design's versions. Gradle wrapper 9.9.3. Built-in Kotlin with the serialization plugin; the `builtInKotlin=false` path is used only if that fails.
    - `site.hammerlimbo.onhold`, `minSdk` 26, `targetSdk` 36, `compileSdk release(37){ minorApiLevel = 2 }`, `versionCode` 2, `versionName` "0.2.0". No Firebase and no `INTERNET` permission.
    - A `MainActivity` with `enableEdgeToEdge()` and the branded splash. `apps/android-native/.gitignore` covers `local.properties`, `build/`, `.gradle/` and `.kotlin/`. `ANDROID_HOME` is unset here, so write a `local.properties` with the same `sdk.dir` as `apps/android` and check it is ignored.
    - _Requirements: 1.1, 1.4, 1.6, 8.2_
  - [x] 1.3 Add release signing, copied from `apps/android/app/build.gradle`
    - Read `ONHOLD_SIGNING`, or by default `~/.config/hammerlimbo/keys/onhold-upload.properties`, without printing any value. A release task with no file throws a `GradleException` that names only the path.
    - _Requirements: 1.2, 1.3_
  - [x] 1.4 Build the theme
    - Colours from the tokens: canvas, grid, panels, text, paper, green `#2fd16a`, amber `#f5a524`, red `#ff7a6b`.
    - Archivo in `res/font`, with `OFL.txt` beside it, and the typography built on it.
    - A faint 40 dp grid background modifier and a stitched-seam modifier, wrapped in an `OnHoldTheme`.
    - _Requirements: 1.1, 8.1_
  - [x] 1.5 Write the contrast unit test
    - Every text and background token pair meets WCAG AA.
    - _Requirements: 8.4_
  - [x] 1.6 Write `apps/android-native/README.md`
    - The commands, each with `JAVA_HOME`: `lint test`, `bundleRelease`, `recordRoborazziDebug`, the exporter (`node scripts/export-android-demo.ts` from the repo root), and the three signature checks of task 7. It gives the signing file's path and never its contents.
    - It says plainly that `apksigner` doesn't work on an `.aab`, so the bundle is checked with `jarsigner` and its universal APK with `apksigner`.
    - _Requirements: 1.5_
  - [x] 1.7 Check the release build
    - `./gradlew bundleRelease` produces a signed `.aab`.
    - With `ONHOLD_SIGNING` set to a missing path, the build fails and the message names only that path.
    - _Requirements: 1.2, 1.3, 1.5_
  - [x] 1.8 Commit step: "Add native Android project and theme"
    - _Requirements: 1.5, 1.6_

- [x] 2. The demo export script and the replay
  - [x] 2.1 Write `scripts/export-android-demo.ts`
    - Import by relative path, read only: `../packages/protocol/src/index.ts`, `../packages/menu-map/src/index.ts`, `../apps/web/src/calls/call-state.ts` and `./phone-patterns.ts`. The root `package.json`, the lockfile and `scripts/test/` stay untouched: no devDependency, no package script, no tsx.
    - Run it with plain `node scripts/export-android-demo.ts` from the repo root (Node 24 type stripping). The script's own relative imports use `.ts` extensions, and it uses only erasable TypeScript, like the rest of the repo.
    - Fold `FIRST_RECORDING.main` from `emptyTree(DEMO_COMPANY_ID)` with the web's `createCallState` and `reduceCall`, wrapping each entry as a `CallEvent` with a fixed `callId`, rising `seq` and `at = offsetMs`. Then fork the end-of-main state for `joined` and `missed`.
    - Write `app/src/main/assets/demo/recording.json`, and `map-views.json` with the `main`, `joined` and `missed` views index-aligned to the recording.
    - Scan every output line with `phoneMatchesInLine` and for secret-shaped tokens, and fail on any match.
    - _Requirements: 1.6, 2.1, 2.3_
  - [x] 2.2 Check Property 1 in the exporter
    - **Property 1: Exported Map_View matches menu-map**
    - For every index of `main`, `joined` and `missed`, rebuild the view on its own as `buildMapView(merge(startTree, toCallPath(prefix))).value` and compare it deeply with the reducer's view. The reducer's `mapError` must be false at every step. Any difference exits non-zero and writes nothing.
    - Run the exporter and commit its assets. Running it twice gives byte-identical files.
    - **Validates: Requirements 2.1, 2.2**
  - [x] 2.3 Write the Kotlin models and the asset loader
    - `@Serializable` `CallEventBody` (discriminator `type`), `RecordingEntry`, `Recording`, `MapView`, `MapViewNode`, `MapViewEdge`, `MapViewAction` and `CallScreenState`.
    - `DemoAssets` parses both files once. A parse error names the asset, not its contents.
    - A unit test checks that both assets parse and that the view arrays are index-aligned with the recording.
    - _Requirements: 2.1, 2.2_
  - [x] 2.4 Implement `ReplayEngine`, pure Kotlin with an injected `Clock` and `CoroutineScope`
    - Delivers each `main` entry at its offset. `person_detected` opens a 30 s join window.
    - `join()` inside the window plays `joined`; letting the window pass plays `missed`. An ending starts only after the last `main` entry, with its offsets counted from that moment.
    - `end()` sends one `call_ended{ended}`. `start()` replays the same recording.
    - Each state carries the exported `MapView` for its branch and index, and the same derivations as `call-state.ts`.
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7_
  - [x] 2.5 Write the property test for delivery offsets
    - **Property 2: Main entries are delivered at their offsets**
    - Under `runTest` virtual time, with seeded random recordings plus the real one.
    - **Validates: Requirements 3.1**
  - [x] 2.6 Write the property test for the join-window outcome
    - **Property 3: Join-window outcome**
    - Seeded join delays on both sides of 30 s, including exactly 30 s.
    - **Validates: Requirements 3.2, 3.3, 3.4**
  - [x] 2.7 Write the property test for ending order
    - **Property 4: An ending never starts before the last main entry**
    - **Validates: Requirements 3.5**
  - [x] 2.8 Write the property test for End
    - **Property 5: End terminates the call**
    - `end()` at seeded moments delivers exactly one `call_ended{ended}` and nothing after it.
    - **Validates: Requirements 3.6**
  - [x] 2.9 Write the replay unit tests
    - A restart replays the same recording.
    - `join()` outside the window is ignored, and `end()` after the call has ended does nothing.
    - `holdSeconds` and `joinSecondsLeft` match `call-state.ts` at fixed times.
    - _Requirements: 3.2, 3.6, 3.7_
  - [x] 2.10 Implement `CallViewModel` hosting the engine, with a virtual-time test
    - _Requirements: 3.1, 3.6, 3.7_
  - [x] 2.11 Commit step: "Add demo export and replay engine"
    - Stage `scripts/export-android-demo.ts` as well.
    - _Requirements: 1.6_

- [x] 3. The start screen, with the animated preview
  - [x] 3.1 Run `/impeccable shape` for the start screen
    - It covers the headline, the animated preview, the "Call Cobweb Lane" card and the wide column.
    - _Requirements: 4.1, 4.3, 9.2_
  - [x] 3.2 Build `MapLayout` and `MapPreview` with Impeccable
    - `MapLayout` is a pure depth layout, with each node's row equal to its depth and options centred under their prompt. It is reused by the map canvas in task 4.
    - `MapPreview` cycles through the exported `main` views. `rememberReducedMotion()` shows it still.
    - _Requirements: 4.1, 8.5_
  - [x] 3.3 Build `StartScreen` and the navigation with Impeccable
    - The headline. The demo card says the company is fictional, the call takes about a minute and no sign-up is needed. There is no "Your own call".
    - Every control has a TalkBack label, and the screen uses a wider column on a Wide_Window.
    - A NavHost with Start and Live call routes. One tap starts the replay and opens the live route.
    - _Requirements: 4.1, 4.2, 4.3, 5.8, 8.3, 9.2_
  - [ ]* 3.4 Write the start screen Compose test
    - One tap reaches the live route. The labels are present, and there is no "Your own call".
    - _Requirements: 4.1, 4.2, 4.3_
  - [x] 3.5 Run `/impeccable critique` and `/impeccable audit` on the start screen, and fix what they find
    - _Requirements: 4.1, 8.3, 8.4_
  - [x] 3.6 Run `/impeccable polish` on the start screen
    - _Requirements: 4.1_
  - [x] 3.7 Commit step: "Add start screen with map preview"
    - _Requirements: 1.6_

- [x] 4. The live call screen
  - [x] 4.2 Build `MapCanvas` to match the web
    - Follow `apps/web/DESIGN.md` and the web's map components in `apps/web/src/components/`.
    - A Compose `Canvas` laid out with `MapLayout`.
    - The motions: dialling rings, the lit node with its options fanning out, the key flash and ripple with arrows, the hold arrow stream, the green race to the person, and the settle to a solid line.
    - Under Reduced_Motion each motion becomes a still frame of the same state. A semantics overlay gives each node a TalkBack label.
    - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 5.7, 8.3, 8.5_
  - [x] 4.3 Build `LiveCallScreen` (compact) to match the web
    - Follow `apps/web/DESIGN.md` and the web's live-call components in `apps/web/src/components/`.
    - The hold timer, the waveform, the amber pager ring, the transcript, "The path so far", Join and End.
    - Cobweb Lane is labelled fictional, the agent simulated, and Join a simulated join with no audio connection.
    - The green moment with a large Join, a sound and a haptic. A haptic on each key press.
    - _Requirements: 5.1, 5.5, 5.6, 5.8, 6.3, 8.2, 8.3_
  - [x] 4.4 Add the Wide_Window side panel
    - `WindowSizeClass` medium or expanded keeps the map large and moves the timer, waveform, transcript, path and Join into a side panel.
    - _Requirements: 9.1_
  - [x] 4.5 Run the call in the background
    - A `CallService` foreground service of type `shortService` runs the engine's session while a call is live. It is started when the user taps the demo card, while the app is visible, with `ServiceCompat.startForeground` (type `FOREGROUND_SERVICE_TYPE_SHORT_SERVICE` on API 34 and later).
    - The longest demo call is about 87 s (person at 50 s, 30 s window, 6.5 s ending), inside the roughly 3-minute limit. It stops itself on `call_ended`. `onTimeout` calls the engine's `end()`, so the call ends and is saved, then calls `stopSelf()` at once.
    - On `person_detected` while backgrounded, it posts a notification with sound and vibration on its own channel.
    - `POST_NOTIFICATIONS` is requested before the first demo call on Android 13 and later. If it is denied, the replay and the green moment still run.
    - _Requirements: 6.1, 6.2, 6.4, 6.5_
  - [x] 4.6 Write the background notification test (Robolectric)
    - `person_detected` while backgrounded posts on the channel. A denied permission still lets the replay finish.
    - Calling `onTimeout` on the service delivers one `call_ended{ended}` and stops the service.
    - _Requirements: 6.1, 6.2, 6.5_
  - [ ]* 4.7 Write the live call screen Compose tests
    - Every node and control has a TalkBack label. Under reduced motion the final state draws still.
    - _Requirements: 8.3, 8.5_
  - [x] 4.8 Run one `/impeccable critique` of the live call screen at phone size (540×1080 dp) and fix what it finds
    - _Requirements: 5.1, 8.3, 8.4, 8.5_
  - [x] 4.10 Commit step: "Add live call screen and background alert"
    - _Requirements: 1.6_

- [x] 5. Saved menus, past calls and the Plans page
  - [x] 5.2 Implement `SavedStore` on DataStore with kotlinx JSON
    - Saved menus are keyed by `companyId`, and call records are appended to a list. A corrupt file falls back to an empty state.
    - _Requirements: 7.1, 7.2_
  - [x] 5.3 Write the property test for the store round trip
    - **Property 6: Saved state round-trips and is idempotent**
    - Save, reopen the store, and get equal values back. Saving the same `companyId` twice leaves one menu.
    - **Validates: Requirements 7.1, 7.2**
  - [x] 5.4 Save on `call_ended`
    - The session stores the last `MapView` and a `CallRecord`, also when the app is in the background.
    - A test replays a call and checks that one menu and one record are stored.
    - _Requirements: 7.1_
  - [x] 5.5 Build `SavedScreen` and `PlansScreen` to match the web
    - Follow `apps/web/DESIGN.md` and the web's components in `apps/web/src/components/`.
    - The stored menus and past calls, with Cobweb Lane labelled fictional.
    - Plans: First call free, One call $2.99, 5 calls $9.99 and Plus $5.99 a month, each marked "Coming soon", with no payment button.
    - TalkBack labels, wide columns, and navigation entries.
    - _Requirements: 5.8, 7.2, 7.3, 8.3, 9.2_
  - [ ]* 5.6 Write the Plans Compose test
    - Four plans, each "Coming soon", and no payment button.
    - _Requirements: 7.3_
  - [x] 5.7 Run one `/impeccable critique` of the Saved and Plans screens at phone size (540×1080 dp) and fix what it finds
    - _Requirements: 7.2, 7.3, 8.3, 8.4_
  - [x] 5.9 Commit step: "Add saved menus, past calls and plans"
    - _Requirements: 1.6_

- [x] 6. Store screenshots with Roborazzi
  - [x] 6.1 Set up Roborazzi and Robolectric
    - `isIncludeAndroidResources`, with output to `apps/android-native/store/`.
    - Fixed states from the exported assets, with a frozen clock and motion still: start, live holding, person answered, saved and plans.
    - Done as seven states, after the fluid-motion and tabs directions (see Notes): the Call tab, pressing keys, on hold, a person answered, a past call's details, Saved menus and Plans, in `store/phone/`, `store/tablet-7/` and `store/tablet-10/`. The clocks are frozen and stepped by hand rather than the motion stilled, so the live frames show the motion (a key's flash and ripple, the arrows on hold, the green race to the person) the same every time. The tabs are framed by the app's own navigation bar or rail.
    - _Requirements: 10.1_
  - [x] 6.2 Write the screenshot tests
    - Each state at `w540dp-h1080dp-xhdpi` (1080×2160), `w612dp-h1088dp-xhdpi` (1224×2176) and `w801dp-h1424dp-xhdpi` (1602×2848). The tablet images show the side panel and the wide columns.
    - _Requirements: 9.1, 9.2, 10.1, 10.2_
  - [x] 6.3 Write a test that checks each PNG in `store/` has its exact pixel size
    - _Requirements: 10.1_
  - [x] 6.4 Record and commit the screenshots
    - Run `./gradlew recordRoborazziDebug` and look at every image.
    - Commit step: "Add store screenshots".
    - _Requirements: 10.1, 10.2, 1.6_

- [x] 7. Checkpoint: signed release bundle
  - Result: `lint test bundleRelease` green (0 lint errors; the one warning left is the expected `OldTargetApi`, since 37 is compile-only); `jarsigner` verified the bundle; `apksigner` verified the universal APK (v2 and v3) with the same upload certificate as the bundle; `aapt2` shows `versionCode` 2 and `versionName` "0.2.0", target SDK 36. The merged manifest has one foreground service, `CallService`, of type `shortService`, and no `INTERNET` or full-screen-intent permission. Lint's fixes changed files, so the commit step ran.
  - Run `./gradlew lint test bundleRelease` with `JAVA_HOME` set as above.
  - `apksigner` works only on APKs (Android's docs: bundles are signed with `jarsigner`), so the signature is checked in three parts, each reported as its own result:
    - `"$JAVA_HOME/bin/jarsigner" -verify -verbose -certs app/build/outputs/bundle/release/app-release.aab` verifies the bundle and shows its certificate.
    - `./gradlew :app:packageReleaseUniversalApk` builds a universal APK from the bundle with the same release signing config. Then `apksigner verify --verbose --print-certs` on it, using build-tools 36.0.0 under the SDK named in `local.properties`. Its SHA-256 certificate digest must match the bundle's. If AGP lacks the task, stop and ask before installing bundletool for `build-apks --mode=universal`.
    - `aapt2 dump badging` on the universal APK shows `versionCode` 2 and `versionName` "0.2.0".
  - Report the `.aab` path and its size in bytes. Show each screenshot in `store/`.
  - Run the commit step only if a file changed. Then stop.
  - Ensure all tests pass, ask the user if questions arise.
  - _Requirements: 1.2, 1.4, 1.5, 10.1_

- [x] 8. The server client and sign-in (added 1 Dec 2026, the owner's decision: "real calls on Android")
  - OkHttp, `INTERNET`, `net/ServerApi.kt` (code, verify, me, sign-out, companies, start a call), `net/CookieStore.kt` in `noBackupFilesDir`, `Origin` on every request.
  - `core/AccountNumber.kt`, a port of the protocol's validation, and the phone-number shape rules for sign-in.
  - Unit tests against a fake server (`MockWebServer`-style, with OkHttp's own test server): cookies kept and sent, Origin sent, refusals mapped, no secret in any log.
  - Commit step: "Add the server client and sign-in to the Android app".
  - _Requirements: 11.1, 11.2, 11.3, 11.4, 12.1_
  - Done: `net/ServerApi.kt`, `net/CookieStore.kt`, `core/AccountNumber.kt`, OkHttp 4.12.0 and `INTERNET`; `ServerApiTest` (9) against OkHttp's MockWebServer and `AccountNumberTest` (4, with 500 generated card numbers); lint and every unit test green.

- [x] 9. Follow a real call over the App_Socket
  - The four new event types and two statuses; `core/LiveEvents.kt`; `live/AppSocket.kt` (resume, reconnect with back-off, end, listen, take over, hand back); `live/LiveCallSession.kt` implementing `CallHost`; `map/LivePathView.kt`; `call/ActiveCall.kt`; `CallViewModel` reading the active host.
  - Tests: parsing (every type, malformed, repeats, unknown), a fake socket session (resume after a drop, skew), the path view, the status reducer with the new events.
  - Commit step: "Follow a real call on Android over the app socket".
  - _Requirements: 13.1, 13.2, 13.3, 13.4, 13.5_
  - Done: the four event types and `Connected`/`TakenOver`; `core/LiveEvents.kt` (the protocol's parse rules, an unknown type skipped); `live/AppSocket.kt` and `live/LiveCallSession.kt` (resume, gap re-ask, reconnect back-off, the server-time skew, end/listen/take over/hand back); `map/LivePathView.kt` behind a `MapViewSource` the tracker reads, so a real call draws only its own path ("Every call must have a new map", the owner's decision); `CallHost`/`ActiveCall`, and `CallViewModel` reading the active call straight through; `CallSaver` keeps a real call's company, name and length. Tests: `LiveCallSessionTest` (7), `LivePathViewTest` (2); every unit test green.

- [x] 10. Start real calls from the Call tab
  - The sample sticker, the sign-in card, the New call form and the Call button on the Call tab, phone and Wide_Window, in the ZeroBars motion bar (AnimatedContent between signed out, code sent and signed in; spring press; haptics; a still version with animations off).
  - The live call screen for a real call: honest status, the phone-ring join panel counting down from `join_window_opened`, End call.
  - Robolectric tests for the form (validation, refusals, the sticker starting the sample) and Roborazzi screenshots of the new screens on a phone and a tablet.
  - Commit step: "Start real calls from the Call tab on Android".
  - _Requirements: 12.1, 12.2, 12.3, 12.4, 13.4_
  - Done: `ui/newcall/NewCallModel.kt` and `NewCallScreen.kt` (the sticker, AnimatedContent across loading, signed out, code sent and signed in, the "Choose a company" ExposedDropdownMenuBox, alphabetical, real companies only, with typing a number as its own option, the expandable account number, the green "Call {Company}" button with spring press and haptics, refusals next to their field); `core/StartTexts.kt` (the protocol's refusal and dial-rule texts); `NewCallRoute` under the Call tab and "Call a real company" on Start; `ui/live/CallCopy.kt`, so a real call shows its company, no Fictional tag, no "simulated", a phone-ring join panel that says the phone will ring until `join_window_opened` and then counts down, and a reconnecting line. Tests: `NewCallModelTest` (4), `NewCallScreenTest` (3), `RealCallScreenTest` (1); `store/*/08-call-a-company.png` on the phone and both tablets; lint and all 199 unit tests green.

- [x] 11. Listen in, Take over and the call in the background
  - `core/Mulaw.kt`, `live/ListenPlayer.kt`, the who's-talking pills, Take over and Hand back with the hint, `CallService` as `dataSync` for real calls, the person-answered alert with a full-screen intent where allowed.
  - Tests: μ-law decoding against the protocol's table, the player's buffering, the service type per call kind, the alert.
  - Commit step: "Listen in, take over and keep real calls running on Android".
  - _Requirements: 14.1, 14.2, 14.3, 15.1, 15.2_
  - Done: `core/Mulaw.kt` (every byte against the protocol's formula); `live/ListenPlayer.kt` (one 8 kHz AudioTrack started after half a second, non-blocking writes, released when Listen in goes off) played app-wide by `playListenIn`, so it carries on with the screen off; `SpeakerLights` holding a side lit 400 ms; `ui/live/RealCallBar.kt` above End call (Listen in, the two pills, Take over, Hand back, the hint, spring press and haptics, still with animations off); Listen in stops, here and on the server, when the user joins or takes over; `CallService` as `dataSync` for a real call with "On Hold is waiting for you" naming the company and a 90-minute wake lock, `shortService` for the sample, and Android 15's `onTimeout(startId, fgsType)`; the person alert "Your phone will ring. Answer it and press 1 to join." full screen where `canUseFullScreenIntent()` allows, showing over the lock screen. Tests: `MulawTest`, `ListenPlayerTest` (3), `PlayListenInTest`, `RealCallBackgroundTest` (3), `RealCallScreenTest` (3 in all), a ninth `LiveCallSessionTest`; `screenshots/<device>/real-1-on-hold-listening.png` and `real-2-person-answered.png`; lint and all 216 unit tests green.

- [x] 12. Save real calls, and the release bundle
  - `CallSaver` for real calls (length, hold only when there was one, how it ended, a real-call mark), Past calls and its details.
  - `versionCode` 3, `versionName` "0.3.0"; `lint test bundleRelease`; the three signature checks of task 7.
  - Commit step: "Save real calls on Android and ready the 0.3.0 bundle".
  - _Requirements: 15.3, 1.2_
  - Done: a real call is saved with its company's name, how long it ran and its own path, its menu under the company with the name; Past calls shows a real call's length, its hold only when there was one, how it ended, and no Fictional tag or "simulated" note (`timings()` in `ui/components/Records.kt`); a real company's saved menu has "Call {Company} again", which opens the Call tab's form with the company chosen (`NewCallRoute(companyId)`). Tests: `RealPastCallTest` (3), a fifth `CallSaverTest`. `versionCode` 3, `versionName` "0.3.0". Result: `lint test bundleRelease` green (220 unit tests); `jarsigner` verified the bundle; `apksigner` verified the universal APK (v2 and v3) with the same upload certificate (SHA-256 3a2a3f8f…780507); `aapt2` shows `versionCode` 3, `versionName` "0.3.0", target SDK 36, `CallService` typed `shortService|dataSync`, with `INTERNET`, `FOREGROUND_SERVICE_DATA_SYNC` and `USE_FULL_SCREEN_INTENT`. Not uploaded.

## Notes

- Sub-tasks marked `*` are UI example tests and can be skipped. Every correctness property (1–6), every replay and storage test, and every Impeccable step is required.
- To keep within Requirement 1.6, the exporter imports sources by relative path and checks Property 1 itself. Moving the check into the repo's Vitest would change files outside the two allowed paths and needs the user's approval.
- Kotlin property tests use JUnit 4 with seeded `kotlin.random.Random` cases, so no new test library is added.
- At the user's request, tasks 4 and 5 skip `/impeccable shape` and `/impeccable polish`, build each screen to match the web, and run one `/impeccable critique` at phone size; the optional `*` tests are skipped.
- **Fluid motion, a requirement for every screen (the user's direction, after task 4).** The app moves as fluidly as the user's other native apps, and this is folded into tasks 5 to 7 and the opening splash: one NavHost with Material motion between destinations (fade-through between the tabs, shared axis forward and back into a past call's details, and into the live call); predictive Back on Android 14 and later (`android:enableOnBackInvokedCallback`); `AnimatedContent` for status, timer and other changing text, so nothing snaps; a spring press on buttons and cards; haptics on the key moments; edge to edge with proper insets; lists whose items animate in and out; panels that grow and shrink with `animateContentSize`; no dropped frames, checked on a release build, with storage off the main thread. Every motion keeps its still version when the system's animations are off. The live call screen got these in task 4.8; the store screenshots of task 6 show states where they can be seen.
- **Tabs (the user's direction, folded into task 5).** As in the web app's shell, the app has four tabs on a Material `NavigationBar` on phones and a `NavigationRail` on a Wide_Window: Call (the demo call, and the way back to a live call), Saved menus, Past calls (a list, then one call's details: summary, hold time, how it ended, the path and its map) and Plans. The live call is full screen over the tabs.
- **The person-answered alert (the user's direction, after task 4).** "A person answered" is posted whenever a person answers while `CallService` runs, with the app on screen or not: a heads-up notification on its high-importance channel with sound and vibration, shown in full on the lock screen, with a Join action that opens the live call and joins, and a tap that opens the live call. No full-screen intent. In the app, the green moment, the haptic, the chime and the countdown are unchanged. With notifications off, the start screen and the live call say what is lost.
- **The opening splash (the user's direction, after task 7).** The web app's splash, in Compose with the same beats and timing, 2.8 s and never more than 3 s: the SplashScreen API's still icon on the graphite bench, fading into the motion on the same bench. Every launch except one from a call notification, never looped, a tap skips it, the final frame at once with animations removed, no captions or sound, one TalkBack sentence. `OpeningSplashTest` (Robolectric) checks the splash theme, that it gives way to the start screen, the tap and the still frame; `SplashTimelineTest` checks its keyframes against the web's. The release bundle is still `versionCode` 2, `versionName` "0.2.0", since it hasn't been uploaded.
- Task 4.6's Robolectric test (`CallServiceTest`) runs the real `CallService` with the app's `CallSession` on the main looper; the service's pure rules stay in `BackgroundCallTest`.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2"] },
    { "id": 2, "tasks": ["1.3", "1.4", "1.6"] },
    { "id": 3, "tasks": ["1.5", "1.7"] },
    { "id": 4, "tasks": ["1.8"] },
    { "id": 5, "tasks": ["2.1"] },
    { "id": 6, "tasks": ["2.2", "2.3"] },
    { "id": 7, "tasks": ["2.4"] },
    { "id": 8, "tasks": ["2.5", "2.6", "2.7", "2.8", "2.9"] },
    { "id": 9, "tasks": ["2.10"] },
    { "id": 10, "tasks": ["2.11"] },
    { "id": 11, "tasks": ["3.1"] },
    { "id": 12, "tasks": ["3.2"] },
    { "id": 13, "tasks": ["3.3"] },
    { "id": 14, "tasks": ["3.4"] },
    { "id": 15, "tasks": ["3.5"] },
    { "id": 16, "tasks": ["3.6"] },
    { "id": 17, "tasks": ["3.7"] },
    { "id": 18, "tasks": ["4.2"] },
    { "id": 19, "tasks": ["4.3"] },
    { "id": 20, "tasks": ["4.4"] },
    { "id": 21, "tasks": ["4.5"] },
    { "id": 22, "tasks": ["4.6", "4.7"] },
    { "id": 23, "tasks": ["4.8"] },
    { "id": 24, "tasks": ["4.10"] },
    { "id": 25, "tasks": ["5.2"] },
    { "id": 26, "tasks": ["5.3", "5.4"] },
    { "id": 27, "tasks": ["5.5"] },
    { "id": 28, "tasks": ["5.6"] },
    { "id": 29, "tasks": ["5.7"] },
    { "id": 30, "tasks": ["5.9"] },
    { "id": 31, "tasks": ["6.1"] },
    { "id": 32, "tasks": ["6.2"] },
    { "id": 33, "tasks": ["6.3"] },
    { "id": 34, "tasks": ["6.4"] },
    { "id": 35, "tasks": ["7"] }
  ]
}
```

- [x] 13. Ship Android as the trusted web activity of the live web app (added 1 Dec 2026, the owner's decision above)
  - `apps/android`: start URL `https://call.hammerlimbo.site/app?source=twa`, host `call.hammerlimbo.site`, package `site.hammerlimbo.onhold` (one Play listing), versionCode 4 / 0.4.0 above the native 0.3.0; splash, status and navigation bar colours from `apps/web/DESIGN.md`; notification delegation on; Custom Tab fallback kept; `androidbrowserhelper` at its latest release.
  - Digital Asset Links: `https://call.hammerlimbo.site/.well-known/assetlinks.json`, served from the web build, already listing the upload key's and Play's app signing key's SHA-256 fingerprints; SETUP says how to update them.
  - The web app shows no install prompt of its own, so nothing confuses people inside the app.
  - `apps/android-native` stays in development, unshipped, with its tests.
  - Build the signed release bundle and a universal APK. Read the staged diff, commit "Ship Android as the web app in a trusted web activity" and push to `origin main`.
  - _Requirements: the decision above_
  - Done: `apps/android` 0.4.0 (versionCode 4) opens https://call.hammerlimbo.site/app, verified by `/.well-known/assetlinks.json` (upload key 3A:2A:…:05:07 and Play's app signing key); splash on graphite; web notifications delegated to the app with the Android 13 permission; Custom Tab fallback; androidbrowserhelper 2.8.0 is the latest release. Signed bundle and universal APK built and signed with the upload key. A server test checks the asset links file is served as JSON.

- [x] 14. Bring the native app in step with the web app (added 1 Dec 2026; native stays in development behind the trusted web activity)
  - Audit `apps/android-native` against `apps/web` at `origin/main` and fix every gap: the event protocol, the sample's honesty and end of call, New call, the live map's labels, Past calls and Plans.
  - Tests: unit and Compose tests for each change; Roborazzi screenshots on phone and tablets.
  - versionCode 5 / 0.5.0, above the trusted web activity's 4. Build the signed release bundle and a universal APK; upload nothing.
  - Commit "Bring the native Android app in step with the web app" and push to `origin main`.
  - _Requirements: 16_
  - Done: the Call tab opens New call; `speech_said` lines, "Agent" on real calls, unknown event types stepped over in order; "Time on hold" / "Not on hold yet" / "Held"; the sample's end card ("You're through", Morgan's greeting, "Run the sample again", "Call a real company", "Call again" when missed) and a real call's "Start another call", with "The path it took"; Past calls with length always, hold only when held, the Sample tag and the web's outcome words (calls now save whether a person answered and whether you ended it); one-line centred map names with the full words on tap; the sticker's "about a minute". Plans and the New call form were already in step.
