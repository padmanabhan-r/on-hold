# Design Document

> **Decision, 1 Dec 2026 (the owner):** "Either a proper android that is in sync with web or no android", then "Let's continue building native in separate folder too." What ships on Android now is the trusted web activity in `apps/android`, which opens the live web app at https://call.hammerlimbo.site/app full screen, so the Android app is always the same product as the web app (task 13). The native app in `apps/android-native` stays in development in its own folder, with its tests, as the future replacement on the same Play listing (`site.hammerlimbo.onhold`); it is not shipped until it is in step with the web app, and its versionCode must then be above the trusted web activity's. Tasks 1 to 12 describe the native app.

## Overview

A native Android app in `apps/android-native`, shipped as an update to the existing Play listing `site.hammerlimbo.onhold` (replacing the trusted web activity in `apps/android`). It replays the recorded demo call to the fictional Cobweb Lane Power and Light exactly as the web app does, with the live menu map as the hero, and keeps saved menus and past calls on the phone. No network: this version has no server connection, no real audio join and no push. Join is simulated (it selects the recording's `joined` ending).

There is no Kotlin port of the menu map. The map is built once in TypeScript by `packages/menu-map` and exported as JSON (one `MapView` per event); Kotlin only draws it. The replay rules are re-implemented in Kotlin from `apps/web/src/calls/replay-source.ts` and `call-state.ts`, with the same 30 s join window and ending behaviour, and verified against them.

## Current versions (checked against docs, pinned in `gradle/libs.versions.toml`)

- **targetSdk 36** (Android 16). Play requires new apps and updates to target API 36 since 31 Aug 2026 ([target-sdk policy](https://developer.android.com/google/play/requirements/target-sdk)). `minSdk` 26 (user's choice; note in requirements). `compileSdk release(37) minorApiLevel 2` as the TWA uses (SDK `android-37.2` is installed).
- **AGP 9.5.3** (as the TWA), **Gradle 9.9.3** wrapper. AGP 9.5 supports up to API 37, needs Gradle ≥9.6 and JDK 17 ([AGP 9.5 release notes](https://developer.android.com/build/releases/gradle-plugin)).
- **Built-in Kotlin** (AGP 9 compiles Kotlin with no `kotlin-android` plugin) ([migrate to built-in Kotlin](https://developer.android.com/build/migrate-to-built-in-kotlin)). The `org.jetbrains.kotlin.plugin.serialization` compiler plugin (Kotlin **2.4.21**) is still applied for kotlinx.serialization. If it proves incompatible with built-in Kotlin, the fallback is `android.builtInKotlin=false` with the classic `kotlin-android` + serialization plugins — labelled a fallback, chosen only if the catalogued path fails `./gradlew`.
- **Compose BOM 2026.11.01** (manages Compose + `ui-test-junit4`), **Material 3 1.5.0**, **material3-window-size-class 1.5.0**, **material3-adaptive 1.3.0**, **activity-compose 1.13.0**, **navigation-compose 2.10.2**, **lifecycle-runtime/viewmodel-compose 2.11.1**, **core-ktx 1.19.1**, **core-splashscreen 1.2.0** (branded splash).
- **DataStore 1.3.0** (storage; see below). **kotlinx-serialization-json 1.13.0**, **kotlinx-coroutines-test 1.11.0**.
- **Robolectric 4.18.1** (minSdk 24, native resources on SDK 36), **Roborazzi 1.80.0**, **JUnit 4.13.2**.

## Architecture

Three layers, no network. (1) A **TypeScript exporter** turns the shared `packages/menu-map` + `packages/protocol` data into static JSON assets. (2) A **pure Kotlin core** (`ReplayEngine` + serializable models) has no Android imports and reproduces the web replay rules. (3) A **Compose UI + a `shortService`** host the core: an app-scoped `CallSession` on the `Application` runs it, `CallViewModel` reads it for the UI, and the foreground service keeps the process alive while a call is live and backgrounded. Storage is a local DataStore. Dependency flow is one-way: UI → core → models; the UI never reimplements the menu map.

## Build and module layout

`apps/android-native` is a Gradle build with a single `:app` module, **Kotlin DSL** (`build.gradle.kts`, `settings.gradle.kts`), not a pnpm workspace package. `applicationId` / `namespace` `site.hammerlimbo.onhold`, `versionCode` **2**, `versionName` **"0.2.0"**, `minSdk` 26, `targetSdk` 36, `compileSdk` `release(37){ minorApiLevel = 2 }`. No Firebase. Built with Android Studio's JDK: `JAVA_HOME="/Applications/Android Studio.app/Contents/jbr/Contents/Home" ./gradlew ...`. SDK from `ANDROID_HOME` or gitignored `local.properties`.

Signing is copied verbatim from `apps/android/app/build.gradle`: read `ONHOLD_SIGNING` or default `~/.config/hammerlimbo/keys/onhold-upload.properties` (`storeFile`, `storePassword`, `keyAlias`, `keyPassword`), values never printed; a release task with a missing file throws `GradleException` naming only the path (Req 1.2, 1.3).

**Verifying the signature (Req 1.4).** `apksigner` works on APKs only; Android's docs say app bundles are signed with `jarsigner` and that `apksigner` cannot sign them ([sign from the command line](https://developer.android.com/build/building-cmdline#sign_manually), [apksigner](https://developer.android.com/tools/apksigner)). So the check has three parts, each reported separately:
1. `jarsigner -verify -verbose -certs` (from the Android Studio JBR) on `app-release.aab` verifies the bundle's own signature and shows its certificate.
2. `./gradlew :app:packageReleaseUniversalApk` builds one universal APK from that bundle, signed by the same release `signingConfig`, so no password goes on a command line. `apksigner verify --verbose --print-certs` (build-tools 36.0.0 under the SDK in `local.properties`; `ANDROID_HOME` is unset on this machine) verifies it and prints the upload certificate's SHA-256, which must match part 1. If AGP 9.5 lacks that task, the fallback is `bundletool build-apks --mode=universal` with the same key ([bundletool](https://developer.android.com/tools/bundletool)). bundletool is not installed, so that fallback needs the user's approval.
3. `aapt2 dump badging` on the universal APK shows `versionCode` 2 and `versionName` "0.2.0".

The change touches only `apps/android-native` and `scripts/export-android-demo.ts`; the Android build stays out of `.github/workflows/ci.yml` (Req 1.6).

## Demo assets exporter — `scripts/export-android-demo.ts`

Repo tooling under `scripts/`. Req 1.6 allows changes only in `apps/android-native` and this one file, so the root `package.json`, the lockfile and `scripts/test/` stay untouched: no root devDependencies, no `pnpm export:android` script, no Vitest file. The exporter imports by relative path, read only: `../packages/protocol/src/index.ts`, `../packages/menu-map/src/index.ts`, `../apps/web/src/calls/call-state.ts` and `./phone-patterns.ts`.

**How it runs:** `node scripts/export-android-demo.ts`, with no tsx or loader, the same way `pnpm check:phones` runs. Node 24 strips types by default. This works because every relative import in those sources carries a `.ts` extension and `tsconfig.base.json` sets `erasableSyntaxOnly`. The one bare import, `@on-hold/menu-map` inside `packages/protocol` and `apps/web`, resolves through that package's own pnpm symlink to `packages/menu-map/src`, a real path outside `node_modules`, where type stripping is allowed. Checked on Node 24.9.0: plain `node` loaded all three modules. `tsc` under the root options accepted them too, so the root `pnpm lint` and `pnpm typecheck`, which already cover `scripts/**/*.ts`, check the exporter.

It folds the recording with the web's own `createCallState` and `reduceCall`. It starts from `emptyTree(DEMO_COMPANY_ID)` and wraps each `RecordingEntry` as a `CallEvent` with a fixed `callId`, a rising `seq` and `at = offsetMs`. It captures `state.view` after each `main` entry, then forks the end-of-main state for `joined` and `missed` and captures the view after each of their entries. Output goes to `apps/android-native/app/src/main/assets/demo/`: `recording.json` (the `Recording`) and `map-views.json` (`{ main, joined, missed }` arrays of `MapView`, index-aligned to the recording).

**Property 1 runs inside the exporter.** Before writing, it rebuilds every view independently as `buildMapView(merge(startTree, toCallPath(prefix))).value`, requires `mapError` to be false, and compares the two with a deep equality check. Any difference exits non-zero and writes nothing.

A guard scans every generated line with `phoneMatchesInLine` from `scripts/phone-patterns.ts` and rejects secret-shaped tokens, failing the export on any match (Req 2.3).

## Data Models

`@Serializable` Kotlin data classes mirror the shared TypeScript types so the exported JSON deserialises directly:

- `CallEventBody`: a sealed class with `@JsonClassDiscriminator("type")` matching the protocol's `type` tag (`call_started`, `menu_heard`, `key_pressed`, `transcript_line`, `on_hold`, `person_detected`, `user_joined`, `call_ended`, `summary`), fields per `packages/protocol/src/events.ts`.
- `RecordingEntry { offsetMs, event }` and `Recording { companyId, main, joined, missed }` per `recording.ts`.
- `MapView`/`MapViewNode`/`MapViewEdge`/`MapViewAction` per `packages/menu-map/src/types.ts` (node `kind`, `active`, `here`, `depth`; edge `status`, `active`).
- `CallScreenState` (UI projection): `status`, `holdSeconds`, `joinSecondsLeft`, latest `TranscriptLine`, current `MapView`.
- `CallRecord { dateIso, companyId, outcome, holdSeconds, path }` and `SavedMenu { companyId, mapView }` for storage.

Assets are parsed once with kotlinx.serialization.

## Components and Interfaces

`ReplayEngine` is a pure state machine (no Android imports) that turns the time-ordered recording into a `CallScreenState` stream, re-implementing `replay-source.ts` + `reduceCall`:

- Dependencies injected: a `Clock` (`() -> Long` ms) and a scheduler built on a coroutine `CoroutineScope` + `delay` (virtual time under `TestScope`). This mirrors the web's injected `clock`/`timers`.
- Delivers each `main` entry at its `offsetMs` from start (Req 3.1). On `person_detected` it opens the 30 s `DEMO_JOIN_WINDOW_SECONDS` window (Req 3.2).
- `join()` within the window chooses `joined`; the window elapsing chooses `missed` (Req 3.3, 3.4). An ending starts only after the last `main` entry is delivered, its offsets counted from that moment (Req 3.5).
- `end()` cancels pending work and emits one `call_ended{status=ended}`, then is finished (Req 3.6). A fresh `start()` replays the same recording (Req 3.7).
- Each delivered event carries the matching exported `MapView` (looked up by branch + index), and `CallScreenState` exposes `status`, `holdSeconds`, `joinSecondsLeft`, latest transcript line and the current `MapView` — the same derivations as `call-state.ts`.

An app-scoped `CallSession`, held by the `Application` on the main-thread scope, hosts the engine, so a call outlives any screen. `CallViewModel` is a thin reader of the session's state; tests drive the engine directly with `runTest` virtual time.

## Background behaviour

Req 6.1 needs the replay to keep running with the screen off. A backgrounded app is quickly **cached** and its background work is stopped ([cached-app enforcement, Android 14](https://developer.android.com/about/versions/14/behavior-changes-all#system-enforces-cached-app-resource-usage)), so a plain app-scoped coroutine is not reliable; WorkManager is for deferrable work, not precise sub-minute UI timing. The demo call is about one minute, so the chosen mechanism is a **`shortService` foreground service** started when a call goes live: it runs ~3 minutes, needs no type-specific permission (only `FOREGROUND_SERVICE`), and cannot be sticky ([foreground service types](https://developer.android.com/develop/background-work/services/fgs/service-types#short-service)). The engine stays in the app-scoped `CallSession`; the service only keeps the process alive while a call is live, and stops when the call ends.

**The timeout covers the demo.** Measured from `FIRST_RECORDING`: the last `main` entry is at 51 s and `person_detected` at 50 s. The latest an ending can start is 80 s (the 30 s window running out), and the longest ending, `joined`, runs 6.5 s more. So a call lasts at most about 87 s, against a `shortService` limit of about 3 minutes that starts at `startForeground()`. The service is started when the user taps the demo card, while the app is visible, because a foreground service can't be started from the background ([restrictions](https://developer.android.com/develop/background-work/services/fgs/restrictions-bg-start)). A return call starts a fresh service, and so a fresh timeout. `ServiceCompat.startForeground` passes `FOREGROUND_SERVICE_TYPE_SHORT_SERVICE` on API 34 and later; below 34 the type doesn't exist and there is no timeout. **`onTimeout`** (API 34+) calls `end()` on the engine, which sends `call_ended{ended}` and so saves the call, then calls `stopSelf()` at once, well inside the few seconds the system allows before an ANR. On Android 13 and lower there is no `onTimeout`, so the service stops itself on `call_ended`, as on every version. The Play Console FGS declaration lists `shortService` with the demo use case ([FGS requirements](https://support.google.com/googleplay/android-developer/answer/13392821)).

On `person_detected` while backgrounded, the service posts a local notification via `NotificationCompat` on its own channel with sound and vibration (Req 6.2). While open, the UI shows the green moment, plays a sound and fires a haptic (Req 6.3). On Android 13+ the app requests `POST_NOTIFICATIONS` before the first demo call; if denied, the replay and in-app green moment still run (Req 6.4, 6.5). **No `INTERNET` permission** is declared — confirmed: nothing in this version makes a network call.

## Screens, navigation, theme

**Navigation Compose** with routes Start, Live call, Saved (menus + past calls), Plans. `WindowSizeClass` (material3-window-size-class) splits compact from a `Wide_Window` (width medium/expanded): on the live-call screen the map stays large and the hold timer, waveform, transcript, "The path so far" and Join move into a side panel (Req 9.1); other screens use wider columns (Req 9.2). Edge-to-edge via `enableEdgeToEdge()` and `WindowInsets` (Req 8.2). The start screen is one tap to the live route, demo card labelled fictional / about a minute / no sign-up, no "Your own call" (Req 4). Plans lists First call free, One call $3.99, 3 calls $9.99, 10 calls $29.99, Plus $8.99/month, each "Coming soon", no pay button (Req 7.3; prices changed 1 Dec 2026). Cobweb Lane is labelled fictional, its agent simulated, and Join as a simulated join with no audio connection, wherever they appear (Req 5.8).

**Theme** from `apps/web/src/styles/tokens.css`: canvas `#1c1e21`, grid `#26292d` (faint 40 dp grid), panels `#212427`/`#2a2d31`/`#33373c`, text `#eceeec`/`#b4b8bd`/`#959aa1`, paper `#f4f5f1`, green `#2fd16a` (live / person answered), amber `#f5a524` (holding), red `#ff7a6b` (ending/errors). Stitched seams drawn in Compose. **Archivo** bundled as `res/font` with its `OFL.txt` licence beside it. If `apps/web/DESIGN.md` exists at build time, follow it.

## Map canvas

The `MapView` nodes are laid out by depth (row = `depth`, options centred under their prompt), matching the web grid layout. Drawn on a Compose `Canvas`. Each motion from Req 5 (dialling rings, node light + option fan-out, key flash/ripple + arrows, hold arrow stream + amber pager ring, green race to the person, settle to a solid line) uses `Animatable`/`InfiniteTransition`. **Reduced motion**: when `Settings.Global.ANIMATOR_DURATION_SCALE == 0` (and/or `AccessibilityManager.isReduceMotionEnabled`-equivalent), every animation renders as a still frame in the same state (Req 8.5). **TalkBack**: each map node gets a `semantics` label (an invisible semantic overlay node per map node) so the whole map is navigable (Req 8.3). **Haptics** via `HapticFeedback`/`Vibrator` on each key press and when a person answers (Req 8.2).

## Storage

**DataStore** (not Room): the data is tiny and non-relational — a map of saved menus keyed by `companyId` (the last `MapView` of each finished call) and an append list of call records (date, company, outcome, hold seconds, path). No queries, joins or migrations justify Room's weight. A Proto-less Preferences/`DataStore<T>` holds kotlinx.serialization JSON; writes are transactional and survive restart (Req 7.1, 7.2). Saving the same `companyId` keeps one menu entry (idempotent).

## Error Handling

- Missing `Upload_Key_File` on a release task: `GradleException` naming only the path (Req 1.3); the key itself is never printed.
- A `MapView` or `Recording` asset that fails to parse throws at startup with the asset name (not its contents), surfacing a packaging mistake rather than drawing a wrong map.
- `person_detected` after the join window, or a `join()` outside the window, is ignored by the engine (mirrors `replay-source.ts`); `end()` after a call has ended is a no-op.
- `POST_NOTIFICATIONS` denial is not an error: the replay and in-app green moment continue (Req 6.5).
- A DataStore read failure (corrupt file) falls back to empty saved state rather than crashing the Saved screen.

## Testing Strategy

JVM unit tests (JUnit4): `ReplayEngine` under `kotlinx-coroutines-test` virtual time; asset parsing; the DataStore round-trip. A cheap unit test checks WCAG AA contrast for the token text/background pairs. **Roborazzi + Robolectric** screenshot tests render the real screen composables in deterministic states (frozen clock, motion still) and write to `apps/android-native/store/` at the three sizes via `@Config(qualifiers=...)` (Req 10): phone 1080×2160 `w540dp-h1080dp-xhdpi`, 7-inch 1224×2176 `w612dp-h1088dp-xhdpi`, 10-inch 1602×2848 `w801dp-h1424dp-xhdpi` (px = dp × 2.0 at xhdpi; the two tablet widths are `Wide_Window`, so they capture the side-panel layout, Req 9). The TypeScript parity (Property 1) and no-phone-number checks run inside the exporter, not in the repo's Vitest, so nothing outside the two allowed paths changes (Req 1.6). A Robolectric test calls the service's `onTimeout` and checks that the call ends, is saved and the service stops. Gate: `./gradlew lint test bundleRelease` finishes with no lint errors or failing tests (Req 1.5), then the three signature checks above. No Android CI (Req 1.6); CI still lints and typechecks the exporter as part of `scripts/`.

## How Impeccable is used (ui-design steering)

1. `/impeccable init` in `apps/android-native` with platform **android**, seeded from `apps/web/PRODUCT.md` and `tokens.css`, writing the project's `PRODUCT.md`/`DESIGN.md`.
2. `/impeccable shape` for each screen (Start, Live call, Saved, Plans) before writing its code.
3. Build the screen with Impeccable.
4. `/impeccable critique` and `/impeccable audit`, then fix what they find.
5. `/impeccable polish` to finish.
At the user's request, only the start screen goes through all of these steps (init, shape, build, critique and audit, and a shortened polish); the live call, Saved and Plans screens are built to match the web and its `apps/web/DESIGN.md`, then get one `/impeccable critique` at phone size.

These are required tasks in `tasks.md`, not optional.

## Real calls (added 1 Dec 2026, Requirements 11 to 15)

- **Network:** OkHttp (`net/ServerApi.kt`) against `https://call.hammerlimbo.site`, with `Origin` set on every request and the socket. A `CookieJar` (`net/CookieStore.kt`) keeps the server's cookies in a file in `noBackupFilesDir`; nothing is logged. The manifest gains `INTERNET`.
- **Sign-in and New call:** `ui/newcall/` (SignInCard, NewCallForm) on the Call tab under the sample sticker. The account number is checked by `core/AccountNumber.kt`, a port of `packages/protocol/src/account-number.ts`, and held only in memory until the start request.
- **Events:** `CallEventBody` gains `call_answered`, `join_window_opened`, `user_took_over` and `handed_back`; `core/LiveEvents.kt` parses socket JSON with the protocol's rules and skips an unknown type. `CallStatus` gains `Connected` and `TakenOver`.
- **One call at a time, either kind:** `call/CallHost.kt` is what the call screens read (state, delivered events, the clock, join, end, the map tracker); `CallSession` (the sample) and `live/LiveCallSession.kt` both implement it, and `call/ActiveCall.kt` on the Application says which is on screen. The live session maps each event's server time onto the session's clock with the skew measured at its first event.
- **The live map:** `map/LivePathView.kt` builds a Map_View of this call's path from the events (Connect to the first menu, the key or words, a Wait into the queue, the person), so `LiveMapTracker` and the canvas draw it as they draw the sample.
- **Listen in:** `live/ListenPlayer.kt` decodes μ-law (`core/Mulaw.kt`) into one `AudioTrack` stream at 8 kHz, started after 500 ms is buffered, so the platform resamples one continuous stream (no clicks at chunk edges).
- **Background:** `CallService` runs as `dataSync` for a real call (`shortService` stays for the sample); a person answering posts the high-importance alert with a full-screen intent when `NotificationManager.canUseFullScreenIntent()` allows it.
- **Saving:** `CallSaver` saves the real call on `call_ended` with its length and hold time, and the record is marked as a real call.

## Honesty and safety

Cobweb Lane is labelled fictional and its agent simulated everywhere; Join is stated as a simulated join with no audio connection. The app bundles no phone numbers and no keys (the exporter's scan enforces this on assets), makes no network calls, and declares no `INTERNET` permission.

## Correctness Properties

*A property is a characteristic that should hold across all valid executions, bridging the spec and machine-checkable guarantees.*

### Property 1: Exported Map_View matches menu-map

For any index `i` into the Recording's `main`, `joined` or `missed` arrays, the exported `MapView` at that index (the web reducer's `state.view`) equals `buildMapView(merge(startTree, toCallPath(eventsUpToAndIncluding(i)))).value` for the same point in the Recording. The exporter checks every index before it writes.

**Validates: Requirements 2.1, 2.2**

### Property 2: Main entries are delivered at their offsets

For any Recording and any `n`, under virtual time the `n`-th `main` entry is delivered at a time equal to its `offsetMs` measured from the start request.

**Validates: Requirements 3.1**

### Property 3: Join-window outcome

For any person-answered Recording and any join delay `d` after `person_detected`: if `d` is within `DEMO_JOIN_WINDOW_SECONDS` the engine plays the `joined` ending, and otherwise it plays the `missed` ending.

**Validates: Requirements 3.2, 3.3, 3.4**

### Property 4: An ending never starts before the last main entry

For any Recording and any join time, the first ending event is delivered no earlier than the last `main` entry.

**Validates: Requirements 3.5**

### Property 5: End terminates the call

For any live moment at which `end()` is called, the engine delivers exactly one `call_ended` with status `ended` and nothing afterward.

**Validates: Requirements 3.6**

### Property 6: Saved state round-trips and is idempotent

For any finished call, saving its menu and record and then reopening the store returns an equal menu and an equal record; saving the same `companyId` menu twice leaves a single menu entry.

**Validates: Requirements 7.1, 7.2**
