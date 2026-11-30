---
version: 1
slug: "src"
primary_target: "src"
related_targets: []
---

# Surface brief: the On Hold app (Start, Live call, Saved menus, Plans)
Modes: Start and Plans are Persuade (a judge decides in ten seconds that this is a product, then taps the demo). Live call and Saved menus are Operate (the map is the call; glanced at from across a room).
Redesign of The Table Buzzer world (28 Nov), replaced on 30 Nov by the user's pinned direction "the lab at night". The old light-grey world is evidence only.
## Job and audience
- Judges on a phone with no instructions: one tap on the demo card, a person in about a minute.
- Anyone calling customer service: pick a company or type a US or Canadian customer-service number, say why in one line.
## Screens
1. **Start.** Headline, pitch, a glowing "Call Cobweb Lane" demo card as the main action, "Your own call" form, a three-step strip; on a laptop a looping miniature of the recorded demo drawing its map on the right, on a phone under the headline. Links to Saved menus, Plans, Privacy.
2. **Live call.** The map is the hero, large on the dark canvas; big hold timer with a slow waveform; status, transcript, the path as text. Person answered: green fills the frame, "A person answered", a huge Join.
3. **Saved menus.** A card per company with a miniature of its map and when each branch was last confirmed; opening one shows the full read-only map.
4. **Plans.** First call free, One call $2.99, 5 calls $9.99, Plus $5.99 a month; "Coming soon", no payment buttons; prepaid, a credit covers up to 60 minutes on hold.
## States the build owes
Dialling · in the menu · on hold · person answered · joined · missed · ended · cut off · cap reached · connection lost · no saved menus · no past calls · reduced motion (every state still and readable).
## Boundaries
- No other company's logo; companies in plain text. Fictional and simulated labelled wherever they appear.
- The map keeps its text equivalent. The browser never sends a number to dial; real calls wait for sign-up and the server.
- Halloween lives in the demo helpline's content; the chrome is the lab, not costume.
## Direction contract
THESIS: The call is a live circuit you can watch. A judge's first ten seconds show a phone menu wiring itself up on a dark bench, a signal running down the chosen line, and a person at the end of it. Refuses the category default of a light form with one primary button.
OWN-WORLD: The lab at night, from the README animation. Graphite canvas #1c1e21 with its faint 40 px grid (#24272b); lit paper cards (#f4f5f1) for nodes on the path, dark cards for the rest; stitched seams (short diagonal sutures on a dashed line) divide panels instead of rules. Electric green #2fd16a means live and a person answered; amber #f5a524 means holding. Archivo, heavy and tight at display sizes, tabular figures for time.
STORY: The visitor reads "Companies put a robot between you and their people. On Hold hands you the person.", watches the preview map draw itself, taps Call Cobweb Lane, sees keys pressed and arrows flow down the line while the hold timer runs, then the screen goes green and they press Join.
FIRST VIEWPORT: Laptop 1280 × 800: left column headline at about 64 px, one-line pitch, the glowing demo card with its facts; right column the live miniature map drawing itself with arrows, key ripples and the pager ring. Phone 390 × 844: headline, the miniature under it, the demo card in reach of the thumb. Live call: the map takes most of the screen; timer at 64 px or more beside or under it.
FORM: seed: none (pinned) — "The direction: the lab at night ... Dark by default. A near-black graphite canvas with the faint grid of the README animation. Electric green (#2fd16a) means live ... amber (#f5a524) means holding. Stitched seams ... Archivo stays." Signature move: the signal on the wire. Arrows travel down the path taken (once per key press, a steady stream on hold, green and faster when a person answers, still once the call ends), with the key ripple and the pager ring on the current node. Under reduced motion the path is a solid lit line with arrowheads and nothing moves.
FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance

## Opening splash (shaped 30 Nov, from the user's pinned brief)
- **Job:** a first-time visitor (a judge, most often on a phone) learns in about 1.2 s, with no words to read, what On Hold does: your phone, their robot, On Hold's robot working it, a person at the end. Then it gets out of the way.
- **Sequence:** 0–0.35 s a line runs from your phone to their robot (boxy face, dim keypad); 0.35–0.8 s On Hold's green-eyed robot pops in between, two key ticks fly down the line to their robot and the amber hold ring turns once around it; 0.8–1.2 s the line flashes green and races on to a headset silhouette (a person, no face), the wordmark settles, and the splash fades out over the last 200 ms. Never longer than 1.5 s.
- **Material:** the lab-at-night world unchanged: graphite canvas with the 40 px grid, the map's own line, key ticks and pager ring, green only for the person and the live line, amber only for holding, Archivo for the wordmark. Inline SVG with CSS keyframes; compositor-friendly properties; no captions, no faces, no names, no logos, no sound.
- **Behaviour:** an overlay above the start screen, which renders and loads behind it. Plays once per visit (a session flag), only when the visit opens on the start screen. A tap, click or key press skips it at once. Under reduced motion the final frame shows still for a moment, then goes. One line for screen readers: "On Hold: its robot deals with theirs and hands you the person".
- **Assumptions (not in the brief):** "once per visit" means once per browser tab session; deep links to other screens never show it; a skip tap never reaches the control under it.
