---
version: 1
slug: "ammerlimbo-onhold-ui-start-startscreen-kt-83d028a0"
primary_target: "app/src/main/kotlin/site/hammerlimbo/onhold/ui/start/StartScreen.kt"
related_targets: ["app/src/main/kotlin/site/hammerlimbo/onhold/ui/start/MapPreview.kt"]
---

# Start screen: shape brief

Surface: the Start destination of the native Android app (`ui/start/StartScreen.kt`, with `MapPreview.kt`). Shaped with `/impeccable shape` for `android-app` task 3.1 (Requirements 4.1, 4.2, 4.3, 9.2; also 5.8, 6.4, 6.5, 8.3, 8.5). It inherits the established world in `DESIGN.md` ("The lab at night"). No concept roll ran: the content, the world and the wide-window arrangement are pinned by the spec and DESIGN.md, so this is a precisely specified surface inside an established world.

Answers were taken from the spec, the steering files, PRODUCT.md and DESIGN.md, not from a live interview (the task was delegated with that instruction). Choices that go beyond those sources are marked **(decided here)**.

## 1. Job and audience

- **Who arrives:** a hackathon judge or a curious first-time user who has just installed the app from Play and opened it, with no instructions. Often one-handed. Returning users come back here after a call to start another one or to reach Saved and Plans.
- **Mode:** Persuade, inside Material 3 structure. The screen must make one idea land and get one tap. Native conventions (navigation bar or rail, system Back, insets, 48 dp targets) are not negotiable; expression lives in the bench, the type and the preview.

## 2. Outcome and proof

- **Primary action:** one tap on the "Call Cobweb Lane" card starts the replay and opens the live call. A first-time user is on the live-call screen within 60 s of opening the app (Req 4.2); the target is under 5 s, since nothing stands between them but the card and, on Android 13+, one system dialog.
- **Proof, not claim:** the preview is the recorded demo call itself, drawing its real map (the exported `main` views), so the visitor sees the mechanism before tapping. No testimonials, numbers or claims; none exist.
- **Product truth to carry:** the headline, verbatim: "Companies put a robot between you and their people." then, in Live Wire Green, "On Hold hands you the person." Cobweb Lane Power and Light is fictional and its agent simulated; the demo is recorded, takes about a minute and needs no sign-up.

## 3. Selected direction

- **Thesis: the map wires itself on the bench you're looking at.** The preview is not a picture in a box. It has no frame, card or border: its nodes and wire are drawn straight onto the same graphite bench and 40 dp grid the whole screen sits on, between the headline and the card. It refuses the category default of a hero image in a rounded card above a CTA. The headline states the problem and the turn; the map below it shows the turn happening; the green card is where you make it happen to you.
- **Sequence (phone):** brand row, headline, the map drawing itself, the docked demo card, the navigation bar. The eye goes headline, then movement, then the one green thing on screen.
- **Focal moment:** the preview reaching its person node: the wire turns green and races down, and the caption reads "A person answered", directly above the green "Call Cobweb Lane" slab. Green above, green below: the outcome, then the way to get it.
- **Implementation consequence:** `MapPreview` draws with the same `MapLayout` and the same map drawing code the live call will use (task 4.2), at a smaller scale, with no surface behind it. The demo card is the only raised surface on the screen.

## 4. Scope and boundaries

- **In:** the Start destination on compact and wide windows; the brand row; the headline; the preview with its caption and pause control; the demo card in its three states (ready, starting, call live); the Android 13+ notification-permission moment on tap; the Start/Saved/Plans navigation (bar on phones, rail on wide windows). Production fidelity.
- **Untouched:** the replay engine, `CallSession` and its rules; Saved, Plans and the live-call screen (their own shape tasks); DESIGN.md tokens.
- **Anti-goals:**
  - No "Your own call", no company list, no number field, no reason field, no sign-up (Req 4.3). The web's "Why you're calling" field is dropped: the recording is fixed, so a reason would be a fake input.
  - No "How it works" steps, no lede paragraph, no feature list. The preview does that job, and no claim is added beyond the spec's copy.
  - No onboarding carousel, no rationale screen before the permission dialog, no extra tap between the card and the live call.
  - No Halloween costume in the chrome. No other company's name or logo.
  - Nothing glows at rest; nothing loops forever.

## 5. States and ranges

- **Demo card states:**
  - *Ready* (default, and again after any call ends, since a return call replays the same recording, Req 3.7): "Call Cobweb Lane".
  - *Starting*: from tap until the live route opens; the card ignores further taps so one tap never starts two replays. No spinner: the replay starts at once, so this lasts one frame unless the permission dialog is up.
  - *Call live*: if the user comes back to Start while a replay runs (via navigation or Back, whichever the live-call shape decides), the card reads "Back to your call" with a steady (not pulsing) green light, and opens the live route without restarting. **(decided here, following the web's behaviour)**
- **Preview states:** opening frame, playing, paused, finished (resting), and still (reduced motion). It never shows an empty map: the first run opens on the main menu already heard, as on the web.
- **Permission states (Android 13+ only):** not yet asked, granted, denied once, denied for good (the system will not show the dialog again). Android 12 and lower: none.
- **Content ranges:** the copy is fixed and English only. What varies is the system font scale (1.0 to 2.0) and the window: phones from 360 × 640 dp to large phones, landscape phones (compact height), 7-inch portrait (about 612 dp wide), 10-inch portrait (about 801 dp wide) and tablets in landscape (expanded width).

## 6. Interaction and layout

### Brand row
- "On Hold" set in the Title role at the top start, below the status-bar inset. No logo artwork, no actions, no overflow menu. It is a heading for TalkBack.

### Headline
- Display role, Archivo 880, tight tracking. First sentence in primary text, second sentence in Live Wire Green on its own line. On a compact window about 34 to 40 sp, stepped down on short phones so the card stays on screen **(decided here: DESIGN.md's 40 sp is provisional)**; about 56 sp on a wide window. One TalkBack heading reading both sentences.

### Preview
- **Playback:** the seven map-changing beats of the recording's `main` views, the same ones and the same compressed timing as the web preview (dial, menu, press 2, menu, press 1, hold, person answered, over about 15 s, holding the finished map until 20 s). The map motion is DESIGN.md's grammar unchanged: dialling rings, a node lighting with its options fanning in, the key badge flash, ripple and arrows, the amber hold stream with the pager ring, the green race to the person.
- **No endless loop (decided here):** DESIGN.md says nothing loops forever on the start screen, while the task says the preview cycles. Resolution: it plays three runs per visit (about one minute), then rests on the finished map, still, with no glow. A visit restarts when the Start destination is resumed again (returning from another destination, from a call, or from the background). Playback stops whenever the screen is not resumed.
- **Pause:** while playing, a 48 dp icon button at the end of the caption pauses and resumes (WCAG 2.2.2, moving content longer than 5 s). When resting, the same button replays from the start ("Play the preview again"). TalkBack labels: "Pause the preview", "Play the preview", "Play the preview again".
- **Caption** (under the map, on the bench): a status line with a small light in the matching signal colour, using the web's status words: "Dialling", "In the menu, pressing keys" (or "Pressed 1", "Pressed 2" during a key press), "Hold music, listening for a person", "A person answered". Below it, in tertiary text: "The recorded demo call to Cobweb Lane (fictional), sped up." The status line is not a live region: it must not chatter in TalkBack.
- **Reduced motion:** the finished map, still, with the lit path and arrowheads and no arrows; caption "A person answered"; no pause button (Req 8.5).
- **TalkBack:** the map itself is one image node with the description "Preview of a menu map: the demo call presses 2, then 1, waits on hold, and reaches a person." (The code builds the key order from the recording.) Its nodes are not individually focusable here; they are on the live call (Req 8.3 is met by that description plus labelled controls).
- **Size:** on a phone the preview takes whatever height is left between the headline and the docked card, at least about 200 dp and at most about 360 dp; the map fits its width and centres in that height. If less than the minimum is left (short phone or large font), the headline and preview scroll together above the docked card.

### Demo card
- **One target:** the whole card is a single clickable surface with merged semantics, so it is one tap and one TalkBack stop. Its head is the green slab (Live Wire Green, ink text, Join-weight label) reading "Call Cobweb Lane" with the call arrow at the end; under it, on a panel surface, "Cobweb Lane Power and Light" with an outlined FICTIONAL tag, then the facts line "Recorded demo · Simulated agent · About a minute · No sign-up" in secondary text, with SIMULATED shown as a tag beside "agent". The slab is at least 64 dp tall; the card is 20 dp rounded.
- **TalkBack label:** "Call Cobweb Lane. Cobweb Lane Power and Light, fictional company. Recorded demo with a simulated agent. About a minute. No sign-up." Role: button. In the live state: "Back to your call with Cobweb Lane, fictional company."
- **Glow:** the green edge is a static soft shadow, never animated **(decided here)**. Under the Glow Means Live Rule this is the one lit element at rest, because it is the action; nothing on it pulses.
- **Placement on a phone (decided here):** docked at the bottom, above the navigation bar, separated from the content above by a horizontal seam, so the action is visible on first open on every phone without scrolling. If the font scale makes the card taller than about 40% of the window, it undocks and scrolls with the rest, so it can never crowd out the screen.
- **Press feedback:** Material ripple on the card. No haptic on this tap; haptics are kept for key presses and a person answering.

### Notification permission (Android 13+, Req 6.4, 6.5)
- **Where:** on the first tap of the demo card when the permission has never been asked. The tap shows the system dialog; when the dialog closes, whatever the answer, the replay starts and the live route opens. The tap still counts as the one tap: the user doesn't have to tap the card again. **(decided here)**
- **Before the tap:** one quiet line under the card's facts, only while the permission has never been asked: "We'll ask to notify you when a person answers, so you can lock your phone." No pre-prompt screen.
- **Denied:** the call proceeds exactly as if granted; the replay and the in-app green moment run (Req 6.5). The line under the facts becomes "Notifications are off. Keep On Hold open to see the person answer." with a text button "Turn on" that opens the app's notification settings. The app never shows the system dialog again after a second denial, and never blocks the call on it.
- **Granted, or Android 12 and lower:** no line at all.
- The foreground service is started after the dialog closes, while the activity is visible again, so the start-from-foreground rule holds (task 4.5).

### Navigation
- **Destinations:** Call (this screen), Saved, Plans. Labels always shown. Icons are the app's own vector drawables in a line style (a handset, a stack of map cards, a price tag); no icon library is added. The selected indicator is panel-3 with primary text (DESIGN.md's Material mapping), never amber or green.
- **Phone:** Material `NavigationBar` at the bottom, below the docked card, on the bench with a seam above it.
- **Wide window:** Material `NavigationRail` at the start edge with a vertical seam, and no bottom bar.
- **Back:** system Back on Start leaves the app (standard root behaviour). Back from Saved or Plans returns to Start. Predictive Back is honoured.
- The live call is a full-screen route above these destinations, without the bar or rail.

### Wide window (Req 9.2)
- **Two columns when the width class is expanded or the height class is compact** (10-inch and 7-inch tablets in landscape, phones in landscape): the start column holds the brand row, the headline and the demo card, vertically centred; the end column holds the preview, large, filling its height. Columns are about 5 : 7, divided by space, not a seam (the preview has no frame, so the bench simply continues).
- **A single wide column when the width class is medium and the height is not compact** (7-inch portrait at about 612 dp and 10-inch portrait at about 801 dp, the two tablet screenshot sizes): headline, preview and card stacked in a centred column up to about 600 dp wide, the preview much taller (up to about 560 dp), the card not docked because the height allows it all on one screen. **(decided here; see open decision 1)**
- Side padding 24 to 32 dp; the bench grid runs edge to edge under the rail and the system bars.

### Transitions
- Into the live call: Material shared-axis (forward), as DESIGN.md says. Between Call, Saved and Plans: fade-through. Under reduced motion: an instant cut.
- Nothing on Start re-animates when the window resizes or the font scale changes; the preview continues from its current beat.

## 7. Constraints and open decisions

- **Platform:** Compose and Material 3 with the static dark scheme; `WindowSizeClass` for both axes; `enableEdgeToEdge()` with `WindowInsets.safeDrawing`; all type in sp; every target at least 48 dp with 8 dp between; `rememberReducedMotion()` read once.
- **Accessibility:** WCAG AA for all text (the facts line uses text-2 on panel; the tertiary caption uses text-3 on the canvas, never on panel-3). The honest tags are part of each TalkBack label (Honest Tag Rule).
- **Reuse:** `MapLayout` and the map drawing are shared with the live call (task 4.2); `benchGrid` and `stitchedSeam` from `ui/theme/Bench.kt`; the card's tag is the same component Saved and Plans will use.
- **Grid:** the Bench Everywhere Rule stands: the grid runs on this whole screen, as Req 8.1 and DESIGN.md pin it. Impeccable's design hook reports a web rule that keeps grid overlays to map and canvas surfaces; on this screen the whole bench is the map's surface, and the pinned brief wins.
- **Open decision 1 (needs the user's nod, not blocking the build):** DESIGN.md's Layout section says the wide-window start puts "headline and demo card beside the preview". Both tablet screenshot sizes are medium width in portrait, where two columns would leave about 230 dp per column, too narrow for a 56 sp headline. This brief uses a single wide column there and two columns only on expanded width or compact height. If the user agrees, DESIGN.md's line is updated when `/impeccable document` runs; if not, the builder uses two columns at all wide sizes with the headline stepped down to fit.
- **Open decision 2:** the live-call screen's shape decides what system Back does during a call. This screen only has to show the "Back to your call" state whenever a replay is live.
- **Not the builder's to invent:** any copy beyond what this brief lists; any new dependency (icon library, animation library); any lede, steps or claims.
