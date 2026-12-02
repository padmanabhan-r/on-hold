# Requirements Document

> **Decision, 2 Dec 2026 (the owner):** "We dont need to save menus - we just need to see past call - we'll take off the whole saved menu angle." Earlier the same day: "It cannot just press based on the previous interaction." The Saved menus screen and its tab are removed, and the app no longer stores menu trees. The live map and a past call's map are each built from an empty tree and that call's own path. Past calls is the only place to look back; Forget past calls also clears any tree an older version stored. Old `/app/saved` links open Past calls. The requirements and tasks below on saved menus are kept as the record of what was built.

## Introduction

The `pwa` spec builds On Hold's installable web app (`apps/web`) and the call event types it reads (`packages/protocol`). Until the call engine exists, the app runs on recorded demo calls to a fictional company, played back in the browser. No phone call is placed and no server is needed.

The screens read call events from one source interface. A replay of a recorded call is the only source in this spec. The server's WebSocket replaces it in the `call-engine` spec without changing the screens.

The menu map is the hero of the Live call screen. The app updates the company's tree with `merge` and draws it from `buildMapView`, both from `@on-hold/menu-map`, used as it is. The visual direction is The Table Buzzer (`apps/web/.impeccable/surfaces/src.md`). The accessibility target is WCAG 2.2 AA.

Settled for this spec:
- The demo company's name and its spooky phone menu are invented in the first task. The demo helpline built later uses the same name and menu. These requirements call it the Demo_Company.
- Join does not assume how the user joins (phone bridge, browser, or both; open decision 2 in `tech.md`).
- The Join_Window is 30 seconds, held in one constant (JOIN_WINDOW_SECONDS in the Protocol_Package) used by the server and the Web_App.
- Tests are example tests (Vitest and Testing Library). Tree logic is already covered by the menu-map property tests.

Out of scope: the server, real calls, real web push (VAPID), server storage, sign-in and phone verification.

## Glossary

Company_Id, Time_Value, Menu_Tree, Node, Edge, Branch, Action, Key_Action, Call_Path, Path_Step, Merge, Map_View, Map_View_Builder, Active_Path, Path_Error, Last_Confirmed, Route_Finder, Saved_Route, No_Route, Serializer, Loader, Load_Error, Goal_Label, Limit_Report, Collision_Report, Workspace, CI_Workflow and Phone_Number_Check have the meanings given in `.kiro/specs/menu-map/requirements.md`.

- **Web_App**: the installable web app in `apps/web` (`@on-hold/web`).
- **Protocol_Package**: `packages/protocol` (`@on-hold/protocol`), the message types shared by server and web.
- **Call_Event**: one message about a call, of one of the types listed in Requirement 1.
- **Event_Parser**: the Protocol_Package function that turns an unknown value into a Call_Event or a parse error.
- **Event_Source**: the one interface the screens use to start a call, receive its Call_Events, join, and end the call.
- **Replay_Source**: the Event_Source that plays a Recording in the browser.
- **Recording**: a recorded demo call held as data: an ordered list of Call_Events, each with its offset in milliseconds from the start of the call. A Recording holds no audio.
- **First_Recording**: the Recording of a first call to the Demo_Company, which works through the menu.
- **Return_Recording**: the Recording of a later call to the Demo_Company that follows a Saved_Route.
- **Demo_Company**: the fictional company the Recordings call, with a Company_Id on the Web_App's company list.
- **Call_State**: the state of the call on screen, derived only from the Call_Events received and the Event_Source's connection state.
- **Call_Status**: one of `dialling`, `in_menu`, `on_hold`, `person_answered`, `joined`, `missed`, `ended`, `cut_off`.
- **Live_Map**: the drawn menu map on the Live call screen.
- **Map_List**: the text equivalent of the Live_Map: the Active_Path as an ordered list of what was heard and which Action was taken.
- **Join_Window**: the number of seconds the user has to join after a person answers.
- **Local_Store**: the Web_App's browser storage for saved Menu_Trees and Past_Calls.
- **Past_Call**: a stored record of one ended call: date, Company_Id, reason, Goal_Label, final Call_Status, hold time in seconds, and summary.
- **Service_Worker**: the Web_App's service worker.
- **Phone_Width**: a 390 by 844 CSS pixel viewport.
- **Laptop_Width**: a viewport 1280 CSS pixels wide or wider.

## Requirements

### Requirement 1: Call events

**User Story:** As a developer, I want one set of typed call events shared by server and web, so that the screens work the same on a replay and on a real call.

#### Acceptance Criteria

1. THE Protocol_Package SHALL define one Call_Event type for each of: call started (with the Company_Id), menu heard (with the prompt text), key pressed (with the keys and the assistant's reason for choosing them), speech said (with the text spoken), transcript line (with the text and a speaker of menu, assistant or simulated agent), on hold, person detected, user joined, call ended (with a final Call_Status of `ended`, `missed` or `cut_off`), and summary (with the summary text).
2. THE Protocol_Package SHALL give every Call_Event a call identifier, a Time_Value, and an integer sequence number that is 0 for the first Call_Event of a call and goes up by 1 with each later Call_Event of that call.
3. THE Protocol_Package SHALL define no Call_Event field that holds a phone number.
4. WHEN given a value that matches one of the Call_Event type definitions, THE Event_Parser SHALL return a Call_Event equal to that value.
5. IF given a value that is not an object, has an unknown type, lacks a required field, has a field of the wrong type or with a value outside its allowed set, or has a field not defined for its Call_Event type, THEN THE Event_Parser SHALL return a parse error naming at least one offending field and SHALL return no Call_Event.
6. WHEN any Call_Event in the First_Recording or the Return_Recording is turned into JSON text and that text is parsed by the Event_Parser, THE Event_Parser SHALL return a value equal to the original Call_Event.
7. THE Protocol_Package SHALL have no runtime dependency on any package other than `@on-hold/menu-map`.

### Requirement 2: One event source

**User Story:** As a developer, I want the screens to read from one source interface, so that the server's WebSocket can replace the replay without changing the screens.

#### Acceptance Criteria

1. THE Event_Source SHALL offer exactly these operations: start a call from a start request that holds only a Company_Id and a reason and no phone number, subscribe to Call_Events, subscribe to the connection state (`connected` or `lost`), join, and end the call.
2. THE Web_App's screens SHALL take Call_Events and the connection state only from the Event_Source they are given, and SHALL show the same Call_State with a test Event_Source as with the Replay_Source when both deliver the same Call_Events.
3. WHEN a call is started, THE Replay_Source SHALL deliver the Call_Events of the Recording chosen for the call (First_Recording or Return_Recording, see Requirement 8) in Recording order, each no earlier than its offset after the start request and no more than 100 milliseconds after that offset, stamped with a Time_Value read from the browser clock at delivery.
4. IF the Event_Source delivers a Call_Event whose sequence number the Web_App has already received for the same call identifier, THEN THE Web_App SHALL ignore that Call_Event and leave the Call_State unchanged.
5. IF the Event_Source reports the connection state as `lost`, THEN THE Web_App SHALL show "Connection lost, reconnecting" and keep the last Call_State on screen until the Event_Source reports `connected`, and SHALL then remove the message.
6. IF the Event_Source refuses a start request because a cap is reached, THEN THE Web_App SHALL stay on the Start screen, keep the reason line's text, and show a message naming the cap and the reset time given in the refusal.
7. WHILE the Call_Status is `person_answered`, WHEN the Web_App tells the Replay_Source to join, THE Replay_Source SHALL deliver the Recording's joined ending (user joined, then call ended with Call_Status `ended`, then summary) and no Call_Event from the `missed` ending.
8. WHEN the Web_App tells the Replay_Source to end the call, THE Replay_Source SHALL deliver no further Call_Events from the Recording and, within 100 milliseconds, deliver one call ended Call_Event with Call_Status `ended` and the next sequence number.

### Requirement 3: The recorded demo calls

**User Story:** As a judge, I want a demo call that plays the whole story in about a minute, so that I see the menu map grow and a person answer without setup.

#### Acceptance Criteria

1. THE First_Recording SHALL contain, in this order: one call started Call_Event, exactly two menu heard Call_Events each followed by exactly one key pressed Call_Event, one on hold Call_Event, and one person detected Call_Event.
2. THE First_Recording SHALL give its person detected Call_Event an offset between 45,000 and 75,000 milliseconds after its call started Call_Event's offset, and SHALL give the last Call_Event of its joined ending an offset no more than 90,000 milliseconds after its call started Call_Event's offset.
3. EACH Recording SHALL contain two endings after the person detected Call_Event: a joined ending of user joined, then call ended with Call_Status `ended`, then summary; and a missed ending of an assistant transcript line apologising to the person, then call ended with Call_Status `missed`, then summary.
4. WHEN the Call_Events of either ending of the First_Recording are converted to a Call_Path and merged into an empty Menu_Tree for the Demo_Company's Company_Id, THE Merge SHALL return a Menu_Tree with no Limit_Report and a null Collision_Report.
5. THE Recordings SHALL pass the Phone_Number_Check, SHALL hold no audio, SHALL carry only the Demo_Company's Company_Id, and SHALL name no company other than the Demo_Company.
6. EACH Recording SHALL contain, after the person detected Call_Event and before the first Call_Event of either ending, an assistant transcript line saying that an automated assistant placed this call for a customer and that the call up to this point may have been transcribed.
7. THE Web_App SHALL label the Demo_Company as fictional wherever its name is shown and its agent as simulated wherever the agent or its transcript lines are shown. WHILE a Recording plays, THE Live call screen SHALL also state that the call is a recorded demo and that no phone call is placed.

### Requirement 4: The live menu map

**User Story:** As a caller, I want to watch the company's phone menu draw itself branch by branch, so that I can see where the call is without listening to it.

#### Acceptance Criteria

1. WHEN a menu heard, on hold or person detected Call_Event arrives, completing a Path_Step of the call's Call_Path, THE Web_App SHALL, within 1 second, merge the call's Call_Path so far into the Menu_Tree loaded at call start, then set the Live_Map's Map_View to the Map_View_Builder's result for the merged Menu_Tree with that Call_Path as the Active_Path.
2. THE Web_App SHALL draw the Live_Map with React Flow (`@xyflow/react`) from the Map_View alone: exactly one drawn node per Map_View Node, with the same Node_Id, and exactly one drawn edge per Map_View Edge, with the same parent and child Node_Ids, and nothing else drawn as a node or edge.
3. WHEN the Live_Map's Map_View is replaced by one with more Nodes, THE Live_Map SHALL draw every Node_Id that was already drawn at the same x and y position in the map's own coordinates as before, whatever the user has panned or zoomed.
4. THE Live_Map SHALL label each Edge whose Action is a Key_Action with its keys in order, and SHALL mark with a ring exactly one Node, the one the Map_View marks as the Node the call is at now.
5. WHILE the Call_Status is `in_menu`, `on_hold` or `person_answered`, THE Live_Map SHALL show one line of text listing, in path order from the Start_Node, the stored text of each active Prompt_Node and the Outcome_Kind of any active Outcome_Node, separated by "›".
6. IF the Merge or the Map_View_Builder returns a Path_Error, THEN THE Web_App SHALL leave the Live_Map and the Map_List as last drawn, show "The map couldn't be updated" on the Live call screen until the next successful update, and keep updating the Call_Status, hold timer and transcript from later Call_Events.
7. WHEN the Live_Map's Map_View is set, THE Live call screen SHALL show the Map_List with one entry per Path_Step of the Active_Path, in order, each giving what was heard and the Action taken (the keys, for a Key_Action), so that the Map_List and the Live_Map show the same Active_Path.

### Requirement 5: Live call status, hold timer and transcript

**User Story:** As a caller who has put the phone down, I want to read at a glance whether I can walk away, so that I come back only when I'm needed.

#### Acceptance Criteria

1. WHEN a Call_Event arrives, THE Web_App SHALL set the Call_Status as follows: `dialling` on call started, `in_menu` on menu heard or key pressed, `on_hold` on on hold, `person_answered` on person detected, `joined` on user joined, and the call ended Call_Event's final Call_Status on call ended. Any other Call_Event SHALL leave the Call_Status unchanged.
2. THE Live call screen SHALL show the current Call_Status as a fixed text, with a different text for each of the eight Call_Status values, for example "Hold music, listening for a person" for `on_hold`.
3. WHILE the Call_Status is `on_hold`, THE Live call screen SHALL show the hold time and update it once a second. The hold time is the whole seconds from each on hold Call_Event's Time_Value to the Time_Value of the next Call_Event that changes the Call_Status, summed over the call, with the current hold counted up to now. It is shown as m:ss from 0:00 to 59:59 and as h:mm:ss from 1:00:00.
4. WHEN a transcript line Call_Event arrives, THE Live call screen SHALL replace the shown transcript line with that line's text and a label naming who said it: "Menu", "Assistant" or "Simulated agent".
5. WHILE the Call_Status is `joined`, THE Live call screen SHALL show "Transcription stopped" in place of the transcript line and SHALL show no transcript line Call_Event received after the user joined Call_Event.
6. WHEN a call ended Call_Event arrives, THE Live call screen SHALL stop the hold time and show the final Call_Status text and the total hold time in the format of criterion 3 (0:00 if the call had no hold), and, when the summary Call_Event arrives, the summary text.
7. WHILE the call has not ended, WHEN the user activates End call, THE Web_App SHALL ask for confirmation and tell the Event_Source to end the call only if the user confirms. If the user cancels, the call SHALL continue with the Call_State unchanged.

### Requirement 6: A person answers

**User Story:** As a caller, I want an alert I can't miss and a big Join button when a person answers, so that nobody is left waiting on the line.

#### Acceptance Criteria

1. WHEN a person detected Call_Event arrives, THE Live call screen SHALL show the text "A person answered", a Join control with a larger rendered area than any other control on the screen, and the seconds left in the Join_Window. The seconds left SHALL start at the Join_Window value, fall by 1 at each whole second after the Call_Event arrived while the Call_Status is `person_answered`, and never show a value below 0. (1 Dec 2026, Costco call 4f9931c: the seconds left now count from the join_window_opened Call_Event the server sends when it rings the user, not from the person detected Call_Event. Until it arrives, while the Notice plays, the panel says "Telling them you're joining…" and Join is ready: a tap is held and accepted the moment the user's leg rings. At 0 it says "Join now", and Join stays usable until the server ends the call: the page's count never closes the window. While the window is open the page rings like a phone every 3 seconds and buzzes once. The Replay_Source sends join_window_opened with the person.)
2. WHEN the user activates Join while the Call_Status is `person_answered` and more than 0 seconds are left, THE Web_App SHALL call the Event_Source's join exactly once for the call, passing no choice of how the user joins, and SHALL ignore any further activation of Join.
3. IF the Join_Window has passed since the person detected Call_Event was delivered and the Replay_Source has not been told to join, THEN THE Replay_Source SHALL play the `missed` ending: a transcript line in which the assistant apologises to the person, then a call ended Call_Event with Call_Status `missed`, then summary.
4. WHILE the Call_Status is `person_answered`, THE Live call screen SHALL show the alert through its text and through at least one element added, removed or resized compared with the `on_hold` screen, so that the alert can be told apart from the `on_hold` screen in a greyscale screenshot with sound off.
5. WHEN the user taps the Notify me control, THE Web_App SHALL request notification permission. THE Web_App SHALL make no permission request on page load or at any other moment.
6. WHERE notification permission is granted, WHEN a person detected Call_Event arrives, THE Web_App SHALL show one notification through the Service_Worker's `ServiceWorkerRegistration.showNotification`. The notification's text SHALL name the Demo_Company and the Join_Window value in seconds, and SHALL contain no phone number.
7. WHEN the user taps that notification, THE Service_Worker SHALL close it. It SHALL then focus an open Web_App window and bring it to the Live call screen, or open a new Web_App window at the Live call screen if no Web_App window is open.
8. IF notification permission is denied, the browser lacks notification support, or no Service_Worker is registered, THEN THE Web_App SHALL show "Notifications are off; keep this page open" in place of the Notify me control and show no notification, while the page alert in criterion 1 still appears.

Take over and hand back (added 1 Dec 2026, the owner's request; call-engine Req 8.13 to 8.17):

9. WHILE a live call's Call_Status is `connected`, `in_menu` or `on_hold`, and the call has been taken over fewer than `TAKE_OVER_LIMIT` times, THE Live call screen SHALL offer a Take over control under Listen in; the recorded demo SHALL NOT offer it. WHEN the user activates it, THE Web_App SHALL ask the Event_Source to take over once, stop Listen in, say it is putting the user on the line, and answer the ring that follows on this page.
10. WHEN a user took over Call_Event arrives, THE Live call screen SHALL show the Call_Status `taken_over`, end the hold the timer counts, mark on the map the node where the user took over, and show a keypad whose keys play their tones down the user's leg only (never sent to the Server, transcribed or saved), with a Hand back control saying On Hold keeps waiting and rings the user when a person answers.
11. WHEN the user activates Hand back, THE Web_App SHALL ask the Event_Source to hand back once and never hang up its own leg first; WHEN a handed back Call_Event arrives, THE Live call screen SHALL return to the hold (or to where the call was, if the user never reached the line) and offer Take over again. The map's Call_Path SHALL stop at the user took over Call_Event.

Who's talking (added 1 Dec 2026, the owner's request after the first real helpline call):

12. WHILE Listen in is on, THE Live call screen SHALL show a light for On Hold and one for the company under it, each lit by its own side's sound in the audio the page plays (timed to that audio, held briefly so it doesn't flicker), said in words as well as light, announced politely to a screen reader when it changes, and without pulsing when the device asks for reduced motion. WHEN Listen in gives no such sound, an assistant line said to the company SHALL light On Hold for about as long as the phrase takes.

### Requirement 7: Start screen

**User Story:** As a first-time visitor, I want to start a demo call with one tap, so that I reach a live call in under a minute on a phone with no instructions.

#### Acceptance Criteria

1. THE Start screen SHALL show the Try it control for the Demo_Company as the first control in reading order and the control with the largest area at Phone_Width, with text stating that the Demo_Company is fictional, its agent is simulated, and the call takes about a minute.
2. WHEN the Start screen opens, THE Start screen SHALL show an editable reason line already filled with a reason for the Demo_Company that is 1 to 200 characters long.
3. WHEN the user taps Try it, THE Web_App SHALL start a call through the Event_Source with the Demo_Company's Company_Id and the reason line's text with leading and trailing whitespace removed, and SHALL show the Live call screen within 1 second of the tap.
4. IF the reason line holds fewer than 1 or more than 200 characters after leading and trailing whitespace is removed, THEN THE Start screen SHALL disable Try it and show a message next to the reason line stating that the reason must be 1 to 200 characters.
5. THE Start screen SHALL show every company on the Web_App's company list, which holds only the Demo_Company, as its name in plain text with no logo or image.
6. WHILE a call's Call_Status is `dialling`, `in_menu`, `on_hold`, `person_answered` or `joined`, THE Start screen SHALL show a control that returns to the Live call screen in place of Try it, and SHALL offer no control that starts another call.

Note (1 Dec 2026, owner's request): the Start screen (New call) has two tabs, "Call a company" and "Try a sample call", one panel at a time. With no hash in the address and nobody signed in, the sample tab is chosen, so a first-time visitor's first control is that tab and the sample call's button is the largest control; 7.1 holds in intent with the tab before it. The reason line sits above the button that sends it. The sample tab names the demo fictional and its agent simulated; a live call takes about two minutes, the recorded one about a minute. Real companies appear only under "Call a company", which signs in first and then asks who to call, what it's about, an optional account number behind a link, and how to join. Past calls show the call's length, and time on hold only when there was a hold.

Note (1 Dec 2026, later, owner's decision after the design review): the tabs are gone. New call holds only the real-call flow (sign in, who to call, what it is about, an optional account number, how to join, Call). The sample call is a sticker on the app's frame, on every app page (the phone bar's corner, the foot of the laptop sidebar's list): "See how it works — Try a sample call", for judges and first-timers, no sign-in, about 2 minutes. One tap starts the Cobweb Lane sample with its default reason, so 7.1 holds through the sticker and the landing page's button. The recorded preview sends calls to real companies to the live app. There is no standing contact address: the contact appears on the Privacy page only.

Note (1 Dec 2026, second review, owner's words): the sticker carries no word for judges ("anybody can use this app"); its facts read "No sign-in · about a minute" on the recorded build and "about 2 minutes" on the live one. It heads each app page on a phone instead of sitting in the bar's corner, and steps aside where a page shows the sample card.

Note (1 Dec 2026, owner's decisions after the WestJet call): "Do not show the old map on a new call. Every call must have a new map." The live call screen draws only this call's path (the start and each step this call took), never an earlier call's branches, faded or not; the Saved menus screen still shows the company's whole saved tree. And: "do not show the four customer care details ... as bubbles. Show them in a drop-down list box as available customer cares": New call's "Who should On Hold call?" is a dropdown (Choose a company, the listed companies A to Z, then "Type their number instead…", which opens the number field); the call button still names the chosen company.

### Requirement 8: Saved menus, past calls and calling again

**User Story:** As a returning caller, I want the app to remember the company's menu and my past calls, so that the next call goes straight to the right department.

#### Acceptance Criteria

1. WHEN a call ends, THE Web_App SHALL store in the Local_Store, under the call's Company_Id, the Serializer's JSON text of the Menu_Tree from the call's last Merge that returned no Path_Error (or the Menu_Tree loaded at call start if no Merge did), replacing any Menu_Tree stored earlier for that Company_Id.
2. WHEN a call ends, THE Web_App SHALL store a Past_Call for it in the Local_Store holding no transcript line and no phone number, and remove the oldest stored Past_Call whenever more than 50 are stored.
3. WHEN a call starts, THE Web_App SHALL load the Menu_Tree stored for the call's Company_Id with the Loader, or use an empty Menu_Tree for that Company_Id if none is stored.
4. IF the Loader returns a Load_Error, or a stored Past_Call lacks a Past_Call field or has a field of the wrong type, THEN THE Web_App SHALL remove that entry from the Local_Store, show "A saved menu couldn't be read and was cleared" for a Menu_Tree or "A past call couldn't be read and was cleared" for a Past_Call, and carry on with an empty Menu_Tree or the remaining Past_Calls.
5. IF the Local_Store refuses a write at the end of a call, THEN THE Web_App SHALL show "Couldn't save this call on this device" and keep the call's final Call_Status, hold time and summary on the Live call screen.
6. THE Saved menus and past calls screen SHALL list by company name each Company_Id that has a stored Menu_Tree, and SHALL open a tapped company's map from the Map_View_Builder's result with no Active_Path, with no control that changes the tree, and with each Branch's Last_Confirmed shown as a date. It SHALL also list each Past_Call newest first with its date, company, reason, final Call_Status, hold time and summary.
7. IF the Local_Store holds no Menu_Tree or no Past_Call, THEN THE Saved menus and past calls screen SHALL show "No saved menus yet" in place of an empty menu list and "No past calls yet" in place of an empty past-call list.
8. WHEN the user taps Call again on a Past_Call, THE Web_App SHALL call the Route_Finder with the Menu_Tree loaded for the Past_Call's Company_Id as in criterion 3, the Past_Call's Goal_Label, and a Time_Value from the browser clock.
9. WHEN the Route_Finder returns a Saved_Route whose Actions after the Connect_Action are all Key_Actions or Wait_Actions, THE Web_App SHALL start a call with the Past_Call's Company_Id and reason that plays the Return_Recording, and SHALL show "Following the saved route" with the Saved_Route's Last_Confirmed as a date on the Live call screen.
10. IF the Route_Finder returns a No_Route, or a Saved_Route that criterion 9 does not cover, THEN THE Web_App SHALL start a call with the Past_Call's Company_Id and reason that plays the First_Recording.
11. THE Return_Recording SHALL deliver its person detected Call_Event at least 20 seconds sooner after its call started Call_Event than the First_Recording does. Its Call_Path, merged into the Menu_Tree that results from merging the First_Recording's Call_Path into an empty Menu_Tree, SHALL return no Path_Error and add no Node.
12. WHEN the user taps Forget saved data and then confirms, THE Web_App SHALL remove every Menu_Tree and Past_Call from the Local_Store.

### Requirement 9: Accessible and responsive

**User Story:** As a caller on a phone, often one-handed, or using a screen reader, I want every screen to work for me, so that I can use On Hold on my first try.

#### Acceptance Criteria

1. THE Web_App SHALL meet every WCAG 2.2 level A and AA success criterion on the Start screen, the Saved menus and past calls screen, and the Live call screen in each Call_Status.
2. THE Web_App SHALL give every control the user can activate, including the Live_Map's own controls, a touch target of at least 44 by 44 CSS pixels, except links inside a sentence of text.
3. WHEN the Call_Status changes, THE Web_App SHALL announce the new Call_Status in the same words shown on screen: `person_answered` in an assertive live region only, every other Call_Status in a polite live region, and the once-a-second hold timer and Join_Window countdown in no live region.
4. WHERE the user's device is set to reduce motion, THE Live_Map SHALL move the mark on the current Node and show new Nodes in one step each, with no transition and no looping animation.
5. THE Web_App SHALL let a keyboard-only user reach every control and the Map_List with Tab in on-screen order, activate every control, including Join, End call and the End call confirmation, with Enter or Space, see a visible focus indicator on the focused element, and leave every element with Tab or Shift+Tab.
6. WHILE the viewport is Phone_Width, THE Live call screen SHALL give the Live_Map a height of at least 338 CSS pixels (40% of 844) in each Call_Status, and the page SHALL be no wider than the viewport.
7. WHILE the viewport is Laptop_Width, THE Live call screen SHALL show the Live_Map in a main column and, to its side, a narrower column holding the Call_Status, the hold timer and the transcript.

### Requirement 10: Installable app, build and CI

**User Story:** As a developer and as a judge, I want the app installable and checked on every push, so that it opens like an app on a phone and stays working.

#### Acceptance Criteria

1. THE Web_App SHALL serve a web app manifest with the name "On Hold", the Start screen as its start URL, `standalone` display, a theme colour, and icons of 192 by 192 and 512 by 512 pixels.
2. WHEN the Web_App loads in a secure context (HTTPS, or `localhost`), THE Web_App SHALL register the Service_Worker.
3. WHEN the Service_Worker has activated after one load, THE Service_Worker SHALL serve the app shell and both Recordings from its cache, so that with the network off the Web_App opens the Start screen and plays the First_Recording through to its call ended Call_Event.
4. IF the Web_App loads outside a secure context, THEN THE Web_App SHALL not register the Service_Worker, SHALL show on the Start screen a notice that install and notifications are unavailable on this connection, and SHALL still play a recorded demo call when Try it is tapped.
5. THE Workspace SHALL include `@on-hold/web` and `@on-hold/protocol`, and a lint error, type error or failing test in either package SHALL make the root `pnpm lint`, `pnpm typecheck` or `pnpm test` exit with a non-zero code.
6. WHEN code is pushed, THE CI_Workflow SHALL run the Web_App's production build and its tests after install, with no keys and without needing network access, and SHALL fail if the build or a test fails.
7. THE repository README SHALL give one command sequence that starts the Web_App's dev server and a `cloudflared` quick tunnel to it, with the dev server accepting requests that arrive through the tunnel's HTTPS address, so that a phone opening that address loads the Web_App in a secure context.
8. WHEN code is pushed, THE Phone_Number_Check SHALL scan every committed file in `apps/web` and `packages/protocol` and fail the CI_Workflow if it finds a phone number.
