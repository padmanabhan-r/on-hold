# Requirements Document

> **Decision, 2 Dec 2026 (the owner):** "We dont need to save menus - we just need to see past call - we'll take off the whole saved menu angle." Earlier the same day: "It cannot just press based on the previous interaction." The engine no longer plans or dials a Saved_Route: no `SendDigits` at call creation, and every menu is heard and decided on the call. The Menu_Store is no longer read or written (the DynamoDB menus table is left in place, unused), the goal ask gets no known labels, and a line is never handed to the voice agent at the answer because of an earlier call. The requirements and tasks below on Saved_Routes, Send_Digits and the Menu_Store are kept as the record of what was built, and no longer describe the product.

## Introduction

The call engine makes On Hold place real calls. A single Node.js server places the call from the assistant's line, presses keys in the menu, waits on hold, tells a recorded message from a person, gives the notice and brings the user in from the browser. While the call runs, the server sends live Call_Events to the web app. It also serves the demo helpline: a fictional company with a two-level menu, generated hold music and a simulated agent. The demo helpline is the only company on the allow-list in this spec.

These points were settled before this spec and are not reopened here:

- **Key presses.** The assistant listens on a one-way `<Start><Stream>` and presses keys with call updates that play `<Play digits>`. `SendDigits` at call creation is used only to replay a Saved_Route. Key tones are never sent as audio. Speech to a menu is a `<Play>` of a hosted clip. The source is the press-keys spike (`docs/runs.md`, 24 Nov 2026).
- **Joining.** The user joins from the browser with Twilio's Voice JavaScript SDK, as in the ring-back spike (`docs/runs.md`, 24 Nov 2026). Ringing the user's verified phone is recorded in `tech.md` as a later opt-in. This spec does not build it.
- **US calling.** Twilio approved the business profile on 24 Nov 2026, so the error 21216 block on +1 numbers no longer applies. The line in `tech.md` that says otherwise is out of date.
- **No VAPID web push.** The Web_App alerts on the page, in the tab title and with a sound. The local `showNotification` from the `pwa` spec may stay.
- **Counters.** Cap counters are held in memory. Twilio's `TimeLimit` remains the hard backstop on every call.
- **Real-call budget.** The Real_Call_Run in Requirement 12 has a fixed budget: at most 10 calls and a hard ceiling of $1.00 of Twilio cost. Costs outside Twilio are measured but are not part of the ceiling.

The Design_Document sets these values: Call_Length_Cap, Hold_Cap, Calls_Per_User_Cap, Per_IP_Cap, Company_Concurrency_Cap, Service_Minutes_Cap, endpoint rate limits, Silence_Level, Segment_Gap, Max_Segment_Length, Model_Timeout, Recording_Phrases, Question_Silence, Confirmation_Wait, Confirmation_Limit, Agent_Gather_Limit, Route_Trust_Threshold, Retention_Period, Worst_Case_Cost, and the choice of demo tree in Requirement 9. Each value has to stay inside the bounds these requirements give. Every user-interface change in this spec goes through the Impeccable steps in `ui-design.md`: shape, build, critique and audit, then polish.

## Glossary

Menu_Tree, Call_Path, Path_Step, Active_Path, Action, Key_Action, Speech_Action, Wait_Action, Heard_Item, Goal_Label, Merge, Path_Error, Route_Finder, Saved_Route, No_Route, Trust_Score, Text_Matcher and Normal_Form have the meanings given in `.kiro/specs/menu-map/requirements.md`. Web_App, Protocol_Package, Call_Event, Event_Parser, Event_Source, Replay_Source, Recording, Demo_Company, Call_Status, Live_Map and Join_Window have the meanings given in `.kiro/specs/pwa/requirements.md`.

- **Server**: the one Node.js process in `apps/server` (`@on-hold/server`).
- **Config**: `apps/server/src/config.ts`, the Server module that reads and validates environment variables.
- **Call_Engine**: the part of the Server in `apps/server/src/calls` that runs Live_Calls.
- **Live_Call**: one outbound call the Call_Engine places, from the create-call request until the call ends.
- **Assistant_Line**: the number in the `ASSISTANT_PHONE_NUMBER` Config value.
- **Demo_Number**: the number in the `DEMO_HELPLINE_PHONE_NUMBER` Config value.
- **Demo_Helpline**: the part of the Server in `apps/server/src/demo-helpline` that answers calls to the Demo_Number as the Demo_Company.
- **Simulated_Agent**: the Demo_Helpline's stand-in for a customer-service person.
- **Allow_List**: the Server-side map from Company_Id to the Config value that holds the number to dial.
- **Anonymous_Id**: a random identifier the Server issues to a browser that has not signed in. It stands for one user.
- **App_Socket**: the WebSocket between the Server and the Web_App that carries Call_Events and join messages.
- **Live_Source**: the Web_App's Event_Source that talks to the Server over the App_Socket.
- **Listen_Stream**: a one-way Twilio Media Stream started with `<Start><Stream>` that carries only the inbound audio of a Live_Call.
- **Key_Press_Update**: a Twilio call update whose TwiML plays keys with `<Play digits>` and leaves the Listen_Stream running.
- **Send_Digits**: the `SendDigits` parameter of Twilio's create-call request.
- **Clip**: an MP3 file made by ElevenLabs text-to-speech in the Voice, stored by the Server and served over HTTPS.
- **Clip_Update**: a Twilio call update whose TwiML plays a Clip with `<Play>` and leaves the Listen_Stream running.
- **Voice**: the ElevenLabs voice of whoever speaks a Clip: the company's phone menu, the assistant or the Simulated_Agent, each chosen in `voices.ts` and overridable in Config. (1 Dec 2026, the owner's call: three voices replace one voice for every Clip, so the person who picks up sounds like someone else; `ELEVENLABS_VOICE_ID` is no longer read.)
- **Hold_Track**: the Demo_Helpline's hold audio, made of generated music with one recorded announcement in it.
- **STT**: ElevenLabs realtime speech-to-text with model `scribe_v3_live`, input format `ulaw_8000` and manual commit.
- **Fast_Model**: the model that makes the in-call decisions, Claude Sonnet 5.5 (`claude-sonnet-5-5`) with thinking off, as named in `tech.md`.
- **Planning_Model**: Claude Sonnet 5.5 (`claude-sonnet-5-5`), as named in `tech.md`.
- **Frame**: 20 milliseconds of inbound call audio.
- **Silence_Gate**: the Server's local check that marks each Frame silent or not silent from its level alone.
- **Segment**: a run of Frames that the Silence_Gate starts at a non-silent Frame and ends after Segment_Gap of silent Frames, or at Max_Segment_Length.
- **Recording_Or_Person_Check**: the Call_Engine step that labels a Segment heard on hold as `recording`, `person` or `unsure`, or hands the Segment to the menu step in Requirement 6.
- **Recording_Phrases**: a fixed list of phrases that only recordings say, set by the Design_Document, for example "your call is important to us", "please continue to hold" and "calls may be recorded".
- **Confirmation_Clip**: the Clip "Hello, one moment please."
- **Question_Silence**: the run of silent Frames, about 1 second long, that has to follow a question for the question to confirm a person; the Design_Document sets the exact length.
- **Confirmation_Wait**: the time, about 3 seconds, after the Confirmation_Clip ends within which a new Segment has to start to confirm a person; the Design_Document sets the exact value.
- **Confirmation_Limit**: the most times the Call_Engine plays the Confirmation_Clip during one hold; the Design_Document sets the number.
- **Call_Length_Cap**: the longest a Live_Call may last, counted from its create-call request; the Design_Document sets the value.
- **Hold_Cap**: the longest a Live_Call to a Company_Id other than `demo-helpline` may stay on hold; the Design_Document sets the value.
- **Hand_Over**: the Call_Engine's steps from the person detected Call_Event until the user joins or the Live_Call ends (Requirement 8).
- **Notice**: the text of the `DEMO_NOTICE` constant in the Protocol_Package, spoken to the person who answers.
- **Objection**: a reply to the Notice that refuses the call or asks for transcription to stop, as judged by the Fast_Model.
- **Automated_Answer**: the Clip "I'm an automated assistant calling for a customer."
- **Apology**: the text of the `DEMO_APOLOGY` constant in the Protocol_Package.
- **Browser_Leg**: the Twilio call leg that rings the Web_App through the Voice JavaScript SDK.
- **Access_Token**: the Twilio access token the Server gives the Web_App so that the Browser_Leg can ring it.
- **Cap**: one of the limits in Requirement 10.
- **Off_Switch**: a Config value that, when on, makes the Server refuse every new Live_Call.
- **Call_Record**: the Server's stored record of one Live_Call.
- **Cost_Line**: one measured quantity of a Live_Call with its price: Twilio minutes per leg, stream minutes, Twilio speech recognition, STT seconds, text-to-speech characters, or input and output tokens for one model.
- **Worst_Case_Cost**: the most Twilio can charge for one call in the Real_Call_Run: both legs at `TimeLimit` 240, the stream with Twilio's one-minute minimum, the Browser_Leg, and Twilio's speech recognition for the Simulated_Agent's `<Gather input="speech">`. It holds no cost outside Twilio.
- **Agent_Gather_Limit**: the most speech Gathers the Simulated_Agent runs on one call; the Design_Document sets the number.
- **Masked_Number**: a phone number with every digit except at most the last two replaced by `*`.
- **Menu_Store**: the Server's storage of Menu_Trees, one per Company_Id or per demo tree as Requirement 9 sets.
- **Engine_Input**: one input to the Call_Engine: a Twilio event, an audio Frame, an STT result, a model answer, a Web_App message or a clock tick.
- **Provider_Fake**: a stand-in for Twilio, ElevenLabs, Anthropic or DynamoDB at the `apps/server/src/providers` boundary.
- **Call_Fixture**: a recorded demo helpline call, kept in two places. Its text transcript and timings (events, with no numbers) live under `packages/protocol`, so the web replay and the server share them. Trimmed audio from our own Demo_Helpline calls lives in `apps/server/test/fixtures/calls/<fixture-name>/` as `audio.ulaw`, `events.jsonl` and `README.md`, with each audio file under 1 MB.
- **Fixture_Clip**: a short μ-law audio clip from the Demo_Helpline with its recorded STT result.
- **Replay_Runner**: the test runner that replays Call_Fixtures through the Call_Engine with Provider_Fakes.
- **Safety_Property**: one of the six fast-check properties in Requirement 11.
- **Safety_Reviewer**: a Kiro custom agent in `.kiro/agents/` that checks a diff against `safety.md`.
- **Commit_Guard**: a Kiro PreToolUse hook that checks staged files before a `git commit` runs.
- **Replay_Hook**: a Kiro PostFileSave hook that runs the Replay_Runner.
- **Stop_Gate**: a Kiro Stop hook that runs the Replay_Runner and the Safety_Properties when the agent ends a turn.
- **Real_Call_Run**: the real calls placed by hand while this spec is built, under the budget in Requirement 12.
- **Design_Document**: `.kiro/specs/call-engine/design.md`.

## Requirements

### Requirement 1: Steering and shared text match the decisions

**User Story:** As the developer, I want the steering files and shared constants to state what was decided and measured, so that later sessions build on facts rather than open questions.

#### Acceptance Criteria

1. THE `tech.md` steering file SHALL state that the Call_Engine listens through a Listen_Stream, presses keys by Key_Press_Update, uses Send_Digits only to replay a Saved_Route when a Live_Call is created, and speaks to a menu only by Clip_Update.
2. THE `tech.md` steering file SHALL state that key tones are sent as audio on no stream, citing the 0 of 6 result recorded in `docs/runs.md` on 24 Nov 2026.
3. THE `tech.md` steering file SHALL state that the user joins from the browser by default, that the Browser_Leg rings only while a Web_App page is open, and that ringing the user's verified phone is a later opt-in that is not built yet.
4. THE `tech.md` steering file SHALL replace the error 21216 limit with a line saying that the business profile was approved on 24 Nov 2026 and that calls to +1 numbers are allowed, and SHALL keep the 21216 reference link.
5. THE `tech.md` steering file SHALL describe the Silence_Gate in place of the silence, music and speech check, SHALL drop Web Push (VAPID), and SHALL state that Cap counters are held in memory and that a Server restart resets them.
6. THE `tech.md` steering file SHALL be at most 50 lines long, SHALL have no "Open decisions" section, and SHALL keep the reference link for every outside fact it still states.
7. THE Protocol_Package SHALL define `DEMO_NOTICE` as "Hi, I'm an automated assistant calling for a customer, who'll join in a moment. This call may be transcribed." (owner's wording, 2 Dec 2026), and every Recording that quotes the Notice SHALL use that constant.
8. THE `.env.example` file SHALL list `TWILIO_API_KEY_SID`, `TWILIO_API_KEY_SECRET` and `ELEVENLABS_VOICE_ID` with empty values, and SHALL drop the three `WEB_PUSH_` entries. (1 Dec 2026: `ELEVENLABS_VOICE_ID` is replaced by the three optional voice IDs; see Voice.)
9. THE `tech.md` steering file SHALL state, in its voice line, that one ElevenLabs voice is chosen by its ID in Config, naming the Design_Document's choice and its reason with the reference link, that Clips are stored as MP3 and played with `<Play>`, and that `ulaw_8000` is used only for the inbound STT feed and fixtures.
10. THE `tech.md` steering file SHALL state, in one line, that until deploy Menu_Trees are JSON files on the Server and Cap counters and Call_Records are held in memory, and that they move to DynamoDB at deploy.

### Requirement 2: Demo helpline menu and voice

**User Story:** As a hackathon judge, I want to call a fictional company with a real phone menu, so that I can see the whole flow without involving a real company.

#### Acceptance Criteria

1. WHEN the Demo_Helpline answers a call, THE Demo_Helpline SHALL play, in order, a Clip whose first sentence states that the Demo_Company is a fictional company, then `DEMO_GREETING`, then the main menu prompt.
2. THE Demo_Helpline SHALL take every menu prompt, menu option, queue message and hold message from the Protocol_Package's Demo_Company constants, with two menu levels: `DEMO_MAIN_MENU`, and then `DEMO_BILLING_MENU` after key 2.
3. THE Demo_Helpline SHALL accept menu choices only as key presses collected with TwiML `<Gather input="dtmf">`. (1 Dec 2026, the owner's call: after billing key 1 the Demo_Helpline also asks `DEMO_REASON_PROMPT` with `<Gather input="speech dtmf">`, so the demo shows the assistant answering a menu out loud; it notes an answer with `DEMO_REASON_NOTED`, asks once more if nothing is said, and then plays the queue either way.)
4. IF the caller presses a key that the current menu does not offer, or presses no key before the Gather times out, THEN THE Demo_Helpline SHALL play the current menu once more.
5. IF the caller again presses a key that is not offered, or presses no key, after that one repeat, THEN THE Demo_Helpline SHALL play the main menu.
6. WHEN the caller chooses an option that leads to no further menu or queue in the Demo_Company constants, THE Demo_Helpline SHALL play a Clip naming the option and saying that the line is closed in this demo, and SHALL then play the main menu.
7. THE Demo_Helpline SHALL speak every Clip in the Voice.
8. THE Server SHALL generate each Demo_Helpline Clip as MP3 once, store the file, and serve the file over HTTPS under the `PUBLIC_BASE_URL` Config value.
9. WHEN a stored Clip exists for the same text and Voice, THE Server SHALL serve the stored Clip and SHALL make no ElevenLabs request for that text.
10. WHEN the Server points the Demo_Number's voice URL at the Demo_Helpline, THE Server SHALL find the Demo_Number by exact match on the `DEMO_HELPLINE_PHONE_NUMBER` Config value, re-read that number immediately before the write, change only that number's voice URL, and keep the voice URL that was there before.
11. WHEN the Real_Call_Run or a Server session that changed the voice URL ends, THE Server SHALL restore the Demo_Number's voice URL to the value it kept before its first write.
12. IF the exact-match lookup finds no number equal to the Demo_Number, THEN THE Server SHALL write to no Twilio number and SHALL stop with an error that names the `DEMO_HELPLINE_PHONE_NUMBER` variable and not its value.

### Requirement 3: Demo helpline hold and simulated agent

**User Story:** As a hackathon judge, I want the demo call to put me on hold and then reach an agent within about a minute, so that I see the moment a person answers without a long wait.

#### Acceptance Criteria

1. WHEN the caller presses 2 in the main menu and then 1 in the billing menu, THE Demo_Helpline SHALL play `DEMO_QUEUE_INTRO` and then the Hold_Track.
2. THE Hold_Track SHALL last 30 to 45 seconds, SHALL hold music generated once with ElevenLabs Eleven Music and stored on the Server, and SHALL have one announcement, the first text in `DEMO_HOLD_MESSAGES` spoken in the Voice, partway through the music.
3. WHEN the Hold_Track ends, THE Demo_Helpline SHALL connect the Simulated_Agent, which SHALL speak `DEMO_AGENT_GREETING`.
4. WHEN a caller presses 2 and then 1 at the first menu prompts, THE Demo_Helpline SHALL connect the Simulated_Agent within 75 seconds of answering the call.
5. WHILE the Simulated_Agent is on the call, THE Simulated_Agent SHALL collect each caller turn with TwiML `<Gather input="speech">` and answer it with a reply of at most two sentences, written by the Fast_Model and spoken as a Clip in the Voice. (1 Dec 2026, the owner's call: the Simulated_Agent is now an ElevenLabs agent connected by `<Connect><Stream>` after the hold, with natural turn-taking, the same rules and greeting, and a 120 s limit; this `<Gather>` loop is its fallback when the agent can't be reached.)
6. WHEN the caller asks whether the Simulated_Agent is a person, a real agent or a bot, THE Simulated_Agent SHALL say that it is a simulated agent of a fictional company.
7. THE Simulated_Agent SHALL ask for no card number, date of birth, identity number or password, and SHALL offer no sale.
8. WHEN 120 seconds have passed since `DEMO_AGENT_GREETING` began, or the caller says goodbye, or two Gathers in a row return no speech, or the Simulated_Agent has run the Agent_Gather_Limit of speech Gathers, THE Simulated_Agent SHALL say one polite goodbye sentence and end the Demo_Helpline's leg of the call.
9. IF the Fast_Model returns no valid reply within the Model_Timeout, THEN THE Simulated_Agent SHALL play a stored Clip asking the caller to say that again.

### Requirement 4: One server process and live events

**User Story:** As a user, I want the page to show my real call as it happens, so that I can watch the menu map draw itself while the call runs.

#### Acceptance Criteria

1. THE Server SHALL run as one Node.js 24 process that serves HTTP, Twilio webhooks, Twilio Media Stream WebSockets and the App_Socket.
2. THE Config SHALL be the only Server module that reads environment variables.
3. IF a variable the Server needs, including `TWILIO_API_KEY_SID`, `TWILIO_API_KEY_SECRET` and `ELEVENLABS_VOICE_ID`, is missing or malformed at startup, THEN THE Server SHALL refuse to start and print the variable's name and not its value. (1 Dec 2026: `ELEVENLABS_VOICE_ID` is no longer needed; the voice IDs are optional and checked only when set.)
4. WHEN a Twilio webhook request or a Twilio Media Stream WebSocket connection arrives, THE Server SHALL validate its `X-Twilio-Signature` header against the `TWILIO_AUTH_TOKEN` Config value and the public URL of the request.
5. IF the `X-Twilio-Signature` check fails or the header is missing, THEN THE Server SHALL answer with HTTP status 403, or close the WebSocket, and SHALL act on nothing in the request.
6. THE Server SHALL send over the App_Socket only Call_Events that the Event_Parser accepts, each with the Live_Call's call identifier and a sequence number that starts at 0 and rises by 1.
7. THE Server SHALL send a Live_Call's Call_Events only to App_Sockets that present the Anonymous_Id that started the Live_Call.
8. WHEN the Web_App reconnects the App_Socket with a call identifier and the last sequence number it received, THE Server SHALL send that Live_Call's later Call_Events in sequence order.
9. THE Web_App SHALL use the Live_Source as its Event_Source in place of the Replay_Source.
10. THE Server SHALL keep every API key, auth token, API key secret and phone number out of every response to a browser, and SHALL write phone numbers to logs only as Masked_Numbers.
11. WHEN a Live_Call ends, THE Call_Engine SHALL send one summary Call_Event of at most 60 words, written by the Planning_Model from the call's transcript lines and Call_Path.
12. IF the Planning_Model returns no summary within the Model_Timeout, THEN THE Call_Engine SHALL send a summary Call_Event built from the Call_Path and the final Call_Status.

### Requirement 5: Placing a call

**User Story:** As a user, I want to pick a company and type my reason, so that the assistant calls that company for me and goes straight to the right department when it knows the way.

#### Acceptance Criteria

1. WHEN the Server receives a start request, THE Server SHALL accept it only if it holds exactly the fields `companyId` and `reason`, and the reason is 1 to 200 characters after leading and trailing whitespace is removed.
2. IF a start request has any other field, or a reason outside 1 to 200 characters, THEN THE Server SHALL refuse it with HTTP status 400 naming the field, and SHALL place no call. (1 Dec 2026, the owner's decision: a start request may also carry an optional `accountNumber`, the caller's account or reference number, checked by `checkAccountNumber`; one the check refuses is refused the same way, naming `accountNumber`.)
3. THE Allow_List SHALL hold only the Company_Id `demo-helpline`, mapped to the `DEMO_HELPLINE_PHONE_NUMBER` Config value.
4. IF the start request's Company_Id is not on the Allow_List, THEN THE Server SHALL refuse the start request and place no call.
5. WHEN the Call_Engine is about to send a create-call request, THE Call_Engine SHALL look up the Company_Id on the Allow_List at that moment and use the number from that lookup as the request's only `To` value.
6. THE Call_Engine SHALL send every create-call request with the Assistant_Line as `From` and with `TimeLimit` set to the Call_Length_Cap.
7. WHEN a start request is accepted, THE Call_Engine SHALL get one Goal_Label for the reason from the Planning_Model before dialling, and SHALL send a call started Call_Event carrying that Goal_Label, or `unknown` in the case of criterion 12.
8. WHEN the Route_Finder returns a Saved_Route made only of Key_Actions with a Trust_Score at or above the Route_Trust_Threshold, THE Call_Engine SHALL create the Live_Call with Send_Digits holding that route's keys and the pauses the Design_Document sets. (1 Dec 2026: a Saved_Route that starts with Key_Actions and then needs speech, such as the demo's spoken reason, sends its leading keys; the Call_Engine answers the rest live from the prompt where the keys end, and reaching that prompt does not count as the route failing to land under 10.)
9. WHEN the Route_Finder returns No_Route, or a Saved_Route below the Route_Trust_Threshold or with an Action that is not a Key_Action, THE Call_Engine SHALL create the Live_Call without Send_Digits and work through the menu as Requirement 6 sets.
10. IF, after a Send_Digits route, the Call_Engine hears a menu prompt that the Text_Matcher does not match to the route's next Heard_Item, THEN THE Call_Engine SHALL work through the menu from that prompt as Requirement 6 sets.
11. IF Twilio refuses a create-call request, THEN THE Call_Engine SHALL send a call ended Call_Event with Call_Status `cut_off`, log Twilio's error code, and place no further call for that start request.
12. IF the Planning_Model gives no Goal_Label within the Model_Timeout, THEN THE Call_Engine SHALL create the Live_Call without Send_Digits, work through the menu as Requirement 6 sets, and take the Goal_Label from the reason of the Fast_Model's first Key_Action, or set it to `unknown` when there is none.

### Requirement 6: Working through the menu

**User Story:** As a user, I want the assistant to press the right keys for my reason, so that I reach the right department without listening to the menu.

#### Acceptance Criteria

1. WHEN a Live_Call connects, THE Call_Engine SHALL start one Listen_Stream and keep that Listen_Stream running until the Hand_Over in Requirement 8 stops it.
2. THE Call_Engine SHALL send each Segment's Frames to STT and commit STT at the end of the Segment.
3. WHEN STT returns committed text for a Segment heard before the Live_Call is on hold, THE Call_Engine SHALL send a menu heard Call_Event with that text and STT's confidence, and SHALL ask the Fast_Model for the next Action.
4. THE Call_Engine SHALL give the Fast_Model the reason, the Goal_Label and the Active_Path, and SHALL accept from the Fast_Model one Action with a reason of one line of at most 120 characters.
5. WHEN the Fast_Model chooses a Key_Action, THE Call_Engine SHALL press the keys by one Key_Press_Update and send a key pressed Call_Event with the keys and the Fast_Model's one-line reason.
6. THE Call_Engine SHALL make every key press through a Key_Press_Update or through Send_Digits.
7. WHEN the Fast_Model chooses a Speech_Action because the menu asks for speech and offers no key, THE Call_Engine SHALL say the phrase by one Clip_Update and send a speech said Call_Event. (1 Dec 2026, from the first real helpline call, a voice assistant that asked questions out loud: the Fast_Model also chooses a Speech_Action for any question the line asks the caller, even when a key is offered for another language, and keeps answering each new question; an answer is taken only from the caller's reason, never guessed; a phrase already said once is replaced by a request for an advisor; after two spoken answers, or when the line offers one, it asks for an advisor; asked whether it is a person, it says it is an automated assistant calling for a customer. From the second, where On Hold spoke over the line: a spoken answer waits for the line to fall quiet (`QUIET_BEFORE_SPEAKING_MS`, at most `SPEAK_WAIT_CAP_MS`) before its Clip_Update, and only then sends speech said; what the line began saying before the answer finished playing is kept as a transcript line and never answered again; and an answer still waiting when the line begins something new is dropped and the Fast_Model is asked again with everything heard. Key_Actions are unchanged. From the third, Marriott, where the engine answered announcements, asked for an advisor again and again and answered the agent with speech: the Fast_Model answers only a question or request put to the caller, never a statement, an offer made without a question or an advert; it answers the question asked, briefly and truthfully, from the reason ("No, thank you.", "I'm not sure."); an optional survey or callback gets a Wait_Action; the Call_Engine never says the same sentence twice, says a request for a person again only when the line did not understand or asks again what is needed, and at most `AGENT_ASK_LIMIT` (2) times a call, taking the request out of any other answer; and the Fast_Model may judge that a live person has picked up during the menu, which starts the recording-or-person confirmation and the Hand_Over, never speech. Later on 1 Dec 2026, the owner's decision after the Marriott call: on a real company's line, the first Speech_Action for a talking voice assistant hands the line to an ElevenLabs voice agent instead of a Clip_Update; the agent opens with that phrase and carries the conversation on with natural turn-taking, under the same rules as the spoken answers above (`calls/voice-agent.ts`). While it has the line the Call_Engine keeps listening and asking the Fast_Model, but leaves speech and keys to it; a queue, an Account_Number request, a person or any call update of the engine's own takes the line back. If ElevenLabs can't take the line within `VOICE_AGENT_CONNECT_TIMEOUT_MS`, the Call_Engine says the phrase itself and answers the rest of that call itself; the demo helpline's spoken step is always answered by the Call_Engine. The owner's rule the same day, for both the Call_Engine and the voice agent: the first spoken answer explains the caller's problem in a natural sentence from the reason and never asks for a person; a person is asked for only at the right time (the line offers a transfer or an agent, says it cannot help, or offers self-service the caller does not need after the problem was explained, or about two exchanges got nowhere), once, politely and in context, and never in two answers in a row; the Call_Engine takes a request for a person out of a first answer, saying the reason instead when nothing else is left. And from a probe the same day, where the model answered "It's an iPhone I already own." to a choice the reason never settled: an answer says only what the reason states in so many words, never an inference, and a choice the reason does not settle gets "I'm not sure.", never one of the options.)
8. WHEN the Fast_Model judges that the heard text puts the caller in a queue, THE Call_Engine SHALL send one on hold Call_Event and listen as Requirement 7 sets.
9. IF a menu asks for a card number, date of birth, identity number, password, payment or purchase, THEN THE Call_Engine SHALL key and say none of it, even when the reason holds such data, and SHALL choose a Wait_Action or an option that leads to a person. (1 Dec 2026: WHEN a menu asks for an account, reference, customer or membership number and the caller gave an Account_Number for this call, THE Call_Engine SHALL key it, or say it when it holds letters, and SHALL never store, log, transcribe, summarise or send it to a model; see safety.md, "The account or reference number".)
10. WHEN a Path_Step completes, THE Call_Engine SHALL Merge the Active_Path into the Menu_Tree in the Menu_Store.
11. IF the Merge returns a Path_Error, THEN THE Call_Engine SHALL log the error's reason and Path_Step index and continue the Live_Call.
12. IF the Fast_Model returns no valid Action within the Model_Timeout, THEN THE Call_Engine SHALL take a Wait_Action and act on the next committed Segment.

### Requirement 7: Listening on hold and telling a recording from a person

**User Story:** As a user, I want the assistant to tell hold music and recorded messages from a real person at low cost, so that I am alerted only when someone is there and a long hold stays cheap.

#### Acceptance Criteria

1. THE Silence_Gate SHALL cut inbound audio into Frames, decode each Frame from 8 kHz μ-law to 16-bit PCM, and mark the Frame silent when its level is below the Silence_Level.
2. THE Silence_Gate SHALL decide from Frame level alone, with no voice-activity detector and no music detector.
3. THE Call_Engine SHALL send to STT only Frames that belong to a Segment.
4. THE Call_Engine SHALL call a model during a hold only when STT commits a new Segment.
5. WHEN STT commits a Segment while the Live_Call is on hold, THE Recording_Or_Person_Check SHALL apply steps 1 to 4 in criteria 6 to 14 in order, and stop at the first step that labels the Segment or hands the Segment to the menu step.
6. IF the Segment's Normal_Form equals the Normal_Form of a Segment heard earlier in this Live_Call, or of a hold message Heard_Item in the Menu_Tree, THEN THE Recording_Or_Person_Check SHALL label the Segment `recording` (step 1, loop check).
7. IF the Segment's Normal_Form contains the Normal_Form of one of the Recording_Phrases, THEN THE Recording_Or_Person_Check SHALL label the Segment `recording` (step 2).
8. THE Recording_Or_Person_Check SHALL give the Fast_Model the Segment and the Live_Call's earlier announcements, and SHALL accept from the Fast_Model exactly one answer of `person`, `recording`, `menu` or `unsure`, with a quoted evidence phrase for a `recording` answer (step 3).
9. IF the Fast_Model answers `recording` without an evidence phrase, or with an evidence phrase that the Segment text does not contain, or gives no valid answer within the Model_Timeout, THEN THE Recording_Or_Person_Check SHALL treat the answer as `unsure` (step 3).
10. WHEN the Fast_Model answers `recording` with an evidence phrase that the Segment text contains, THE Recording_Or_Person_Check SHALL label the Segment `recording` (step 3).
11. WHEN the Fast_Model answers `menu`, THE Recording_Or_Person_Check SHALL hand the Segment to the menu step in Requirement 6 (step 3).
12. WHEN the Fast_Model answers `unsure`, THE Recording_Or_Person_Check SHALL label the Segment `unsure`, and THE Call_Engine SHALL stay on hold and wait for the next Segment (step 3).
13. WHEN the Fast_Model answers `person`, THE Recording_Or_Person_Check SHALL label the Segment `person` only if the Segment ends in a question followed by at least the Question_Silence, or the Call_Engine plays the Confirmation_Clip by one Clip_Update and a new Segment starts within the Confirmation_Wait after the Confirmation_Clip ends (step 4, confirmation).
14. IF a `person` answer is not confirmed as criterion 13 sets, THEN THE Recording_Or_Person_Check SHALL label the Segment `unsure`, and THE Call_Engine SHALL keep the Listen_Stream running and wait for the next Segment (step 4).
15. THE Call_Engine SHALL play the Confirmation_Clip at most Confirmation_Limit times during one hold.
16. WHEN a Segment is labelled `recording`, THE Call_Engine SHALL send a transcript line Call_Event with speaker `menu` and stay on hold.
17. WHEN a Segment is labelled `person` after step 4 confirms the Segment, THE Call_Engine SHALL send a person detected Call_Event with the label's confidence and start the Hand_Over in Requirement 8.

### Requirement 8: When a person answers

**User Story:** As a user, I want to be alerted and connected the moment a person answers, with that person told what is happening, so that I can talk to them and nobody is left waiting on an empty line.

#### Acceptance Criteria

1. WHEN a person detected Call_Event is sent, THE Call_Engine SHALL start the Hand_Over by playing the Notice through one Clip_Update.
2. THE Call_Engine SHALL ring the Browser_Leg only after the Notice has finished playing.
3. IF the person's reply to the Notice is an Objection, THEN THE Call_Engine SHALL stop the Listen_Stream within 1 second, send no further Frames to STT for the Live_Call, and still ring the Browser_Leg.
4. WHEN the person asks whether the caller is a person or a machine before the user joins, THE Call_Engine SHALL play the Automated_Answer by one Clip_Update.
5. THE Call_Engine SHALL say to a person only the Confirmation_Clip, the Notice, the Automated_Answer and the Apology.
6. WHEN the Web_App asks for an Access_Token, THE Server SHALL return an HS256 JWT signed with the `TWILIO_API_KEY_SECRET` Config value, issued by the `TWILIO_API_KEY_SID` Config value, holding only the grant `voice.incoming.allow` set to true and an identity derived from the Anonymous_Id, and expiring 15 minutes after issue.
7. THE Join_Window SHALL be 30 seconds, counted from the Twilio status callback reporting the Browser_Leg as `ringing`.
8. WHEN the user accepts the Browser_Leg within the Join_Window, THE Call_Engine SHALL stop the Listen_Stream before the user's audio is bridged, send no Frame heard after the join to STT, and send a user joined Call_Event.
9. IF the Join_Window passes without the user accepting, or the Browser_Leg ends unanswered, declined or failed, THEN THE Call_Engine SHALL play the Apology by one Clip_Update, end the Live_Call, and send a call ended Call_Event with Call_Status `missed`. (1 Dec 2026, Costco call 4f9931c, owner's decision: the Join_Window stays 30 seconds from the ring, on one clock. When the user's leg rings, the Call_Engine sends a join_window_opened Call_Event carrying the window's length, one constant shared with the Web_App, and the page counts down from it, never from the person. When the window passes, the Apology says "I'm sorry, the customer isn't available right now, so I'll end the call here. Thank you for your time, and goodbye." STT stops, but the Listen_Stream runs on so a page listening in hears the Apology; the Live_Call ends, with the call ended Call_Event, when the Apology's clip ends, when the line hangs up, or after 15 seconds at most.)
10. WHEN a person detected Call_Event arrives, THE Web_App SHALL show the page alert, set the tab title to a text saying a person answered, and play a short sound once.
11. IF the browser blocks the alert sound, THEN THE Web_App SHALL still show the page alert and the tab title.
12. WHILE a Live_Call is in a Call_Status before `joined`, THE Web_App SHALL show a line telling the user to keep the page open so that the call can ring there.

Take over and hand back (added 1 Dec 2026, the owner's request):

13. WHEN the user asks to take over a Live_Call during the menu or the hold, before a person is detected, THE Call_Engine SHALL stop the Listen_Stream and STT, press no further key, and ask no model about the call before ringing the user the way a join does, with no Notice and no Join_Window; WHEN the user's leg answers, THE Call_Engine SHALL send a user took over Call_Event.
14. WHILE the user has the line after a take-over, THE Call_Engine SHALL send no Frame to STT, play no clip, press no key, and merge nothing into the Menu_Store; the user's own key presses go down their leg and never reach the Server, so the Call_Path stops at the take-over and nothing after it is merged for the rest of the call.
15. WHEN the user hands a taken-over call back, or a take-over's leg ends before the user answered, THE Call_Engine SHALL end the user's leg, start a new Listen_Stream once that leg has ended, send a handed back Call_Event, and wait again from the hold (or, if the user never reached the line, from where the call was), so that a person who answers later gets the whole of Requirement 8.
16. IF the user's leg ends while they have the line and they did not hand the call back, THEN THE Call_Engine SHALL end the Live_Call with Call_Status `ended`.
17. THE Call_Engine SHALL accept a take-over or a hand-back only from the Anonymous_Id that started the Live_Call, never after a person-answered join, and at most `TAKE_OVER_LIMIT` (3) take-overs a call; the Call_Length_Cap still applies, and the Hold_Cap counts again from a hand-back.

### Requirement 9: Saved menus and the demo tree

**User Story:** As a hackathon judge, I want my first demo call to draw the menu map and a later one to go straight to the right department, so that I see both halves of the product.

#### Acceptance Criteria

1. THE Menu_Store SHALL keep every Menu_Tree across a Server restart.
2. WHEN a Live_Call ends, THE Call_Engine SHALL have merged every completed Path_Step of the Live_Call, including the final outcome, into the Menu_Store.
3. WHEN an Anonymous_Id with no earlier demo call starts a call to `demo-helpline`, THE Call_Engine SHALL work through the menu by Key_Press_Updates, so that one menu heard Call_Event arrives for the main menu and one for the billing menu.
4. WHEN an Anonymous_Id whose earlier demo call reached the queue starts another call to `demo-helpline`, THE Call_Engine SHALL create the Live_Call with Send_Digits from the Saved_Route.
5. THE Design_Document SHALL choose between a fixed saved demo tree and a demo tree rebuilt for each Anonymous_Id, and SHALL show that criteria 3 and 4 hold for every Anonymous_Id on every date up to and including 30 Jan 2027.
6. WHEN one Anonymous_Id's demo call changes a demo tree, THE Call_Engine SHALL leave the behaviour in criteria 3 and 4 unchanged for every other Anonymous_Id.

### Requirement 10: Caps, identity, records and cost

**User Story:** As the service owner, I want hard limits and a measured cost for every call, so that the service stays free for judges until 30 Jan 2027 without running up a bill or flooding a helpline.

#### Acceptance Criteria

1. WHEN a browser without a valid Anonymous_Id makes a request, THE Server SHALL issue a new random Anonymous_Id of at least 128 bits in an `HttpOnly`, `Secure`, `SameSite=Strict` cookie.
2. WHILE an Anonymous_Id has a Live_Call that has not ended, THE Server SHALL refuse every other start request from that Anonymous_Id.
3. IF a start request would pass the Calls_Per_User_Cap for its Anonymous_Id, the Per_IP_Cap for its IP address, the Company_Concurrency_Cap of at most 2 Live_Calls to one Company_Id, the Service_Minutes_Cap for the day, or an endpoint rate limit, THEN THE Server SHALL refuse it with a refusal that names the Cap and the time it resets, and SHALL place no call.
4. WHERE the Off_Switch is on, THE Server SHALL refuse every start request with a refusal that names the Off_Switch.
5. THE Protocol_Package's start refusal type SHALL name each Cap in criteria 2 to 4 and the Off_Switch.
6. THE Server SHALL hold Cap counters in memory and reset the daily counters at 00:00 UTC.
7. WHERE the Live_Call's Company_Id is not `demo-helpline`, WHEN the Live_Call has been on hold for the Hold_Cap, THE Call_Engine SHALL end the Live_Call and send a call ended Call_Event with Call_Status `ended`.
8. WHEN a Live_Call ends, THE Call_Engine SHALL store a Call_Record holding the Company_Id, Goal_Label, reason, final Call_Status, hold seconds, transcript lines, summary and Cost_Lines, with no phone number and no audio.
9. WHEN Twilio's usage records price a Live_Call's legs and streams, THE Server SHALL update that Call_Record's Cost_Lines with the priced values, and until then SHALL label the Twilio Cost_Lines as estimates.
10. THE Server SHALL delete each Call_Record's transcript lines at the end of the Retention_Period, which SHALL be at most 30 days.
11. THE Server SHALL store no audio of a Live_Call.

### Requirement 11: Tests that run with no keys

**User Story:** As the developer, I want the safety rules and the call flow checked in CI with no keys and no network, so that a change that breaks either one fails before it is committed.

#### Acceptance Criteria

1. THE test suite SHALL check six Safety_Properties with fast-check over generated sequences of Engine_Inputs, run against the real Call_Engine with only Provider_Fakes replaced.
2. THE first Safety_Property SHALL check that a number not on the Allow_List is never dialled: every create-call request's `To` is the Allow_List number for its Company_Id looked up at the moment of sending, every create-call request's `From` is the Assistant_Line, and the Call_Engine dials no other number.
3. THE second Safety_Property SHALL check that the Notice always plays before the user is connected: no Browser_Leg is rung or bridged before the Notice has finished playing on that Live_Call.
4. THE third Safety_Property SHALL check that nothing is transcribed after the user joins: no Frame reaches STT after the user joins or after an Objection.
5. THE fourth Safety_Property SHALL check that no call outlives its cap: every create-call request sets `TimeLimit` no greater than the Call_Length_Cap, no Live_Call is still live in the Call_Engine's state once the Call_Length_Cap has passed since its create-call request, and no Live_Call to a Company_Id other than `demo-helpline` is still live once it has been on hold for the Hold_Cap.
6. THE fifth Safety_Property SHALL check that a user never has two live calls: at no moment does one Anonymous_Id have more than one Live_Call, or one Company_Id more than the Company_Concurrency_Cap.
7. THE sixth Safety_Property SHALL check that a full phone number never reaches a log: no log line, Call_Event, App_Socket message or Call_Record holds a phone number other than as a Masked_Number.
8. WHEN a Safety_Property fails, THE developer SHALL keep its shrunk counterexample as a regression test in `apps/server/test/regressions/`.
9. THE test suite SHALL hold example tests for the Silence_Gate and the Recording_Or_Person_Check on Fixture_Clips of hold music, a recorded announcement, silence and the Simulated_Agent's greeting, expecting no Segment for silence, `recording` for the announcement, no `person` label for the music, and `person` for the greeting after step 4 confirms it.
10. THE test suite SHALL hold an example test in which the Join_Window passes without a join, expecting the Apology to play, the Live_Call to end and a call ended Call_Event with Call_Status `missed`.
11. THE Replay_Runner SHALL replay every Call_Fixture through the real Call_Engine with Provider_Fakes at the `apps/server/src/providers` boundary, with no keys and no network, on every CI run.
12. IF a replay presses a key other than the one its Call_Fixture expects, misses a person the Call_Fixture holds, or labels a Segment `person` before the Simulated_Agent's greeting, THEN THE Replay_Runner SHALL fail and name the Call_Fixture and the Segment.
13. THE Call_Fixtures and Fixture_Clips SHALL come only from calls to the Demo_Helpline, SHALL hold no phone number and no key, and SHALL be under 1 MB per audio file.

### Requirement 12: Kiro guards and the real-call checkpoint

**User Story:** As the developer, I want Kiro to block unsafe commits, re-run replays as I work, and keep real calls inside a fixed budget, so that the call engine is shown working on a real call without risk or surprise cost.

#### Acceptance Criteria

1. THE Safety_Reviewer SHALL use only read-only tools, check a given diff against each rule in `safety.md`, and return either a pass or findings that each name the rule and the file and line.
2. WHEN a shell command that runs `git commit` is about to run and a staged file is a `.env` file, holds a phone number that is not a Masked_Number, or holds a value shaped like an API key or token, THE Commit_Guard SHALL exit with code 2 and print one line naming the file and not the matched value.
3. WHEN a file under `apps/server/src/` or `apps/server/test/fixtures/` is saved, THE Replay_Hook SHALL run the Replay_Runner and write the result to a log file.
4. WHEN the agent ends a turn after files under `apps/server/` changed, THE Stop_Gate SHALL run the Replay_Runner and the Safety_Properties and, if any fails, block the stop with the names of the failing tests.
5. IF the Stop_Gate has blocked two stops in a row in one session, THEN THE Stop_Gate SHALL allow the next stop.
6. THE Real_Call_Run SHALL place at most 10 Live_Calls, each with `TimeLimit` 240, each from the Assistant_Line to the Demo_Number and dialling nothing else but its own Browser_Leg, with no automatic retry of a failed call.
7. WHEN a call in the Real_Call_Run is about to be placed, THE Real_Call_Run SHALL add the Twilio-priced cost of the run's calls so far, the Worst_Case_Cost for each placed call that Twilio has not yet priced, and the Worst_Case_Cost for the call about to be placed, and SHALL place the call only if that total is at most $1.00.
8. IF the total in criterion 7 is above $1.00, THEN THE Real_Call_Run SHALL place no call, stop, and report the total and its parts.
9. WHEN a call in the Real_Call_Run ends, THE developer SHALL log it in `docs/runs.md` with date, target, attempt number, result and measured cost, both Twilio's and the Cost_Lines outside Twilio, and with no phone number.
10. THE Real_Call_Run SHALL include at least one call that works through the Demo_Helpline menu, reaches the Simulated_Agent and is joined from the browser, recorded in `docs/runs.md` as successes out of attempts.
11. THE Real_Call_Run SHALL measure the cost of a held minute from the Cost_Lines of its calls' hold time, record it in `docs/runs.md` with the hold seconds it was measured over, and label any part that was not measured as an estimate.
