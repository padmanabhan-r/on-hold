# Start screen: critique and audit

`android-app` task 3.5. Target: `ui/start/StartScreen.kt`, `ui/start/MapPreview.kt`, `ui/start/NotificationPermission.kt`, the navigation in `ui/OnHoldApp.kt`, and `ui/map/MapDrawing.kt` as the preview draws it. Context: `PRODUCT.md`, `DESIGN.md`, `.impeccable/surfaces/ammerlimbo-onhold-ui-start-startscreen-kt-83d028a0.md`.

Method: design review only (detector not applicable, native platform). The task was delegated, so findings were taken from the spec, the brief and the renders, not from a live interview. Questions skipped: delegated run.

Evidence: no emulator or device is installed on this machine, so the screen was rendered with a temporary Robolectric capture (native graphics, SDK 36), since removed. System bars were drawn as black strips: 24 dp status bar, and 48 dp (3-button) or 24 dp (gesture) navigation. Sizes: 360×640 (both bar types), 360×760, 411×891, 540×1080, 612×1088, 801×1424, landscape 640×360, 891×411, 1280×800 and 1424×801, at font scale 1.0 and 2.0, and with animations removed. Gestures, refresh rate and real TalkBack were not exercised; the TalkBack check reads the merged semantics tree.

## Critique (as found, before fixes)

| # | Heuristic | Score | Key issue |
|---|-----------|-------|-----------|
| 1 | Visibility of system status | 2 | The preview's status line sat under the seam on most phones, so the "what's happening" line was hidden. |
| 2 | Match system / real world | 4 | Plain words; the status words are the web's. |
| 3 | User control and freedom | 3 | Pause, play and play-again on the preview; system Back works. |
| 4 | Consistency and standards | 3 | Material bar and rail, 48 dp targets. Two headings on one screen is fine. |
| 5 | Error prevention | 3 | One tap can't start two replays. |
| 6 | Recognition rather than recall | 4 | Labelled navigation; everything on one screen. |
| 7 | Flexibility and efficiency | n/a | Persuade surface with one action. |
| 8 | Aesthetic and minimalist design | 2 | On phones the hero (the map) was cut by the docked card or missing. |
| 9 | Error recovery | 3 | Denied notifications: the call still runs and "Turn on" opens settings. |
| 10 | Help and documentation | n/a | Persuade surface; the preview is the explanation. |
| **Total** | | **24/32** | **Good (75%)** |

Design specificity: authored for this product. The map drawn straight onto the bench, the stitched seam and the single green slab belong to On Hold and nothing else. The weakness was purely layout: on a phone the composition the brief describes (headline, the map drawing itself, the green card) only held on tall screens.

What works: the card is one tap and one TalkBack stop with an honest label; the preview is the real recording, not a picture; the green above (person answered) meets the green below (the card) as the brief intends.

Personas: Jordan (first-timer judge, 360×760 phone) saw the headline and the card but only the top of the map, cut by the seam, with no status line. Sam (TalkBack, font 2.0) heard a clean order, but at font 2.0 on 411×891 the card fell below the first view and map labels read "Call s…", "Billing and r…", "PER / SON". Casey (one-handed) was well served: the card is docked in the thumb zone.

## Audit (as found, before fixes)

| # | Dimension | Score | Key finding |
|---|-----------|-------|-------------|
| 1 | Accessibility | 2 | Map labels truncated and split mid-word at font 2.0; card below the fold at font 2.0. |
| 2 | Performance | 3 | The preview redraws without recomposing; fine. |
| 3 | Appearance and theming | 3 | Tokens throughout; signal colours kept out of Material roles. |
| 4 | Platform conformance | 3 | Bar on phones, rail on wide windows, edge to edge, predictive Back by default. |
| 5 | Adaptivity | 2 | Phones lose the hero; wide windows leave a gap between map and caption; 640×360 landscape squeezes the caption. |
| **Total** | | **13/20** | **Acceptable** |

Platform verdict: pass. It reads as a native Material app themed in its own world, not a ported page.

## Findings and what was done

### P1, fixed

1. **The map was cut by the docked card, or missing, on most phones.** Not only 360×640: at 360×760 and 411×891 with 3-button navigation the map's lower rows and the whole caption sat under the seam. Cause: a fixed 34/40 sp headline plus a 200 dp minimum map, laid out in a column that overflowed under the card. Fix (`StartScreen.kt`, `PhoneStart`, `phoneMapPlan`): the header is measured with the real copy, the headline steps down from 40 to 22 sp until the map has 240 dp, and the map then takes what is left down to an 88 dp floor, so the map and its caption are always whole above the seam. A spare band centres it when the map is at its 360 dp cap. Below about 560 dp of room the card tightens (`compact`: smaller facts and padding; the 64 dp slab is kept). Measured: 360×760 and larger now show headline, whole map, caption and card in the first view.
2. **Map labels truncated at font scale 2.0.** `MapDrawing.kt` now fits each label to its box: it keeps the user's size where it fits and steps down until the label fits whole, with no word split across lines, never below its size at font scale 1. Key badges grow with their digit. Measured at 801×1424 and 411×891, font 2.0: "Call start", "Main menu", "Billing and refunds", "PERSON" and every option draw whole.
3. **At font scale 2.0 the card fell below the first view.** When the card undocks, the scroll order is now header, card, preview, and the headline is the largest size that keeps the whole card (or at least the slab) in the first view. Measured at 360×640 and 411×891, font 2.0: the green slab is in the first view. This order is decided here; the brief only says the card "scrolls with the rest".
4. **Gap between map and caption on wide windows.** `MapPreview` now sizes its canvas to the fitted map (zoom capped at 1.35x) and centres map and caption together, with the caption as wide as the map on wide windows. Measured at 1280×800 and 1424×801: the caption sits directly under the map.

### P1, partly fixed: decided

5. **Decision (user, during task 3.6): option (a), accept the fallback.** On a 360×640 dp phone the headline and the preview scroll together above the docked card, with a fade at the seam; the card is always in view. Not to be redone. The finding as written in 3.5 follows.

   **360×640 phones still can't show a whole map in the first view.** With 3-button navigation the start screen has 474 dp (498 dp with gesture navigation). Read off the renders (estimates): the seam and the compact card block take about 238 dp, the header at 22 sp about 130 dp, and the caption with its gaps about 100 dp, leaving under 30 dp for the map with gesture navigation and almost none with 3-button navigation. That is below the 88 dp floor for a whole map. The screen falls back to the brief's rule: headline and a 160 dp preview scroll together above the docked card, with a fade at the seam so the cut reads as "more below". The card is always in view. Options for the user: (a) accept this; (b) on short phones, hide the notification line until the first tap and drop the caption's second line, which frees about 80 dp, still only a small whole map; (c) a preview camera that frames the moving part of the map instead of the whole map, which is a new behaviour for the shape brief.

### P2, left

6. **Landscape 640×360:** the preview column is about 150 dp wide and its caption wraps to many lines. All content is reachable and the slab is in the first view. A narrow caption layout belongs in polish.
7. **Landscape phones scroll the start column;** the card body is below the first view at 360 dp of height, the slab is not. Inherent to the height.
8. **Navigation rail labels at font 2.0** nearly touch the rail's edge on 801×1424. Material's own component; left as is.
9. **Map text on small phones is small** (the whole map is fitted into a short canvas). The preview is one described image to TalkBack; the readable map is the live call's job (task 4).

### P3

10. The status line and the note under the map were two TalkBack stops; they are now one (`MapPreview.kt`, `Caption`). The status line is still not a live region, as the brief says.
11. The brief's sample TalkBack description says "presses 1, then 2"; the recording presses 2, then 1, and the code builds the description from the recording, so the code is right and the brief's example is out of date. *(Fixed in 3.6: the brief now says "presses 2, then 1", and its playback list says "press 2, menu, press 1".)*

## Checks that passed

- TalkBack: the card is one stop, role button, label "Call Cobweb Lane. Cobweb Lane Power and Light, fictional company. Recorded demo with a simulated agent. About a minute. No sign-up." The preview is one image with its description. The pause button reads "Pause the preview" (then "Play the preview", "Play the preview again"). Brand and headline are headings. With animations removed the pause button is absent and the caption reads "A person answered".
- Touch targets: pause 48 dp, "Turn on" at least 48 dp tall, navigation items Material's size.
- Contrast of the pairs in use (computed): amber tag on panel-2 6.78:1, facts (text-2) on panel-2 6.94:1, company (text) on panel-2 11.86:1, ink on green 8.31:1, tertiary text on the canvas 5.9:1 and over a grid line 5.16:1, the pause icon on its panel 7.82:1, the pause ring 3.4:1 (non-text).
- Honest labels: FICTIONAL beside the company, SIMULATED beside the agent, "(fictional)" in the preview note, all in the card's TalkBack label.
- No "Your own call" anywhere.

## After the fixes

Critique: 27/32 (84%, Good): heuristics 1 and 8 rise to 3, 9 unchanged. Audit: 16/20 (Good): accessibility and adaptivity rise to 3. These are judgments on the renders above, not measurements.

Recommended next (as written in 3.5): `/impeccable polish` (task 3.6), including the narrow landscape caption (6) and whichever option the user picks for 360×640 (5). The user picked (a) for 5; see the polish section for how 3.6 ended.

## Polish (task 3.6)

**Cut short at the user's request:** the user wanted to go faster and judged the design settled, so the pass was stopped before it finished and was not resumed. The changes below are the ones it had completed; they build and pass lint and the unit tests. No further polish is planned for this screen. Finding 5 is closed by the user's decision above (option (a)).

Method: `/impeccable polish` on the same targets, as a delegated run, so no live questions were asked; the user's decision on finding 5 came through the orchestrator. The stored critique snapshot no longer matched `StartScreen.kt` (the 3.5 fixes changed it), so this was an independent pass with this file as its input. Evidence: the same kind of temporary Robolectric capture as 3.5 (native graphics, SDK 36, black strips for the system bars), since removed. Sizes: 360×640 (also with animations removed), 360×760, 411×891 (also at font scale 2.0), landscape 640×360 (also with animations removed) and 891×411, 612×1088, 801×1424 (also at font 2.0), 1280×800.

Changed:
- **Landscape caption (P2 6).** Below 240 dp of width the pause button moves under the words, so the words get the whole width. At 640×360 the status line went from five lines to three and the note from five to three (`MapPreview.kt`, `Caption`, `NARROW_CAPTION`).
- **Status light.** It sits on the first line of the status words instead of the middle of the block, so it stays put when the words wrap (`MapPreview.kt`, `StatusLine`).
- **Wrapping.** The preview note and the notification line use balanced line breaks, so neither ends on one or two words ("sped / up.", "lock / your phone."). The header fit measures the note with the same style (`PreviewNoteStyle`).
- **Facts line.** A dot now appears only between two facts on the same row, so a wrapped row no longer ends with a "·" (`StartScreen.kt`, `FactsFlow`). The visible facts and the card's TalkBack label are unchanged.
- **Alignment.** The notification line lost its 4 dp nudge and now sits on the column edge with the card, the headline and the caption.
- **Wide single column (612 and 801 dp portrait).** The preview is as tall as its fitted map, so the gaps above and below it are the 32 dp the layout sets instead of about 100 dp of empty canvas, and the caption lines up with the column instead of starting at the map's edge.
- **Focus.** The demo card shows a 3 dp ring in primary text when it has keyboard or switch focus. Material's focus layer barely showed on the green slab. No focus render was captured.

Checked, unchanged: TalkBack order and labels (card one stop, preview one image, pause button labels), 48 dp targets, the contrast pairs listed above, FICTIONAL and SIMULATED tags, no "Your own call". The card has no disabled state: its "starting" state ignores taps for one frame and shows nothing.

Left:
- **P2 7, landscape scroll:** inherent to 360 dp of height.
- **P2 8, rail labels at font 2.0:** these are Material's own component. Fixing them would mean capping the label's font scale, which works against the user's setting, so they were left.
- **P2 9, small map text on small phones:** the live call (task 4) is where the map is read.
