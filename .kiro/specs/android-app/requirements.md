# Requirements Document

## Introduction

A native Android app for On Hold, in `apps/android-native`. It replaces the trusted web activity in `apps/android` as an update to the same Play listing (`site.hammerlimbo.onhold`). This version plays the recorded demo call to the fictional Cobweb Lane Power and Light exactly as the web app does, with the live menu map as the hero, and keeps saved menus and past calls on the phone. A live server connection, ringing the user's phone, real in-app audio joining and push are a later version and out of scope.

Joining in this version is simulated: Join selects the recording's `joined` ending. No audio connection is made, and the app says so.

## Glossary

- **App**: the native Android app in `apps/android-native`.
- **Exporter**: the script `scripts/export-android-demo.ts`, which writes the demo assets.
- **Demo_Assets**: JSON files bundled in the App: the Recording from `packages/protocol` and, for each event in it, the Map_View after that event.
- **Recording**: `Recording { companyId, main, joined, missed }` of `RecordingEntry { offsetMs, event }` from `packages/protocol/src/recording.ts`. `main` offsets count from the start; `joined` and `missed` offsets count from the moment the ending starts.
- **Map_View**: the nodes and edges (with `active`, `here`, `kind`, `status`) built by `packages/menu-map/src/map-view.ts`.
- **Replay**: the App's playback of the Recording, following the rules of `apps/web/src/calls/replay-source.ts`.
- **Join_Window**: `DEMO_JOIN_WINDOW_SECONDS` (30 s) after `person_detected`.
- **Menu_Map**: the live drawing of the Map_View on the live-call screen.
- **Wide_Window**: a window whose width class is expanded or medium (7-inch and 10-inch tablets).
- **Reduced_Motion**: the system setting that removes or reduces animations.
- **Release_Bundle**: the signed `.aab` built by `./gradlew bundleRelease`.
- **Upload_Key_File**: the properties file at `ONHOLD_SIGNING`, or by default `~/.config/hammerlimbo/keys/onhold-upload.properties`, holding `storeFile`, `storePassword`, `keyAlias`, `keyPassword`.

## Requirements

### Requirement 1: Build, signing and scope

**User Story:** As the maintainer, I want the native app to ship as an update to the existing listing, so that current installs move to it.

#### Acceptance Criteria

1. THE App SHALL use the application ID `site.hammerlimbo.onhold`, `minSdk` 26, the latest `targetSdk` Google Play requires, Kotlin, Jetpack Compose and Material 3 with the App's own theme, and no Firebase.
2. THE Release_Bundle SHALL be signed with the key named in the Upload_Key_File, read the same way `apps/android` reads it.
3. IF the Upload_Key_File is missing, THEN THE release build SHALL fail with a message naming only the file's path.
4. THE Release_Bundle for this version SHALL have `versionCode` 2 and `versionName` "0.2.0"; `jarsigner` SHALL verify the bundle's signature, and `apksigner` SHALL verify a universal APK built from the bundle with the same upload key and show the same certificate.
5. WHEN `./gradlew lint test bundleRelease` runs in `apps/android-native`, THE build SHALL finish with no lint errors and no failing tests.
6. THE change SHALL touch only `apps/android-native` and `scripts/export-android-demo.ts`, and the Android build SHALL stay out of CI.

### Requirement 2: Demo assets

**User Story:** As the maintainer, I want the app to play the same recorded call as the web, so that there is one source of truth and no Kotlin port of the menu map.

#### Acceptance Criteria

1. WHEN the Exporter runs, THE Exporter SHALL write the Recording and the Map_View after each event as Demo_Assets in `apps/android-native`.
2. THE Map_View in each Demo_Asset SHALL equal the Map_View that `packages/menu-map` builds for the same point in the Recording.
3. THE Demo_Assets SHALL contain no phone number and no key.

### Requirement 3: Replay

**User Story:** As a user, I want the demo call to play out on my phone as it would live, so that I see what On Hold does.

#### Acceptance Criteria

1. WHEN the user starts the demo call, THE App SHALL deliver each `main` entry at its `offsetMs` from the start.
2. WHEN `person_detected` is delivered, THE App SHALL start the Join_Window.
3. WHEN the user taps Join within the Join_Window, THE App SHALL play the `joined` ending.
4. IF the Join_Window passes without Join, THEN THE App SHALL play the `missed` ending.
5. THE App SHALL start delivering an ending only after the last `main` entry has been delivered, with ending offsets counted from the moment the ending starts.
6. WHEN the user taps End, THE App SHALL deliver `call_ended` with status `ended`.
7. WHEN the user starts a return call, THE App SHALL replay the same Recording.

### Requirement 4: Start screen

**User Story:** As a first-time user or judge, I want to start the demo in one tap, so that I reach a live call in under a minute with no instructions.

#### Acceptance Criteria

1. THE start screen SHALL show "Companies put a robot between you and their people. On Hold hands you the person.", an animated preview of a menu map drawing itself, and a "Call Cobweb Lane" card stating that the company is fictional, the call takes about a minute and no sign-up is needed.
2. WHEN a first-time user opens the App, THE App SHALL let the user reach the live-call screen of the demo call within 60 seconds with one tap on the demo card.
3. THE start screen SHALL omit any "Your own call" entry in this version.

### Requirement 5: Live-call screen and the Menu_Map

**User Story:** As a user, I want to watch the menu map draw itself while the call works, so that I see the robot being handled for me.

#### Acceptance Criteria

1. THE live-call screen SHALL show the Menu_Map as its largest element, drawn from the current Map_View, with the hold timer, a waveform, transcript lines, "The path so far" and Join.
2. WHEN `call_started` is delivered, THE Menu_Map SHALL pulse dialling rings from the start node.
3. WHEN `menu_heard` is delivered, THE Menu_Map SHALL light the current node and fan out its options.
4. WHEN `key_pressed` is delivered, THE Menu_Map SHALL flash the key circle, ripple it and move arrows down the chosen line to the next node.
5. WHILE the call is on hold, THE Menu_Map SHALL run a steady arrow stream along the whole path, and THE live-call screen SHALL show the waveform beside the hold timer and an amber turning pager ring.
6. WHEN `person_detected` is delivered, THE Menu_Map SHALL turn the flow green and race it to the person node, and THE live-call screen SHALL show a green moment with a large Join button.
7. WHEN `call_ended` is delivered, THE Menu_Map SHALL settle the path into a solid lit line.
8. THE App SHALL label Cobweb Lane Power and Light as fictional and its agent as simulated wherever either appears, and SHALL state that Join in this version is a simulated join with no audio connection.

### Requirement 6: Person answers while the App is in the background

**User Story:** As a user, I want to know the moment a person answers even with my screen off, so that I can put my phone down.

#### Acceptance Criteria

1. WHILE the App is in the background or the screen is off, THE Replay SHALL keep running.
2. WHEN `person_detected` is delivered while the App is in the background or the screen is off, THE App SHALL post a local notification with sound and vibration on its own notification channel.
3. WHEN `person_detected` is delivered while the App is open, THE App SHALL show the green moment, play a sound and give a haptic.
4. WHERE the device runs Android 13 or later, THE App SHALL ask for the notification permission before the first demo call.
5. IF the notification permission is denied, THEN THE App SHALL still play the Replay and show the in-app green moment.

### Requirement 7: Saved menus, past calls and plans

**User Story:** As a user, I want to see menus I've saved and calls I've made, and what calls will cost, so that I know what On Hold keeps and charges.

#### Acceptance Criteria

1. WHEN a demo call ends, THE App SHALL store its menu and a call record on the phone.
2. THE saved screen SHALL list the stored menus and past calls, and SHALL keep them after the App restarts.
3. THE plans screen SHALL show First call free, One call $3.99, 3 calls $9.99, 10 calls $29.99 and Plus $8.99 a month, each marked "Coming soon", with no payment button. (1 Dec 2026: prices changed by the owner's decision, from One call $2.99, 5 calls $9.99 and Plus $5.99, to the ones in `docs/business-model.md`, which a call's measured costs support.)

### Requirement 8: Look, feel and accessibility

**User Story:** As a user, including one using TalkBack or reduced motion, I want the app to feel native and readable, so that I can follow the call.

#### Acceptance Criteria

1. THE App SHALL use a near-black graphite canvas with a faint grid, green #2fd16a for live and "a person answered", amber #f5a524 for holding, stitched seams, and the bundled Archivo font under the OFL.
2. THE App SHALL draw edge to edge and give a haptic on each key press and when a person answers.
3. THE App SHALL give every control and every Menu_Map node a TalkBack label.
4. THE App SHALL meet WCAG AA contrast for all text.
5. WHILE Reduced_Motion is on, THE App SHALL show a still version of every animation with the same state.

### Requirement 9: Tablet layout

**User Story:** As a tablet user, I want a layout that uses the wide screen, so that the map has room.

#### Acceptance Criteria

1. WHILE the window is a Wide_Window, THE live-call screen SHALL show the Menu_Map large with the hold timer, waveform, transcript, "The path so far" and Join in a side panel.
2. WHILE the window is a Wide_Window, THE start, saved and plans screens SHALL use wider columns.

### Requirement 10: Store screenshots

**User Story:** As the maintainer, I want store screenshots made by a test, so that they match the app and can be remade.

#### Acceptance Criteria

1. WHEN the screenshot tests run, THE App's Roborazzi tests SHALL write screenshots to `apps/android-native/store/` at 1080×2160 (phone), 1224×2176 (7-inch tablet) and 1602×2848 (10-inch tablet).
2. THE tablet screenshots SHALL show the Wide_Window layout of Requirement 9.

## Notes

- `minSdk` 26 drops devices on API 24–25 that the trusted web activity (`minSdk` 24) supported. The user chose 26.
- Out of scope for this version: the server's app WebSocket, "Your own call", ringing the user's phone, real in-app joining and push.
