---
version: 1
slug: "src"
primary_target: "src"
related_targets: []
---

# Surface brief: the On Hold app (Start, Live call, Saved menus and past calls)

Mode: Operate. Shaped as one product with `/impeccable shape`; direction chosen by the user from the decision round: **The Table Buzzer** (the assigned card).

## Job and audience
- Anyone calling customer service, on a phone most of the time, often one-handed; or with the app left open on a laptop beside other work, glanced at now and then.
- Judges trying it free with no instructions: one tap from Start to a live demo call, a person in about a minute.

## The three screens
1. **Start.** Graphite app bar. First and largest: the demo helpline as a one-tap "Try it" (labelled fictional company, simulated agent, about a minute), with a reason already filled in that the user can edit. Below: the reason line and a short company list (only the demo helpline for now). One primary action. Cap-hit and rate-limit messages appear here in plain words.
2. **Live call.** The menu map is the hero and draws itself branch by branch. The head line names where the call is (Main menu › Refunds › Queue). Hold timer very large under the map, status beside it, the last transcript line below, End call in the bar. On a laptop the map takes the main column and status, timer and transcript sit in a side column.
3. **Saved menus and past calls.** Companies with a saved menu, each opening its map read-only with saved routes and when each was last confirmed; past calls with date, company, reason, result, hold time and the end-of-call summary.

## States the build owes
Dialling · in the menu (ring steady on the current prompt) · on hold (ring chasing slowly) · **person answered** (whole ring lit, the screen edge takes the signal, big Join with the seconds left, web push) · joined (transcription stopped, said on screen) · missed (the assistant apologised and ended the call) · ended (summary) · cut off · cap reached · connection lost and reconnecting · no saved menus yet · no past calls yet.

## Boundaries
- Halloween lives only in the demo helpline's content (menu text, voice, hold music); the app chrome stays plain and clear.
- No other company's logo; companies are plain text. Fictional and simulated are labelled wherever they appear.
- The map has a text equivalent (the same path as a list) for screen readers.
- Open: how the user joins (phone bridge, browser, or both); Join must not assume one. The demo helpline's name ("Haunted Helpline" used in sketches, not confirmed). Accessibility target (proposed WCAG 2.2 AA).

## Direction contract
THESIS: Go and do something else; a ring of lights tells you when a person is on the line. The screen is a status you read from across a room, not a dashboard you watch. It refuses the category default of white cards, one blue accent and chat bubbles.

OWN-WORLD: The restaurant coaster pager. Graphite (#1c1e21) bar and footer like moulded plastic; light grey ground (#eceeec) with the map on white; one hairline weight for every rule and edge. Colour lives only in the map and the alert: amber while working or holding, green when a person answers, red only for ending or errors. Archivo throughout, bold and tight, tabular figures. Nodes are plain rounded rectangles on a fixed grid, keys pressed sit in small circles on the edges.

STORY: The visitor taps Try it, sees the call connect, watches the map grow as keys are pressed, reads the timer and "Hold music, listening for a person", puts the phone down, and comes back when it buzzes to press Join.

FIRST VIEWPORT: Live call on a 390 x 844 phone: graphite bar with On Hold and End call; company with a FICTIONAL tag and the reason; guide line; the map filling the middle (about 45% of the height) with the current node wearing a ring of twelve amber dots; ON HOLD and a 64px timer under it; status on the right; the last transcript line; a graphite footer saying you can put the phone down. On person answered, Join replaces the footer as the largest control on screen.

FORM: The Table Buzzer, number 4 of the seven grounded candidates, seed:c74a917403e80f6f. Raises: duration has length (the hold edge grows with hold time, from the Labanotation score); guide words and colour kept to the map (lexicon); a fixed node grid so drawn nodes never move (Crouwel grid); scale contrast for the timer (font specimen); one hairline weight (design annual). Signature move: the pager ring on the current node, chasing while on hold, fully lit when a person answers; under reduced motion it steps instead of chasing.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
