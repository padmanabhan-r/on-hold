---
name: On Hold for Android
description: The call made visible, on a phone. A phone menu wires itself up on a dark bench while the assistant waits on hold for you.
---

<!-- SEED: established with the user before implementation; re-run /impeccable document once there's code to capture the actual tokens and components. -->

# Design System: On Hold for Android

## Overview

**Creative North Star: "The lab at night"**

The world is pinned by the user and already shipped on the web (`apps/web/DESIGN.md`, `apps/web/src/styles/tokens.css`). This app inherits it and renders it natively: the same graphite bench, paper cards, stitched seams and three signal colours, built from Material 3 structure, Compose drawing and Compose motion rather than copied from the web page. Where the web and Android disagree on a convention (touch-target size, units, navigation, Back, reduced motion), Android's convention wins and the look stays.

The call is a live circuit you can watch. Every screen sits on one graphite bench ruled with a faint 40 dp grid, drawn edge to edge under the status and navigation bars. The company's phone menu wires itself up on it: lit paper cards for the path taken, dark cards for options heard but not taken, and a lit wire between them that carries the signal. Panels are divided by stitched seams, a dashed line crossed by short diagonal sutures. The stitches are the one Frankenstein nod in the chrome; the Halloween content belongs to the fictional demo helpline.

The phone is glanced at, or put down. On hold the map leads, the timer is huge and paper-white, and amber arrows stream slowly down the wire. When a person answers, green floods the bottom of the screen, the phone gives a confirming haptic and a sound, and Join becomes the largest control on screen by far. With the screen off, the same moment arrives as a notification with sound and vibration.

**Motion grammar.** Motion is Compose-native: `Animatable` for one-shot moments, `rememberInfiniteTransition` for loops, `animateFloatAsState` for state changes, all drawn on a `Canvas` and animating only transforms, alpha and path progress. The house easing is `CubicBezierEasing(0.16f, 1f, 0.3f, 1f)`, at 160 ms for controls and 400 ms for the map frame. Screen changes use Material motion (fade-through between destinations, shared-axis into the live call) and honour predictive Back.

**The signature: the signal on the wire.** Small amber chevrons, 30 dp apart, travel along the lit path line and fade in and out at its ends. Their speed tells the moment: 64 dp/s on the newest line after each key press; a steady 34 dp/s down the whole path on hold, with the pager ring's twelve amber lights chasing round the current node every 3.2 s; green at 120 dp/s with every pager light flashing when a person answers; a calm green 40 dp/s once joined; nothing moving once the call has ended, with the path settled into a solid lit line. Each key press flashes its badge amber and sends one ripple outward, with a `KeyboardTap` haptic. Dialling pulses two amber rings from the start node. A node lights once when the call reaches it, and its options fan in one after another. Nothing re-animates when the map refits or the timer ticks.

**Still frames.** When the system animator duration scale is 0 (the "Remove animations" accessibility setting), every loop and one-shot shows a designed still frame of the same state, read once through a `rememberReducedMotion()` helper. The arrows are not drawn; the lit line and its arrowhead show direction. The pager ring is a fixed pattern (one bright light, a short fading tail, the rest at 22%). Dialling is one ring at 60%. The waveform stands still. Nodes, lines and options appear without drawing. The start screen's preview shows its finished map. The opening splash shows its final frame for a moment. Haptics and sounds still fire: they are information, not motion.

**The opening splash.** The web's splash, drawn in Compose with the same beats and timing: 2.8 s in all, never more than 3 s. The system's splash (the still launcher icon on graphite) fades in 160 ms into the scene on the same bench: a line from your phone to their robot, On Hold's green-eyed robot popping in, key ticks 2 then 1 lighting their keypad, the amber ring turning once, then the line racing green to a person in a headset and the wordmark settling, before a 300 ms fade onto the start screen beneath. Every launch except one from a call notification; never looped; a tap skips it; no captions and no sound, one sentence for TalkBack. Its clock is its own frame time, so a slower system animation scale never stretches it.

**Key Characteristics:**
- Dark only: graphite canvas with a faint 40 dp grid on every screen, edge to edge.
- Lit paper cards for the path taken; dark cards and dashed outlines for the rest.
- Stitched seams divide panels and bands.
- Three signal colours with fixed meanings: green live and answered, amber working and holding, red ending and errors.
- One heavy, tight sans, Archivo, with tabular figures.
- The signal on the wire, in Compose, with a designed still frame for every motion.
- Haptics on each key press and when a person answers.

## Colors

A graphite bench with paper cards, lit by three signal colours that each mean one thing. The values are the web's tokens, unchanged; contrast figures are the web's measurements against the canvas and are re-checked by the app's contrast unit test.

### Primary
- **Live Wire Green** (`#2fd16a`): live and "a person answered". The demo call slab, the join panel's fill, the answered node's ring, the wire and arrows once a person answers, the notification accent. 8.3:1 on the canvas; ink on it is 8.3:1, and secondary text on it uses **Deep Circuit Green** (`#123f24`, 5.9:1). Translucent forms: soft (16%), glow (38%), edge (55%).

### Secondary
- **Holding Amber** (`#f5a524`): working and waiting. The dialling rings, key-press flash and ripple, the arrows in the menu and on hold, the pager ring, the hold waveform, the chosen option among the stubs, and the "Fictional", "Simulated" and "Coming soon" tags. 8.2:1 on the canvas. Translucent forms: soft (16%), glow (55%).

### Tertiary
- **Signal Red** (`#ff7a6b`): error text and the End confirmation's edge. 6.6:1 on the canvas.
- **Deep Red** (`#c43f31`, pressed `#a8352a`): the fill of the one destructive button, with white text at 5.1:1.

### Neutral
- **Graphite Bench** (`#1c1e21`): the window background, the map's background, the status and navigation bar scrim.
- **Bench Grid** (`#26292d`): the 1 dp lines of the 40 dp grid (20 dp inside saved-menu miniatures).
- **Panel ladder** (`#212427`, `#2a2d31`, `#33373c`): raised surfaces in three tonal steps, for cards, chips and dark map nodes, and the call-start node and disabled fills.
  - **Disabled controls** use text-3 on panel-3. That pair is 4.23:1, below AA, and is exempt under WCAG 1.4.3 only because the control is disabled. text-3 is never used on panel-3 for anything enabled or readable.
- **Line ladder** (`#3d4147`, `#50555c`, seam suture `#5a5f66`, `#6c7178`): hairlines and the seam's dashes; decorative outlines; the suture; and, at 3.4:1, any boundary a person must find (map lines not taken, field edges).
- **Text ladder** (`#eceeec` 14.3:1, `#b4b8bd` 8.4:1, `#959aa1` 5.9:1 on the canvas): primary, secondary and tertiary text.
- **Lit Paper** (`#f4f5f1`) and **Ink** (`#1c1e21`, `#474b51`): map nodes on the path and the primary button; text on paper and on green.

### Mapping to Material 3
The app uses one static dark `ColorScheme`, with no light scheme and no Dynamic Color: wallpaper-derived colour would break the fixed meanings of green and amber. Material roles carry only the neutral world:
- `background`, `surface`: canvas. `surfaceContainerLow`, `surfaceContainer`, `surfaceContainerHigh`: the panel ladder. `onSurface`, `onSurfaceVariant`: text and text-2.
- `primary`, `onPrimary`: paper and ink (the primary button is lit paper, as on the web).
- `secondaryContainer`, `onSecondaryContainer`: panel-3 and text, so no Material component turns amber by accident. The navigation bar and rail draw their selected pill in line-3 (3.4:1 on the bench), so the tab you are on can be found.
- `outline`: line-3. `outlineVariant`: line.
- `error`: red. `errorContainer`, `onErrorContainer`: deep red and white.
- Green, amber and their translucent forms live in an `OnHoldSignals` `CompositionLocal`, used only by On Hold's own components, never fed into a Material role.

### Named Rules
**The Three Signals Rule.** Green, amber and red each mean one thing. Green is live and answered, amber is working and holding, red is ending and errors. No signal colour is used for decoration.

**The Paper Is the Path Rule.** A map card is lit paper only when the call went through it. Everything not taken stays dark or dashed.

**The Visible Boundary Rule.** Anything a person must find uses `#6c7178` or stronger. Lighter lines are decoration only.

## Typography

**Display Font:** Archivo, variable (with the system sans as fallback)
**Body Font:** Archivo, same family

**Character:** One grotesque doing everything, bundled in `res/font` with its `OFL.txt`. Very heavy (850 to 900) and tightly tracked at display sizes through `FontVariation.weight`, plain and open at body sizes. Tabular figures (`fontFeatureSettings = "tnum"`) on every style, so the hold timer never changes width.

### Hierarchy
All sizes in sp, so type follows the system font size. Sizes map to Material 3 roles; the timer, join title and map-node text are On Hold's own roles. Exact steps are provisional until the first build.
- **Display** (880, about 40 sp on a phone and 56 sp on a wide window, tight leading, -0.04 em): the start screen headline only. Its second sentence is green.
- **Timer** (880, 72 sp on a phone, 104 sp on a wide window, 60 sp on short phones, -0.045 em): the hold time. Paper-white while hold music plays; smaller and in text-3 before the hold starts, so the map leads.
- **Join title** (900, about 36 sp): "A person answered" on the green panel. Join itself is 900 at about 32 sp.
- **Headline** (850, about 32 sp): screen titles on Saved and Plans.
- **Title** (850, about 20 sp, -0.02 em): plan names, company names, card titles.
- **Body** (400, 15 sp, 1.45 line height; 17 sp for ledes): running copy and transcript lines.
- **Label** (750, 16 sp for controls; 13 sp uppercase at 0.06 em for section labels; 11 sp uppercase at 0.08 em for tags).
- **Map node** (650, 12 sp, two lines at most; outcome words 850 at 13 sp uppercase; key badges 800 at 12 sp): text measured with `TextMeasurer` and drawn on the map canvas.

### Named Rules
**The Steady Digits Rule.** Tabular figures stay on everywhere. A counting timer never shifts its width.

**The Honest Tag Rule.** Anything fictional, simulated or not yet available carries an outlined uppercase tag next to its name, wherever the name appears, and the tag is part of its TalkBack label.

## Layout

Phone first. Spacing follows a fixed scale of 4, 8, 12, 16, 24, 32, 48 and 72 dp; 48 and 72 only separate major bands. Every touch target is at least 48 dp, with 8 dp between targets. Side padding is 16 dp on a phone and 24 to 32 dp on a wide window.

**Edge to edge.** `enableEdgeToEdge()`; the bench and its grid run under the status bar, navigation bar and display cutout, and content is padded with `WindowInsets.safeDrawing`. Status bar icons are light.

**Window sizes.** `WindowSizeClass` splits compact width from a wide window (medium or expanded width, 7-inch and 10-inch tablets).
- **Live call, compact:** one screen, never scrolled as a whole. The map takes the most height; the hold timer and waveform, the transcript and "The path so far" sit below it, and Join or End sit in a bottom band. While a person is answering, the map gives up height so the green panel and Join fit.
- **Live call, wide window:** the map fills the main area; the timer, waveform, transcript, path and Join move into a side panel behind a vertical seam. The panel's width is provisional (about 40% of the window, between roughly 264 and 380 dp) and is settled in `/impeccable shape`.
- **The tabs, wide window:** wider columns (start: headline and demo card beside the preview; Saved menus, Past calls and Plans: two columns of cards, a lone saved menu across both with its map beside its words; a past call's words beside its map).

**Navigation.** Four tabs, as the web app's shell: Call, Saved menus, Past calls (a list, then one call's details) and Plans, on a Material `NavigationBar` on compact width and a `NavigationRail` on a wide window; tab labels stay on one line at any font size. The live call is a full-screen route above them with no navigation bar. Fade-through between tabs, shared axis into a past call's details and into the live call, both played by predictive Back as the gesture moves. Tapping the tab you are in returns to its root. System Back always works. The status bar has a bench-coloured scrim, so what scrolls under it fades out beneath its icons.

### Named Rules
**The Map Leads Rule.** On the live call the map gets the most room. Other panels give up space first, except while a person is answering, when Join gets the room it needs.

**The Bench Everywhere Rule.** The 40 dp grid runs on every screen, under the system bars too. It is the world's surface, not a map-only effect.

## Elevation & Depth

Depth is tonal: the panel ladder raises surfaces in three steps above the canvas (matching Material's surface-container levels), and seams separate rather than shadows. Shadows appear only where something is lit or meant to be pressed: lit paper cards on the map, the green demo slab and Join. Glow is reserved for signals: the demo card's green edge, the current node's amber or green ring, the answered map frame.

### Named Rules
**The Glow Means Live Rule.** Only green and amber glow, and only on the element that is live right now. Nothing glows at rest, and no glow loops forever on the start screen.

## Shapes

Gently rounded and consistent, as on the web: 4 dp for tags, 8 dp for small controls, 10 dp for buttons and prompt nodes, 14 dp for cards and the demo slab, 16 dp for the map frame, 18 dp for Join and 20 dp for the demo card; chips are full pills. Outcome nodes are circles and the call-start node is a rounded lozenge. Hairlines are 1 dp for structure and 1.5 dp for anything interactive or on the map. Map lines are smooth steps with 10 dp bends; superseded branches are dashed.

The seam is the recurring silhouette: a 22 × 14 dp tile of a dashed line (4 on, 3 off) crossed by one short diagonal suture with round caps, repeated along the edge of a band, drawn with a `Modifier` on the Canvas. A vertical version divides columns.

### Named Rules
**The Stitch, Not the Rule Rule.** Bands and panels are divided by a seam. Plain hairlines are kept for rows inside a list.

## Do's and Don'ts

### Do:
- **Do** set every screen on the graphite canvas with its 40 dp grid, edge to edge, and raise surfaces only through the panel ladder.
- **Do** keep green for live and answered, amber for working and holding, red for ending and errors, and keep them out of Material's colour roles.
- **Do** light a map card in paper only when the call went through it.
- **Do** keep the map the largest thing on the live call, and make Join the largest control by far when a person answers.
- **Do** use Material 3 components, navigation and system Back, themed through the colour scheme, type scale and shapes.
- **Do** give a `KeyboardTap` haptic on each key press and a `Confirm` haptic when a person answers.
- **Do** give every motion a still frame that reads on its own when the system removes animations.
- **Do** give every control and every map node a TalkBack label, announce "A person answered" at once, and keep text at WCAG AA or better.
- **Do** put an outlined uppercase tag beside anything fictional, simulated or not yet available.

### Don't:
- **Don't** use Dynamic Color or a light scheme; the signal colours must keep their meaning.
- **Don't** let anything glow at rest or loop forever on the start screen.
- **Don't** port the web's controls literally (44 px targets, hover states, a top text-link bar); use Android's equivalents.
- **Don't** show any other company's logo; companies appear as plain text.
- **Don't** dress the app chrome in Halloween costume; spooky content belongs to the fictional demo helpline.
- **Don't** re-animate a node, line or option that has already drawn when the map refits or the timer ticks.
- **Don't** size type in dp or px; use sp.

## How Impeccable was used

- `/impeccable init` with platform android, seeded from `apps/web/PRODUCT.md`, `apps/web/DESIGN.md` and `apps/web/src/styles/tokens.css`. It wrote `PRODUCT.md`; the user's pinned direction ("the lab at night") was inherited as the established world, so no direction roll ran.
- This file is a seed. Re-run `/impeccable document` once the theme and screens exist, to record the real tokens and components.
