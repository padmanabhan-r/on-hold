---
name: On Hold
description: The call made visible. A phone menu wires itself up on a dark bench while the assistant waits on hold for you.
colors:
  canvas: "#1c1e21"
  grid: "#26292d"
  panel: "#212427"
  panel-2: "#2a2d31"
  panel-3: "#33373c"
  line: "#3d4147"
  line-2: "#50555c"
  stitch: "#5a5f66"
  line-3: "#6c7178"
  text: "#eceeec"
  text-2: "#b4b8bd"
  text-3: "#959aa1"
  paper: "#f4f5f1"
  ink: "#1c1e21"
  ink-2: "#474b51"
  green: "#2fd16a"
  green-hover: "#4ddc80"
  green-soft: "rgb(47 209 106 / 0.16)"
  green-glow: "rgb(47 209 106 / 0.38)"
  green-edge: "rgb(47 209 106 / 0.55)"
  on-green-2: "#123f24"
  amber: "#f5a524"
  amber-soft: "rgb(245 165 36 / 0.16)"
  amber-glow: "rgb(245 165 36 / 0.55)"
  red: "#ff7a6b"
  red-deep: "#c43f31"
  red-deep-hover: "#a8352a"
  white: "#ffffff"
typography:
  display:
    fontFamily: "'Archivo Variable', system-ui, sans-serif"
    fontSize: "clamp(2.05rem, 1.25rem + 2.6vw, 3.6rem)"
    fontWeight: 880
    lineHeight: 0.98
    letterSpacing: "-0.04em"
  timer:
    fontFamily: "'Archivo Variable', system-ui, sans-serif"
    fontSize: "72px"
    fontWeight: 880
    lineHeight: 0.86
    letterSpacing: "-0.045em"
    fontFeature: "tnum"
  timer-wide:
    fontFamily: "'Archivo Variable', system-ui, sans-serif"
    fontSize: "104px"
    fontWeight: 880
    lineHeight: 0.86
    letterSpacing: "-0.045em"
    fontFeature: "tnum"
  join-title:
    fontFamily: "'Archivo Variable', system-ui, sans-serif"
    fontSize: "clamp(30px, 1.4rem + 2.4vw, 52px)"
    fontWeight: 900
    lineHeight: 0.95
    letterSpacing: "-0.04em"
  headline:
    fontFamily: "'Archivo Variable', system-ui, sans-serif"
    fontSize: "clamp(2rem, 1.5rem + 2vw, 3rem)"
    fontWeight: 850
    lineHeight: 1
    letterSpacing: "-0.035em"
  section-head:
    fontFamily: "'Archivo Variable', system-ui, sans-serif"
    fontSize: "clamp(1.5rem, 1.2rem + 1vw, 2rem)"
    fontWeight: 850
    lineHeight: 1.05
    letterSpacing: "-0.03em"
  title:
    fontFamily: "'Archivo Variable', system-ui, sans-serif"
    fontSize: "20px"
    fontWeight: 850
    lineHeight: 1.15
    letterSpacing: "-0.02em"
  lede:
    fontFamily: "'Archivo Variable', system-ui, sans-serif"
    fontSize: "17px"
    fontWeight: 400
    lineHeight: 1.5
  body:
    fontFamily: "'Archivo Variable', system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: 1.45
    fontFeature: "tnum"
  control:
    fontFamily: "'Archivo Variable', system-ui, sans-serif"
    fontSize: "16px"
    fontWeight: 750
    lineHeight: 1
  label:
    fontFamily: "'Archivo Variable', system-ui, sans-serif"
    fontSize: "13px"
    fontWeight: 750
    letterSpacing: "0.06em"
  tag:
    fontFamily: "'Archivo Variable', system-ui, sans-serif"
    fontSize: "11px"
    fontWeight: 750
    lineHeight: 1.3
    letterSpacing: "0.08em"
  map-node:
    fontFamily: "'Archivo Variable', system-ui, sans-serif"
    fontSize: "12px"
    fontWeight: 650
    lineHeight: 1.25
rounded:
  tag: "4px"
  sm: "8px"
  field: "10px"
  card: "14px"
  map: "16px"
  join: "18px"
  demo: "20px"
  pill: "999px"
spacing:
  "1": "4px"
  "2": "8px"
  "3": "12px"
  "4": "16px"
  "5": "24px"
  "6": "32px"
  "7": "48px"
  "8": "72px"
  target: "44px"
  bar-height: "56px"
  side-width: "380px"
components:
  button-primary:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    typography: "{typography.control}"
    rounded: "{rounded.field}"
    padding: "0 24px"
    height: "48px"
  button-primary-hover:
    backgroundColor: "{colors.white}"
    textColor: "{colors.ink}"
  button-primary-disabled:
    backgroundColor: "{colors.panel-3}"
    textColor: "{colors.text-3}"
  button-quiet:
    backgroundColor: "transparent"
    textColor: "{colors.text}"
    typography: "{typography.control}"
    rounded: "{rounded.field}"
    padding: "0 24px"
    height: "48px"
  button-quiet-hover:
    backgroundColor: "{colors.panel-2}"
  button-danger:
    backgroundColor: "{colors.red-deep}"
    textColor: "{colors.white}"
    typography: "{typography.control}"
    rounded: "{rounded.field}"
    padding: "0 24px"
    height: "48px"
  button-danger-hover:
    backgroundColor: "{colors.red-deep-hover}"
  demo-call:
    backgroundColor: "{colors.green}"
    textColor: "{colors.ink}"
    rounded: "{rounded.card}"
    padding: "0 20px"
    height: "72px"
  demo-call-hover:
    backgroundColor: "{colors.green-hover}"
  demo-card:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.text}"
    rounded: "{rounded.demo}"
    padding: "16px"
  join-panel:
    backgroundColor: "{colors.green}"
    textColor: "{colors.ink}"
    typography: "{typography.join-title}"
    padding: "20px 16px 16px"
  join-button:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.green}"
    rounded: "{rounded.join}"
    height: "88px"
    width: "100%"
  field:
    backgroundColor: "{colors.canvas}"
    textColor: "{colors.text}"
    rounded: "{rounded.field}"
    padding: "0 14px"
    height: "50px"
  chip:
    backgroundColor: "{colors.panel-2}"
    textColor: "{colors.text}"
    rounded: "{rounded.pill}"
    padding: "0 14px"
    height: "44px"
  chip-selected:
    backgroundColor: "{colors.green-soft}"
    textColor: "{colors.text}"
  tag:
    backgroundColor: "transparent"
    textColor: "{colors.amber}"
    typography: "{typography.tag}"
    rounded: "{rounded.tag}"
    padding: "2px 6px"
  company-card:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.text}"
    rounded: "{rounded.card}"
    padding: "16px"
  map-node-lit:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    typography: "{typography.map-node}"
    rounded: "{rounded.field}"
    padding: "6px 9px"
  map-node-dark:
    backgroundColor: "{colors.panel-2}"
    textColor: "{colors.text-2}"
    typography: "{typography.map-node}"
    rounded: "{rounded.field}"
    padding: "6px 9px"
  map-key-badge:
    backgroundColor: "{colors.panel-2}"
    textColor: "{colors.text-2}"
    rounded: "12px"
    padding: "0 7px"
    height: "24px"
  map-key-badge-active:
    backgroundColor: "{colors.canvas}"
    textColor: "{colors.text}"
  map-stub:
    backgroundColor: "{colors.canvas}"
    textColor: "{colors.text-3}"
    rounded: "{rounded.field}"
    padding: "4px 6px"
---

# Design System: On Hold

## Overview

**Creative North Star: "The lab at night"**

The call is a live circuit you can watch. Every screen sits on one graphite bench (the canvas) ruled with a faint 40 px grid, and the company's phone menu wires itself up on it: lit paper cards for the menu options on the path taken, dark cards for the rest, and a lit wire between them that carries the signal. Panels are divided by stitched seams, a dashed line crossed by short diagonal sutures, never by plain rules. The stitches are the one nod to the Frankenstein theme in the chrome; the Halloween content belongs to the fictional demo helpline, and the app itself stays clear enough for a first try.

Colour carries meaning, not decoration. Electric green means live and, above all, "a person answered". Amber means working and holding. Red appears only for ending a call and for errors. Everything else is graphite and paper. Type is one family, Archivo, set heavy and tight at display sizes, with tabular figures everywhere so the hold timer never jitters.

The screen is glanced at, not watched, so it must say from across a room whether you can walk away. On hold, the map leads, the timer is huge and paper-white, and amber arrows stream slowly down the wire. When a person answers, green fills the bottom of the frame, a green border rings the whole window and Join becomes the largest control on the page by far.

**Key Characteristics:**
- Dark by default: graphite canvas with a faint 40 px grid on every screen.
- Lit paper cards for the path taken; dark cards and dashed outlines for options heard but not taken.
- Stitched seams divide panels and list rows.
- Three signal colours with fixed meanings: green live and answered, amber working and holding, red ending and errors.
- One heavy, tight sans with tabular figures.
- The signature move: the signal on the wire.
- Every moving part has a designed still frame under reduced motion.

## Colors

A graphite bench with paper cards, lit by three signal colours that each mean one thing.

### Primary
- **Live Wire Green** (`green`): the colour of "live" and "a person answered". The demo call button, the join panel's fill, the green alert frame, the lit pager ring, the wire and arrows once a person answers, the focus ring, text selection and the caret. Measured 8.3:1 on the canvas. Ink on it is 8.3:1 (the join panel title); secondary text on it uses **Deep Circuit Green** (`on-green-2`) at 5.9:1. Hover is the lighter `green-hover`. Its translucent forms are `green-soft` (selected chip fill, field focus halo, glow ring round the answered node), `green-glow` (light halos) and `green-edge` (the demo card's border).

### Secondary
- **Holding Amber** (`amber`): working and waiting. The brand light while a call runs, the dialling rings, the key-press flash and ripple, the signal arrows in the menu and on hold, the pager ring's chase, the hold waveform, the chosen option among the stubs, and the "Fictional" and "Coming soon" tags. Measured 8.2:1 on the canvas. `amber-soft` fills the chosen stub and rings the current node; `amber-glow` is the brand light's halo.

### Tertiary
- **Signal Red** (`red`): error text, error banners, invalid field borders and the End call confirmation's edge. Measured 6.6:1 on the canvas.
- **Deep Red** (`red-deep`, hover `red-deep-hover`): the fill of the one destructive button. White on it is 5.1:1.

### Neutral
- **Graphite Bench** (`canvas`): the page background, the map's background and the field background. All canvas contrast figures below are measured against it.
- **Bench Grid** (`grid`): the 1 px lines of the 40 px grid on the body (20 px inside saved-menu miniatures).
- **Panel ladder** (`panel`, `panel-2`, `panel-3`): raised surfaces in three tonal steps. `panel` for cards (demo card, company card, ended summary); `panel-2` for hover fills, banners, chips, dark map nodes and key badges; `panel-3` for the Call start node and disabled fills.
- **Line ladder** (`line`, `line-2`, `stitch`, `line-3`): `line` for hairline row dividers, card borders and the seam's dashed line; `line-2` is decorative only (stub outlines, chip and quiet-button borders, the unlit brand light); `stitch` is the seam's diagonal suture; `line-3` (3.4:1 on the canvas) is for boundaries people must see: field borders and map lines not taken.
- **Text ladder** (`text` 14.3:1, `text-2` 8.4:1, `text-3` 5.9:1 on the canvas): primary copy and headings; secondary copy, ledes and labels; tertiary notes, dates and placeholders.
- **Lit Paper** (`paper`): map nodes on the path, the primary button, the hold timer's digits while hold music plays, miniature map nodes.
- **Ink** (`ink`, `ink-2`): text on paper and on green; `ink-2` for dates on lit nodes.

### Named Rules
**The Three Signals Rule.** Green, amber and red each mean one thing. Green is live and answered, amber is working and holding, red is ending and errors. No signal colour is used for decoration or brand flavour.

**The Paper Is the Path Rule.** A map card is lit paper only when the call went through it (or, on a saved map, when a call confirmed it). Everything not taken stays dark or dashed.

**The Visible Boundary Rule.** Anything a person must find (a field edge, a line not taken) uses `line-3` or stronger. `line-2` and below are decoration only.

## Typography

**Display Font:** Archivo Variable (with system-ui, sans-serif)
**Body Font:** Archivo Variable (same family)

**Character:** One grotesque doing everything. At display sizes it is very heavy (850 to 900) and tightly tracked (-0.03 to -0.045em); at body sizes it is plain and open. Tabular figures are on for the whole page.

### Hierarchy
- **Display** (880, `clamp(2.05rem, 1.25rem + 2.6vw, 3.6rem)`, 0.98): the start screen headline only, max 15ch, balanced. Its second sentence is set in green.
- **Timer** (880, 72 px on a phone, 104 px from 960 px wide, 60 px on short phones, 0.86): the hold time. Paper-white while hold music plays; 40 px and `text-3` before the hold starts, so the map leads.
- **Join title** (900, `clamp(30px, 1.4rem + 2.4vw, 52px)`, 0.95): "A person answered" on the green panel. The Join button itself is 900 at 36 px (44 px wide).
- **Headline** (850, `clamp(2rem, 1.5rem + 2vw, 3rem)`, 1): page titles on Saved menus, Plans and Privacy. Plan prices use the same weight family at 880.
- **Section head** (850, `clamp(1.5rem, 1.2rem + 1vw, 2rem)`, 1.05): "Your own call" and similar section heads.
- **Title** (850, 18 to 22 px, about 1.15, -0.02em): step titles, plan names, company names, document headings.
- **Lede** (400, 17 px, 1.5): one-paragraph introductions, max 46 to 62ch, in `text-2`.
- **Body** (400, 15 px, 1.45): all running copy; long lines held to 58 to 65ch.
- **Control** (750, 16 px, 1): buttons. Bar links and chips are 650 at 14 px.
- **Section heading** (850, 19 px, 1.2, -0.02em, sentence case): headings over lists (the path as text, Branches, Summary); on Saved the section headings step up to the headline size so they sit above the card names. Never a tracked-caps kicker. The hold timer's label is the one uppercase label: 750 at 12 px with 0.08em.
- **Tag** (750, 11 px, 0.08em, uppercase, 1.5 px outline in its own colour, 4 px corners): honesty labels such as "Fictional" and "Coming soon".
- **Map node** (650, 12 px, 1.25, two lines at most): prompt text on nodes. Outcome nodes are 850 at 13 px, uppercase. Key badges are 800 at 12 px.

### Named Rules
**The Steady Digits Rule.** Tabular figures stay on everywhere. A counting timer must never shift its width.

**The Honest Tag Rule.** Anything fictional, simulated or not yet available carries an outlined uppercase tag next to its name, wherever the name appears.

## Layout

Phone first, with one breakpoint for wider phones and tablets (720 px) and one for laptops (960 px). Page content is capped at 1040 px (the start screen at 1200 px) with 16 px side padding on phones and 32 px on laptops. Spacing follows a fixed scale of 4, 8, 12, 16, 24, 32, 48 and 72 px; the larger steps (48, 72) only separate major page bands. Every touch target is at least 44 px (`target`); the top bar is 56 px plus the safe-area inset and sticks to the top.

**Start.** On a phone the hero stacks headline, live preview map, demo card, then pitch, so the demo button sits within thumb reach under the headline. From 960 px it becomes two columns (about 1.05 : 1, 48 px gap): headline, pitch and demo card on the left; the preview map, 452 px tall, centred on the right. The three how-it-works steps sit in a row from 720 px, separated by vertical seams.

**Live call.** The screen is exactly one viewport tall and never scrolls the page; its middle scrolls. On a phone the map takes `clamp(150px, 100dvh - 430px, max(338px, 45dvh))`, shrinking while a person is answering so the timer, status and Join all fit, and growing on a short phone so the map stays readable while panels scroll under it. From 960 px the map fills the main column and a 380 px side column (status, timer, transcript, path as text) sits beside it, behind a vertical seam. The footer, or the join panel when a person answers, sits below the scroll area.

**Saved menus.** One company card per row on a phone, two from 720 px. The full read-only map is `clamp(320px, 55dvh, 520px)` tall.

### Named Rules
**The Map Leads Rule.** On the live call the map gets the most room. Other panels give up space before the map does, except while a person is answering, when Join gets the room it needs.

**The Bench Everywhere Rule.** The 40 px grid runs on every screen, including the reading pages. It is the world's surface, not a map-only effect.

## Elevation & Depth

Depth is mostly tonal: the panel ladder raises surfaces in three steps above the canvas, and seams separate rather than shadows. Shadows are soft, negative-spread and below the element, and appear only where something is lit or meant to be pressed: lit paper cards sitting on the bench, the green demo button and the Join button. Glow is reserved for signals: the demo card's green halo, the answered node's green ring, the brand light's halo.

### Shadow Vocabulary
- **Card on the bench** (`box-shadow: 0 8px 18px -8px rgb(0 0 0 / 0.7)`): lit map nodes, so paper reads as lifted off the graphite.
- **Floating tool** (`box-shadow: 0 6px 16px -8px rgb(0 0 0 / 0.7)`): the map's zoom controls.
- **Press-ready button** (`box-shadow: 0 8px 20px -10px rgb(0 0 0 / 0.6)`): the green demo call button. No inset bevel: it is a lit surface, not a physical key.
- **Join lift** (`box-shadow: 0 14px 28px -12px rgb(0 0 0 / 0.55)`): the Join button on green.
- **Live glow** (`box-shadow: 0 22px 48px -22px` green at 45%, plus a 1 px green ring and `0 10px 42px -6px` green at 42% that breathes): the demo card only.
- **Signal ring** (`0 0 0 4px amber-soft` or `0 0 0 5px green-soft`, plus a tinted drop): the node the call is at now. The live map's frame takes `0 0 0 3px green-soft` with a green border when a person answers.

### Named Rules
**The Glow Means Live Rule.** Only green and amber glow, and only on the element that is live right now. Nothing glows at rest.

## Shapes

Gently rounded and consistent: 4 px for tags, 8 px for small controls (bar links, banners, bar buttons), 10 px for buttons, fields and prompt nodes, 14 px for cards and the demo call button, 16 px for the map frame, 18 px for Join and 20 px for the demo card. Chips and the preview's pause control are full pills. Outcome nodes are circles, and the Call start node is a 16 px rounded lozenge. Borders are 1 px hairlines for structure and 1.5 px for anything interactive or on the map.

The seam is the system's recurring silhouette: a 22 × 14 px tile of a dashed line (4 on, 3 off, `line`) crossed by one 6 × 9 px diagonal suture (`stitch`, 2 px, round caps), repeated along the top or bottom of a band. A vertical version divides columns. Seams sit under the top bar, above and below the steps, between steps, plan rows, document sections, past calls, the footer and the forget section. One seam per boundary: the transcript sits under the timer without its own.

### Named Rules
**The Stitch, Not the Rule Rule.** Bands and panels are divided by a seam. Plain 1 px lines are kept for rows inside a list (path steps, document rows, saved branches).

## Components

### Buttons
- **Shape:** gently rounded (10 px), at least 48 px tall, 24 px side padding, 750 weight at 16 px.
- **Primary:** lit paper with ink text; hover goes to pure white. Disabled drops to `panel-3` with `text-3` and a not-allowed cursor.
- **Quiet:** transparent with a `line-2` border; hover fills `panel-2` and the border lifts to `text-3`.
- **Danger:** `red-deep` with white text (5.1:1), hover `red-deep-hover`. Only for ending a call or forgetting saved data, behind a confirmation.
- **Press:** every button sinks 1 px on press; background and transform ease over 160 ms.
- **Focus:** a 3 px green outline, 2 px offset. On the green join panel the ring switches to ink; on the green demo button it switches to paper.

### The demo call button
The main action of the app. A 72 px green slab inside a 20 px-rounded dark card with a green edge and a slow breathing glow. It reads "Call" plus the demo company's name at 850 weight, `clamp(22px, 1.2rem + 1vw, 27px)`, with an ink light on the left that pings outward and an arrow on the right that slides 4 px on hover. Under it: the company name with its "Fictional" tag, a line of facts (recorded demo, fictional company, simulated agent, about a minute, no sign-up) and the one-line reason field. The glow and the ping each run four times and stop.

### Chips
- **Style:** full pill, 44 px tall, `panel-2` fill, 1.5 px `line-2` border, 650 at 14 px. Used for picking a company from the allow-list.
- **State:** hover lifts the border to `text-3`; selected takes a green border on `green-soft`.

### Cards / Containers
- **Corner Style:** 14 px (`card`); the demo card 20 px.
- **Background:** `panel` on the canvas.
- **Shadow Strategy:** flat, except the demo card's live glow (see Elevation & Depth).
- **Border:** 1.5 px `line`, lifting to `text-3` on hover; a card for the company of the call in progress takes a green border. The ended summary uses a 1 px `line-2` border.
- **Internal Padding:** 16 px (20 px for the demo card on laptops).
- **Saved-menu card:** a 240 px miniature of the company's map on the canvas with a 20 px grid (paper nodes, ink labels, solid 4 px paper-white lines for confirmed routes, dashed outlines for stubs), then each route with when it was last confirmed, divided by hairlines. The whole card is one link; its focus ring is drawn round the card.

### Inputs / Fields
- **Style:** 50 px tall, canvas fill, 1.5 px `line-3` border (3.4:1), 10 px corners, 500 at 16 px (16 px so phones do not zoom). Placeholder in `text-3`.
- **Hover / Focus:** hover lifts the border to `text-3`; focus turns the border green with a 3 px `green-soft` halo.
- **Error:** the border turns `red` and a 650-weight red message sits under the field, tied to it for screen readers.
- **Hint:** 13 px `text-2` with a small grey dot, for example the note that numbers must be US or Canadian customer-service lines.

### Navigation
The top bar is the bench's top edge: canvas fill, a seam along its bottom, sticky. On the left the brand, "On Hold" in 850 at 18 px, with an 11 px status light (grey idle, amber with a halo while a call runs, green with a halo when a person answers). On the right, text links at 650 and 14 px in `text-2`, `text` on hover with a `panel-2` fill; the current page is underlined 2 px with a 6 px offset. Under 420 px wide the links tighten to 13 px.

### Banners
`panel-2` fill, 1 px `line-2` border, 8 px corners, 600 at 14 px, with an 8 px dot. Errors turn the border, text and dot red and are announced.

### The menu map (signature component)
The hero of the live call, drawn on the canvas inside a 16 px-rounded frame with a 1 px `line` border. The frame takes an amber tint on hold and a green border with a 3 px green halo once a person answers.
- **Prompt nodes:** 10 px-rounded cards holding what the menu said, two lines at most. Dark (`panel-2`, `line-2` border, `text-2`) when known but not on this call's path; lit paper with ink and a card shadow when on the path.
- **The current node:** lit paper with an amber border and amber ring in the menu and on hold, a green border and green ring once a person answers, and the pager ring around it.
- **Outcome nodes:** circles with an uppercase 850-weight word (queue, person and so on).
- **Call start:** a `panel-3` lozenge. While dialling, two amber rings pulse outward from it and a dotted amber line reaches down.
- **Lines:** smooth-step lines with 10 px bends. Not taken: 1.5 px `line-3`. Taken: 2.25 px `text` with a chevron arrowhead into the next node, green once a person answers. Superseded branches are dashed 4/4.
- **Key badges:** a 24 px pill on the line showing the keys pressed (or the phrase spoken, in quotes), 800 at 12 px. Active badges go canvas-filled with a `text` border, green-bordered once answered.
- **Stubs:** options heard but not taken, in dashed 1.5 px `line-2` outlines on translucent canvas with `text-3` labels, joined by dashed 3/4 lines and dashed key badges. The chosen stub turns solid amber on `amber-soft`, its key badge solid amber with ink.
- **Zoom controls:** 44 px buttons in a `panel-2` strip with a floating-tool shadow, along the map box's longer side (down the right of a wide box, along the bottom of a tall one), so the fit takes their strip from the side that can spare it. Their focus ring is drawn inside the button.
- **Lines:** a menu has one source handle per option, spread along its bottom in the menu's order, so each option's line leaves from its own point and the line taken never crosses another option's key. Every node declares its size and handles, so lines never wait for a DOM measurement; nothing that holds a handle animates with a transform.
- **Text equivalent:** the same path as an ordered list under a "path" label heading, each step numbered in a 22 px outlined circle with its action in `text` and its last-confirmed date in `text-3`.
- **The live preview:** on the start screen, the recorded demo call drawing its map on a loop, captioned with its status light and a note that it is a muted, sped-up recording of the fictional demo call. It takes no touches, so swipes scroll the page, and a pill "Pause the preview" control freezes it on its finished still frame.

### The signal on the wire (signature move)
Small amber chevrons, spaced 30 px apart, travel along the lit path line, fading in over the first 12 % of their run and out over the last 15 %. Speed tells the moment:
- **In the menu:** 64 px/s, on the newest line only, after each key press.
- **On hold:** a steady 34 px/s stream down the whole path, with the pager ring's twelve amber lights chasing round the current node once every 3.2 s.
- **A person answered:** green, 120 px/s, with every pager light green and flashing (0.42 s, six times).
- **Joined:** green, a calm 40 px/s.
- **Ended, missed, cut off:** nothing moves; the pager lights go unlit (`panel-3` with `line-2` edges) and the path stays lit.

Each key press flashes its badge amber (900 ms, scale 1.3 to 1) and sends one amber ripple outward (1.1 s, scale 1 to 2.8). New nodes light up once (760 ms: fade, scale 0.9 to 1, brightness 1.7 to 1); new lines draw themselves once (640 ms stroke draw); stubs fan in one after another (560 ms each, 120 ms apart after a 180 ms wait). Nothing re-animates when the map refits or the timer ticks.

### Hold timer and waveform
An uppercase label over the digits (see Typography), with a waveform of 3 px amber bars beside it while hold music plays. The bars breathe between 25 % and 100 % height over 1.7 s with staggered delays; when no music plays the waveform is hidden.

### Status panel
A 16 px (17 px on laptops) 750-weight status line with a 9 px light: amber while working, green when answered or joined, `text-3` when connecting or over. Status changes are announced politely; "A person answered" is announced at once.

### The join panel (the green moment)
When a person answers, the panel below the map fills with green and rises 24 px into place over 520 ms. The whole window gains a fixed 6 px green border with a soft inner green glow, which flashes green once (1.3 s fade from 80 %). Inside: "A person answered" as the join title in ink, a countdown of the seconds left (900 at 30 px, ink) with its label in `on-green-2`, a short note in `on-green-2`, and Join: full width, 88 px tall (104 px and 44 px type on laptops, in a right-hand column of 280 to 420 px), ink fill with green text, 18 px corners, lifting 1 px on hover. Join takes focus when it appears. When Join is not yet available it turns translucent with `on-green-2` text and no shadow.

### End-of-call summary
A `panel` card with a `line-2` border: the summary in 16 px, a note in `text-3`, a green dot beside "menu saved" with a link to it, and the next actions.

### End call confirmation
A `panel-2` band with a red bottom edge (a red-bordered 14 px card in the forget section): an 850-weight 19 px title, a `text-2` note and two buttons, "Keep waiting" focused first, danger second.

### States and reduced motion
Every call state has its own look: dialling (pulsing amber rings), in the menu (amber current node, arrows on the newest line), on hold (amber chase, waveform, large paper-white timer), person answered (green everywhere described above), joined (calm green stream), ended, missed and cut off (still, unlit ring, summary card), cap reached and connection lost (banners), and empty saved menus and past calls (a `text-2` line with a `text-3` next step and a link).

Under reduced motion every loop has a designed still frame. The signal arrows are not drawn; the lit path line and its arrowhead show the direction. The pager ring's chase becomes a fixed pattern (one bright light, a short fading tail, the rest at 22 %). The dialling rings become a single ring at 60 %. The waveform's bars stand still. Lines, nodes and stubs appear without drawing. The demo card's glow rests at 80 % and the light's ping and the answer flash are removed. Globally, animations and transitions are cut to 0.01 ms and run once.

## Do's and Don'ts

### Do:
- **Do** set every screen on the graphite canvas (#1c1e21) with its 40 px grid, and raise surfaces only through the panel ladder.
- **Do** divide bands and panels with the stitched seam tile; keep 1 px `line` hairlines for rows inside lists.
- **Do** keep green for live and answered, amber for working and holding, red for ending and errors (The Three Signals Rule).
- **Do** light a map card in paper only when the call went through it (The Paper Is the Path Rule).
- **Do** keep the map the largest thing on the live call, and make Join the largest control by far when a person answers.
- **Do** use Archivo at 850 to 900 with negative tracking for display sizes, and keep tabular figures on.
- **Do** give every looping animation a still frame that reads on its own under reduced motion, and animate only transform, opacity and stroke offsets.
- **Do** ease state changes with `cubic-bezier(0.16, 1, 0.3, 1)` at 160 ms for controls and 400 ms for the map frame.
- **Do** use `line-3` or stronger for any boundary a person must find, and keep every touch target at least 44 px.
- **Do** put an outlined uppercase tag beside anything fictional, simulated or not yet available.

### Don't:
- **Don't** use a signal colour for decoration, brand flavour or a section accent.
- **Don't** let anything glow at rest; glow belongs to the element that is live now.
- **Don't** let a pulse loop forever on the start screen: the demo card's glow and ping run four times and stop, and the preview can be paused.
- **Don't** show any other company's logo; companies appear as plain text.
- **Don't** dress the app chrome in Halloween costume; spooky content belongs to the fictional demo helpline.
- **Don't** re-animate a node, line or stub that has already drawn when the map refits or the timer ticks.
- **Don't** use `line-2` or the seam colours for field borders or anything that must be found.

## How Impeccable was used

- The request for a bolder look was treated as a replacement visual world, pinned by the user ("the lab at night"), replacing the earlier light world. The earlier world was kept as evidence only.
- The direction was recorded as a surface-brief contract (`.impeccable/surfaces/src.md`, "Direction contract") with `seed: none (pinned)`, since no catalog world seeded it.
- The build was code-led: tokens in `src/styles/tokens.css`, all styles in `src/styles/app.css`, components and routes built against the contract.
- Critique ran as two isolated assessments, and an audit ran at 390 × 844 and 1280 × 800. Their findings were fixed (among them: zoom-button focus rings drawn inside, `red-deep` darkened to 5.1:1 with white, a 3.4:1 `line-3` for field borders, a pause control and four-run limit for the start screen's motion, page scroll passing through the preview).
- Polish followed, then the finish review. This file was written last, from the shipped build.
