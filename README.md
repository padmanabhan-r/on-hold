<div align="center">

<img src="assets/banner.jpg" width="100%" alt="On Hold: from dialing to a real person. Two phone screens show the live menu map, one on hold and one the moment a person answers.">

# On Hold

[![Watch the demo](https://img.shields.io/badge/Watch_the_demo-2%3A58-c8281c?style=for-the-badge&logo=youtube&logoColor=white)](https://youtu.be/3QQrZcks7ww)
[![Try it live](https://img.shields.io/badge/Try_it_live-onhold.hammerlimbo.site-2fd16a?style=for-the-badge)](https://onhold.hammerlimbo.site)
[![Set up and run](https://img.shields.io/badge/Set_up_and_run-SETUP.md-1c1e21?style=for-the-badge)](SETUP.md)
[![How Kiro shaped it](https://img.shields.io/badge/How_Kiro_shaped_it-docs%2Fkiro.md-9046FF?style=for-the-badge)](docs/kiro.md)
[![Real runs](https://img.shields.io/badge/Real_runs-measured-f5a524?style=for-the-badge)](docs/runs.md)

[![Kiroween 2026](https://img.shields.io/badge/Kiroween-2026-f5a524?style=flat-square&labelColor=1c1e21)](https://kiroween.devpost.com/)
[![Category](https://img.shields.io/badge/category-Frankenstein-2fd16a?style=flat-square&labelColor=1c1e21)](#kiroween-2026)
[![Live](https://img.shields.io/badge/live-onhold.hammerlimbo.site-2fd16a?style=flat-square&labelColor=1c1e21)](https://onhold.hammerlimbo.site)
[![Status](https://img.shields.io/badge/status-working_end_to_end-2fd16a?style=flat-square&labelColor=1c1e21)](#status-and-limits)
[![Release](https://img.shields.io/badge/release-v1.0.0-2fd16a?style=flat-square&labelColor=1c1e21)](https://github.com/padmanabhan-r/on-hold/releases/tag/v1.0.0)
[![Tests](https://img.shields.io/badge/tests-1034_passing-2fd16a?style=flat-square&labelColor=1c1e21)](#real-runs)
[![Licence](https://img.shields.io/badge/licence-Apache_2.0-eceeec?style=flat-square&labelColor=1c1e21)](LICENSE)

<table align="center">
  <tr>
    <td align="center" valign="top" width="145"><img src="assets/logos/kiro.svg" width="56" height="56" alt="Kiro"><br><b>Kiro</b><br><sub>The builder. Specs, steering, hooks and property tests.</sub></td>
    <td align="center" valign="top" width="145"><img src="assets/logos/twilio.svg" width="56" height="56" alt="Twilio"><br><b>Twilio</b><br><sub>The phone line. Dials, listens and presses keys.</sub></td>
    <td align="center" valign="top" width="145"><img src="assets/logos/elevenlabs.svg" width="56" height="56" alt="ElevenLabs"><br><b>ElevenLabs</b><br><sub>The ears and voice. Hears the menu, voices the demo line.</sub></td>
    <td align="center" valign="top" width="145"><img src="assets/logos/claude.svg" width="56" height="56" alt="Claude"><br><b>Claude</b><br><sub>The brain. Sonnet 5.5 picks the key, spots a person.</sub></td>
    <td align="center" valign="top" width="145"><img src="assets/logos/aws.svg" width="56" height="56" alt="AWS"><br><b>AWS</b><br><sub>The body. Keeps an hour-long call open.</sub></td>
    <td align="center" valign="top" width="145"><img src="assets/logos/react.svg" width="56" height="56" alt="React"><br><b>React Flow</b><br><sub>The face. Draws the menu as a live map.</sub></td>
  </tr>
</table>

![TypeScript](https://img.shields.io/badge/TypeScript-6-3178C6?style=flat-square&logo=typescript&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=1c1e21)
![Vite](https://img.shields.io/badge/Vite-8-646CFF?style=flat-square&logo=vite&logoColor=white)
![React Flow](https://img.shields.io/badge/React_Flow-13-1c1e21?style=flat-square)
![Node.js](https://img.shields.io/badge/Node.js-24-5FA04E?style=flat-square&logo=nodedotjs&logoColor=white)
![pnpm](https://img.shields.io/badge/pnpm-10-F69220?style=flat-square&logo=pnpm&logoColor=white)
![Vitest](https://img.shields.io/badge/Vitest-5-6E9F18?style=flat-square&logo=vitest&logoColor=white)
![fast-check](https://img.shields.io/badge/fast--check-4-1c1e21?style=flat-square)
![GitHub Actions](https://img.shields.io/badge/CI-GitHub_Actions-2088FF?style=flat-square&logo=githubactions&logoColor=white)

</div>

**Companies put a robot between you and their people. On Hold sends a robot of its own to deal with theirs, and hands
you the person.**

You call your electricity company about a double charge. You press 2 for billing, 1 for refunds, and the hold music
starts. Americans say that wait averages 17.4 minutes, and 23% have waited half an hour or more
([TCN consumer survey, 2021](https://www.businesswire.com/news/home/20210727005281/en/TCN-Consumer-Survey-Finds-Americans-Overwhelmingly-Prefer-to-Interact-with-a-Live-Person-When-Dealing-with-Customer-Service-Reps)). Not reaching a live person ties for the top customer-service irritant: 75% of
Americans are highly annoyed by it, 66% by long holds and 66% by phone menus with too many steps
([Consumer Reports National Research Center, 2015](https://www.consumerreports.org/cro/magazine/2015/07/the-problem-with-customer-service/index.html)). The White House called these menus "doom loops": callers who want a real person are "sent through a maze of menu
options and automated recordings, wasting their time" ([White House fact sheet, 2024](https://www.presidency.ucsb.edu/documents/fact-sheet-biden-harris-administration-launches-new-effort-crack-down-everyday-headaches)). At 17.4 minutes a
call, one call a month is 3.5 hours a year with a phone at your ear, listening for the one minute that matters.

On Hold doesn't replace the person on the other end of the line. It gets you to them without the wait.

On Hold is an app for customer-service lines in the US and Canada. It runs in your browser at
[onhold.hammerlimbo.site](https://onhold.hammerlimbo.site) and on Android, where the app is the same web app, so the two never drift apart. The iOS app is next. You pick the company,
or type its customer-service number, and describe the issue in one line. It dials from its own US number, presses the right keys, sits through the hold music, and rings you the moment a real person
answers: in the browser, or on your phone. While it waits, the screen draws the company's phone menu as a map, one
branch at a time, and every call keeps its own map in Past calls.

**Who it's for:** anyone who calls customer service a few times a year, and next, people who call companies for a
living: medical billing staff chasing health insurers, patient advocates, travel advisors and small businesses.

It never pretends to be you. The person who answers first hears that an automated assistant is connecting a customer,
and On Hold stops listening the moment you join. Both are rules in code, checked by property-based tests on every
change.

Measured on real calls: keys pressed mid-call landed 5 of 5 times, in 0.5 to 1.2 s, with no gap in listening, and
listening stopped at the hand-over on 7 of 7 calls. On whole calls to the demo helpline, On Hold heard the menu,
pressed 2 for billing and 1 for refunds, waited out the hold and knew the agent for a person, 3 times out of 3. On
the last call, it rang the phone that started it, and the phone was in the call a second later.

**For the judges:** open [onhold.hammerlimbo.site](https://onhold.hammerlimbo.site) on a phone or laptop and tap
**Try a sample call**, or the "See how it works" sticker on any page of the app. It runs a whole call to Cobweb Lane
Power and Light, a fictional helpline with a spooky phone menu, with no sign-up and no phone number. When you tap
Join, Morgan from the refunds team says hello. For the same call placed live, open
[call.hammerlimbo.site](https://call.hammerlimbo.site/app).

## The problem

| What annoys people most about customer service | Highly annoyed | What On Hold does |
|---|---|---|
| Can't get a live person on the phone | **75%** | Rings you only when a real person answers |
| Long wait on hold | **66%** | Waits for you, so you can put your phone down |
| Many phone-menu steps | **66%** | Listens to every menu and presses the keys for you |
| Unsure whether on hold or disconnected | **62%** | Shows the hold timer and the call's status live |

Source: [Consumer Reports National Research Center, a survey of 1,016 US adults, 2015](https://www.consumerreports.org/cro/magazine/2015/07/the-problem-with-customer-service/index.html).

The wait itself is long: people expect about 6 minutes on hold, report 17.4 on average, and 62% have waited longer
than 10 minutes ([TCN consumer survey of 1,000 US adults, 2021](https://www.businesswire.com/news/home/20210727005281/en/TCN-Consumer-Survey-Finds-Americans-Overwhelmingly-Prefer-to-Interact-with-a-Live-Person-When-Dealing-with-Customer-Service-Reps)).

## Watch it

<a href="https://youtu.be/3QQrZcks7ww"><img src="assets/screens/demo-video.jpg" width="100%" alt="On Hold demo video, 2 minutes 58 seconds: from dialing to a real person. Opens on YouTube."></a>

A sample call on the fictional helpline, then a real call to Air India's US line, from the first key to the person.

## How it works

1. **Pick the company, or type its number, and say why you're calling.** Any customer-service line in the US or
   Canada. One line of why, such as "I was charged twice for my October bill and need a refund." Before each real
   call you tick one box: an AI runs the call, it gets better with every call, and you can take over at any time.
2. **It dials and works the menu.** On Hold calls from its own US number, listens to each prompt, and presses the key
   that matches your reason. Keys are pressed mid-call without a gap in what it hears. A menu that gives only a few
   seconds gets its key in time, a key the menu didn't offer is never pressed, and a menu read twice is answered once.
   When the company answers with
   a talking voice assistant instead of keys, On Hold explains your problem in its own voice, answers only what it is
   asked, and waits its turn. It asks for a person once, when the moment is right, and never makes up a fact your
   reason doesn't state.
3. **The map draws itself.** Each real menu becomes a node with a short name in its own words, each option heard a branch, and the key pressed sits on the
   line it took. The options it didn't take stay on the map as faint stubs. A voice assistant is one node, however
   many questions it asks.
4. **It waits on hold.** It tells hold music and "your call is important to us" recordings from a real person. You
   can put your phone down, or tap **Listen in** to hear both sides as it goes, with a light for who is talking and
   your microphone off. Want to handle it yourself? Tap **Take over** and you're on the line, with a keypad. Tap
   **Hand back** and On Hold goes back to waiting. Hear a person before On Hold does? The page says so beside Take
   over.
5. **A person answers, and you join.** On Hold watches for a person at every step, not only on hold. The assistant
   first tells them it is an automated assistant connecting a customer. Then it rings you: in the browser, or on your
   phone for real calls. It stops listening the moment you join. When the call ends, the page leads with what
   happened and what to do next.
6. **Look back whenever you like.** Past calls keeps each call's summary, the path it took and its own map, on your
   device. Every call starts fresh: On Hold listens to each menu and decides on the call, never from an earlier one.

| Landing page | On hold | A person answered |
|---|---|---|
| <img src="assets/screens/phone-start.jpg" width="200" alt="The landing page: the headline, the green Try a sample call button with a Call a real company link under it, and the sample call's map drawing itself"> | <img src="assets/screens/phone-hold.jpg" width="200" alt="The sample call on hold: the menu map with the refund queue ringed in amber, the status Hold music, listening for a person, and the hold timer"> | <img src="assets/screens/phone-person.jpg" width="200" alt="A person answered in the sample call: the map's Person node ringed in green, the hold time on one line, the assistant's notice, a 29-second countdown, the line They've been told an assistant is calling for you, and the Join button"> |

<img src="assets/screens/laptop-person.jpg" width="100%" alt="The sample call on a laptop when a person answers, marked as a recorded sample: the sidebar lit green, the branching menu map with the Person node ringed, the time on hold, the assistant's notice and the path so far, and the green Join bar along the bottom">

## Kiroween 2026

<img src="assets/kiroween.svg" width="100%" alt="A glowing neon sign on a dark grid: the Kiro ghost throws a spark and KIROWEEN 2026 flickers on, KIROWEEN in amber and 2026 in purple, above a stitched seam, the line Shaped in Kiro, spec by spec, and a green Frankenstein badge.">

On Hold is an entry for [Kiroween 2026](https://kiroween.devpost.com/), in the **Frankenstein** category: technologies
that were never meant to work together, stitched into one app. It was shaped in Kiro, spec by spec.

### Frankenstein: stitched from parts never meant to meet

<img src="assets/frankenstein-puppeteer.svg" width="100%" alt="A stitched-together Frankenstein creature in a dark laboratory works marionette bars in both hands. Hanging from the strings are puppets of the Twilio, ElevenLabs, Claude, AWS and React logos and an old touch-tone telephone; the Kiro ghost is stitched onto its chest.">

<img src="assets/frankenstein.svg" width="100%" alt="Animated: six parts of On Hold's stack fly in as patches and are stitched together: touch-tone phone menus, Twilio Voice, ElevenLabs, Claude Sonnet 5.5, React with React Flow, and AWS. Lightning from Kiro brings it to life, the keypad presses 2 then 1, and a green badge says a person answered.">

Phone menus were built for a finger on a keypad, not for software. On Hold joins them to a live phone line, speech
recognition, a language model that decides, and a web page that draws, and none of those parts was made to work with
the others.

### How Kiro helped shape it

On Hold calls real companies, so its rules came before its code, and Kiro is where they live. The `/.kiro` folder is
the record, and [`docs/kiro.md`](docs/kiro.md) counts it.

| Kiro feature | In this repository | What it does |
|---|---|---|
| Steering | [`.kiro/steering/`](.kiro/steering/): product, tech, structure, safety, testing, UI design, workflow | The rules every session starts from: what the product is, the stack, the safety rules for calls, how to test |
| Specs | [`.kiro/specs/`](.kiro/specs/): `menu-map`, `pwa`, `call-engine`, `android-app` | Requirements, then a design, then tasks, each task one commit |
| Property-based tests | [`packages/menu-map/test/`](packages/menu-map/test/), [`apps/server/test/`](apps/server/test/) | The menu map's spec names 49 correctness properties; 14 of them, and the call engine's 9 safety properties, are checked with fast-check on every change |
| Hooks | [`.kiro/hooks/`](.kiro/hooks/) | A commit guard that blocks keys, `.env` files and phone numbers; a gate that runs the call replays and safety properties when the agent stops; design checks on UI changes |
| Agent | [`.kiro/agents/safety-reviewer.md`](.kiro/agents/safety-reviewer.md) | A read-only reviewer that checks a diff against every safety rule |
| MCP server and power | [`tools/mcp-on-hold-calls/`](tools/mcp-on-hold-calls/), [`powers/phone-menu-maps/`](powers/phone-menu-maps/) | Read-only tools for the recorded calls and the menus they mapped |
| Ledger | [`.kiro/ledger/`](.kiro/ledger/) | One line per hook run and safety review, counted by `pnpm kiro:counts` |

**What the checks caught.** The call engine's safety properties found two real bugs. A 16-digit key press, the length
of a card number, went out unmasked. Key presses are now capped at six keys
([test](apps/server/test/regressions/property-6-long-key-press.test.ts)). A call that went back to a menu while on hold
escaped the hold-time cap. The hold clock now runs through any menu until a person answers
([test](apps/server/test/regressions/property-4-joined-call-is-off-hold.test.ts)). The safety reviewer found two places
where transcripts outlived the 7-day limit, and both are now swept every hour.

## Real runs

Measured on real calls between two Twilio numbers of my own, on the app itself, and on calls to six real helplines.

| Date | What was tested | Result | Measured in |
|---|---|---|---|
| 24 Nov 2026 | Pressing keys mid-call: a one-way stream plus `<Play digits>` call updates | 5 of 5 keys landed, 522 to 1,225 ms each, with no gap in listening | [`spikes/2026-11-23-press-keys/RESULTS.md`](spikes/2026-11-23-press-keys/RESULTS.md) |
| 24 Nov 2026 | Key tones sent as audio on the stream | 0 of 6 counted as a key press, so this way is not used | same |
| 24 Nov 2026 | Joining from the browser | 2 of 2 joined, ringing 7.2 to 7.8 s after the hand-over, audio both ways 5/5 | [`spikes/2026-11-24-ring-back/RESULTS.md`](spikes/2026-11-24-ring-back/RESULTS.md) |
| 24 Nov 2026 | Ringing the user's phone | 3 of 3 rang, 9.1 to 10.9 s after the hand-over; on the joined call, audio both ways 5/5 | same |
| 24 Nov 2026 | Listening stops when the user is brought in | 7 of 7, confirmed by Twilio 335 to 764 ms after the hand-over | same |
| 28 Nov 2026 | The map on a phone-sized screen | Nodes appeared at 2.1, 6.1 and 14.1 s; the person at 50.1 s; no node moved | [`docs/runs.md`](docs/runs.md) |
| 1 Dec 2026 | A whole call to the demo helpline: hearing the menu, choosing the keys, waiting, spotting the person | 3 of 3 calls pressed 2, then 1, each 1.3 to 1.4 s after the menu was heard, and reached the queue; 3 of 3 knew the agent's greeting for a person (0.93 to 0.95), and no hold announcement was taken for one | [`docs/runs.md`](docs/runs.md) |
| 1 Dec 2026 | Joining when the person answers, from a browser and from a phone | 2 of 3 joined, 1.1 and 2.0 s after the ring; listening stopped 0.25 to 0.7 s after the join. The third, a phone's first visit, found a defect that is fixed and has its own test | same |
| 1 Dec 2026 | The cost of a held minute, from Twilio's prices for those calls | $0.0184 a minute on a real helpline: $0.0140 for the outbound leg, from Twilio's prices, and $0.0044 for the audio stream, an estimate at list price. Measured over 107.5 s on hold | same |
| 1 Dec 2026 | Four calls to real helplines (Apple Support twice, Marriott Reservations, Costco Member Services) | 4 of 4 connected and worked a voice assistant. 2 of 4 reached a person: at Marriott the engine missed him, a defect fixed since; at Costco On Hold's voice agent worked the assistant to a transfer, the engine found the person within a second of his greeting and gave the notice, and the join was missed because the page closed it 13 s early, also fixed. Each defect is fixed with a regression test built from its transcript | [`docs/runs.md`](docs/runs.md) |
| 2 Dec 2026 | One test call each to WestJet, Marriott Reservations, Costco and Apple Support, with the voice agent on | WestJet, Marriott and Costco: the agent explained the question, turned down links and texts, asked for a person once and reached the queue. Apple's advisors were closed for the night; the two faults that call showed are fixed, with a test | [`docs/runs.md`](docs/runs.md) |
| 2 Dec 2026 | Claude Sonnet 5.5 choosing the keys on the demo helpline's menus | 3 of 3 chose the right key, in 1.5 to 1.75 s, inside the 4 s limit | [`docs/runs.md`](docs/runs.md) |
| 2 Dec 2026 | Eight test calls to Air India's US line, tuned call by call, with a baggage question and no ticket booked | The last call went 3, 6 for any other queries, 5 for general inquiries, and reached a person. Each call before it showed one thing to fix: a ticket-number dead end, a booking link that hangs up, a key pressed on a notice, hold music with no words, and a person who gave her name being taken for a voice assistant. Each fix has its own test. About 3 to 4 cents of Twilio a call | [`docs/runs.md`](docs/runs.md) |
| 3 Dec 2026 | Apple Support again, then Air India started from the app's own page | Apple: the voice assistant was asked the question once, then for an advisor, and put the call in the advisor queue. Air India: 3, 6, 5, and a person in about 1 minute 45 seconds, with the map and the call's sound followed live on the page | [`docs/runs.md`](docs/runs.md) |
| 4 Dec 2026 | Delta's toll-free line, typed as a number rather than picked from the list | Delta's voice assistant was asked the question once and put the call in the queue in about 1 minute 25 seconds. The call showed the voice agent being handed the line again from the queue; that is fixed, with a test. One reply is still open: asked to repeat a name, the agent repeated the topic | [`docs/runs.md`](docs/runs.md) |
| 4 Dec 2026 | The test suite | 1,042 tests in 143 files pass | [`.github/workflows/ci.yml`](.github/workflows/ci.yml) |

The call engine's own figures, each with its N (keys pressed and how many were right, people detected and false
alarms, time on hold, cost per call), are in [`docs/results.md`](docs/results.md),
written by `pnpm measure` from the recorded calls and `docs/runs.md`.

## The tech, part by part

| Part | Built with | What it does | Where |
|---|---|---|---|
| Phone line | Twilio Programmable Voice | Places the call from the assistant's US number, with a `TimeLimit` on every call | [`apps/server/src/calls`](apps/server/src/calls) |
| Listening | Twilio Media Streams, a one-way `<Start><Stream>` | Sends the call's audio (8 kHz μ-law) to the server | [`apps/server/src/calls`](apps/server/src/calls), [`spikes/2026-11-23-press-keys`](spikes/2026-11-23-press-keys) |
| Pressing keys | TwiML `<Play digits>` call updates | Presses keys mid-call without a gap in listening | same |
| Hearing | ElevenLabs realtime speech-to-text (`scribe_v3_live`) | Transcribes the menu prompts and the person who answers | [`apps/server/src/providers/elevenlabs-stt.ts`](apps/server/src/providers/elevenlabs-stt.ts) |
| Deciding | Claude Sonnet 5.5 (`claude-sonnet-5-5`), Anthropic API, thinking off during the call | Reads your reason before the call, chooses each key from the menu and your reason, tells a recording from a person, gives each menu on the map its short name, and writes the summary after it | [`apps/server/src/providers/anthropic.ts`](apps/server/src/providers/anthropic.ts) |
| Talking to phone bots | ElevenLabs Agents, in the assistant's voice, with Gemini 3.8 Flash | When a company's line is a talking voice assistant, On Hold hands the conversation to a live voice agent that answers its questions and asks for a person, while On Hold keeps listening and takes the line back the moment a person answers. If the agent can't be reached, On Hold answers in its own voice instead | [`apps/server/src/calls/voice-agent.ts`](apps/server/src/calls/voice-agent.ts) |
| Demo helpline | Twilio `<Gather>`, ElevenLabs text-to-speech, Eleven Music and ElevenLabs Agents | A fictional company with a two-level spooky menu in an automated phone-system voice, a question On Hold answers out loud, hold music with a recorded announcement, and Morgan, the refunds agent: an ElevenLabs voice agent with natural turn-taking, falling back to a speech `<Gather>` loop. Three distinct voices: the company's recordings, On Hold's assistant and Morgan | [`apps/server/src/demo-helpline`](apps/server/src/demo-helpline) |
| Joining | Twilio Voice JavaScript SDK; a call to your phone | Brings you into the call in the browser, or on your phone | [`apps/web/src/calls/voice-join.ts`](apps/web/src/calls/voice-join.ts) |
| Listen in | The call's audio stream (both sides), relayed over the app's WebSocket, played with Web Audio | Lets you hear the company and On Hold on the page while it waits, with a light for who is talking and your microphone off | [`apps/web/src/calls/listen-player.ts`](apps/web/src/calls/listen-player.ts) |
| Menu map | TypeScript with no I/O; fast-check | Turns each call's path into that call's own menu map | [`packages/menu-map`](packages/menu-map) |
| Call events | TypeScript | The events the server sends and the app draws, and the recorded demo call | [`packages/protocol`](packages/protocol) |
| Web app | React 19, Vite 8, React Flow 13 (`@xyflow/react`), Archivo | A landing page at `/` and an installable app under `/app`: start a call, watch it live, get called back in when a person answers, take over or hand back, see past calls, each with its own map. A "See how it works" sticker starts the sample call from any page, and the recorded sample ends with Morgan's voice | [`apps/web`](apps/web) |
| Sign-up | Twilio Verify | A phone number confirmed by a one-time code, for real calls | [`apps/server/src/accounts`](apps/server/src/accounts) |
| Hosting | One AWS EC2 instance (`t4g.micro`, Graviton) with Caddy for HTTPS, DynamoDB, Parameter Store, AWS CDK, in `us-east-1` | One always-on server that holds a call's audio stream for an hour, for about $10.50 a month | [`infra/`](infra) |
| Checks | GitHub Actions | Build, lint, typecheck, tests and a check that no phone number is committed, on every push | [`.github/workflows/ci.yml`](.github/workflows/ci.yml) |

## Run it yourself

The full guide, with every step and what you should see, is in [`SETUP.md`](SETUP.md). The short version: you need
Node.js 24 and pnpm 10.

```bash
git clone https://github.com/padmanabhan-r/on-hold.git
cd on-hold
pnpm install
./start.sh          # or: pnpm --filter @on-hold/web dev --port 5173 --strictPort
```

Open `http://localhost:5173` and tap **Try a sample call**. The recorded demo call needs no keys and no server.
`./start.sh live` starts the live app and the call server behind a Cloudflare quick tunnel, once `.env` is filled in.

Live calls need these in `.env` (copy `.env.example`):

| Variable | For |
|---|---|
| `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN` | Placing and controlling calls |
| `TWILIO_API_KEY_SID`, `TWILIO_API_KEY_SECRET` | The token that lets the page take the call in the browser |
| `ASSISTANT_PHONE_NUMBER` | The assistant's own line, which places every call |
| `DEMO_HELPLINE_PHONE_NUMBER` | The demo helpline's number |
| `ELEVENLABS_API_KEY` | Speech-to-text, and the demo helpline's voice and music |
| `ANTHROPIC_API_KEY` | Claude Sonnet 5.5's decisions during a call, the map's names and the summary |
| `PUBLIC_BASE_URL` | The HTTPS address Twilio and browsers reach (a tunnel in development) |
| `TEST_USER_PHONE_NUMBER` | Optional: a phone rung during manual tests |
| `ELEVENLABS_MENU_VOICE_ID`, `ELEVENLABS_ASSISTANT_VOICE_ID`, `ELEVENLABS_AGENT_VOICE_ID` | Optional: another voice for the phone menu, the assistant or Morgan. Unset uses the three chosen voices the clips are made in |
| `ELEVENLABS_ASSISTANT_AGENT_ID`, `ELEVENLABS_DEMO_AGENT_ID` | Optional: the voice agents that talk with a company's phone bot and play Morgan. `off` uses spoken clips instead |
| `SESSION_SECRET`, `TWILIO_VERIFY_SERVICE_SID` | Optional: sign-in with a texted code, which real helplines need |
| `COMPANY_LIST`, `COMPANY_LIST_FILE` | Optional: the real companies On Hold may call |
| `DAILY_TWILIO_LIMIT_USD`, `SERVICE_MINUTES_PER_DAY`, `ON_HOLD_OFF` | Optional: the day's spending limit, the service's call minutes a day, and a switch that refuses new calls |
| `COUNTERS_TABLE`, `CALLS_TABLE`, `ACCOUNTS_TABLE`, `AWS_REGION` | Optional: the DynamoDB tables the deployed server keeps its counts, calls and accounts in, and their region |
| `REVIEWER_PHONE_NUMBER`, `REVIEWER_CODE`, `OWNER_PHONE_NUMBER` | Optional: a sign-in for app-store reviewers, and the owner's own number |
| `PORT`, `LISTEN_HOST`, `TRUSTED_PROXY`, `REAL_CALL_RUN` | Optional: where the server listens, the proxy it trusts, and the spend gate for test runs |

[`SETUP.md`](SETUP.md) says where each key comes from and what each optional one changes.

### The server and a recorded demo call

The server (`apps/server`) answers the demo helpline's number, serves its clips and records the hand-run demo call.
It listens on `127.0.0.1:8787` (set `PORT` to change it) and refuses to start, naming the variable, if one is missing.
Twilio reaches it through a Cloudflare quick tunnel. Use two terminals:

```bash
# Terminal 1: the tunnel. Copy the https://….trycloudflare.com address it prints.
cloudflared tunnel --url http://127.0.0.1:8787

# Terminal 2: the server, with that address as PUBLIC_BASE_URL (or put it in .env).
PUBLIC_BASE_URL=https://<tunnel>.trycloudflare.com pnpm --filter @on-hold/server start
```

Then, from a third shell, with the same `PUBLIC_BASE_URL`:

```bash
node apps/server/scripts/point-voice-url.ts point     # the demo number answers at the server
node apps/server/scripts/call-demo.ts                 # checks the spend gate and shows the plan; places nothing
node apps/server/scripts/call-demo.ts --place         # places one recorded call to the demo helpline
node apps/server/scripts/point-voice-url.ts restore   # puts the demo number's voice URL back
```

`point-voice-url.ts` touches only the number in `DEMO_HELPLINE_PHONE_NUMBER`, found by exact match, and keeps its old
voice URL in `apps/server/.run/` until `restore`. `call-demo.ts` places one call with `TimeLimit` 240 and no retry,
only if the run's Twilio cost so far plus the worst case for this call stays within $1.00. Its recording and transcript
go to `apps/server/.recordings/`, which git ignores.

The clips live in `apps/server/src/demo-helpline/clips/` and are made by `node apps/server/scripts/generate-clips.ts`
(with `ELEVENLABS_API_KEY`), each line in the voice of whoever says it. It calls only ElevenLabs and skips every clip already stored, so
run it again only for a new line or another voice.

## Status and limits

Working today: the web app, live at [onhold.hammerlimbo.site](https://onhold.hammerlimbo.site), plays a whole recorded call to the demo helpline, with the map drawing itself, the hold
timer, the person-answered alert and past calls; the menu-map library with its 14 properties. The call engine works
whole live calls to the demo helpline, proven on real calls: it hears the menu, presses the keys, waits on hold, knows
the person, and rings the page that started the call, on a laptop or a phone. Listen in, sign-up and ringing your
phone number are built too, with Take over and Hand back, and an optional account number keyed only when a menu
asks for it and never kept. It has called six real helplines: Apple Support, Marriott Reservations, Costco Member
Services, WestJet, Air India and Delta. It worked their voice assistants and keypad menus, reached a person at Marriott,
Costco and Air India and the queue at Apple, WestJet and Delta, and every defect those calls showed is fixed with its own test, apart from one Delta reply still open ([`docs/runs.md`](docs/runs.md)). The engine runs on AWS at
[call.hammerlimbo.site](https://call.hammerlimbo.site).

- On Hold calls customer-service lines in the US and Canada (+1), checked by the server at the moment it dials:
  never emergency or premium-rate lines, and the company list holds no tax, benefits or bank lines. A typed number can
  be any toll-free customer-service number in the US or Canada, so it can't be used to ring a private person.
- Free while it's judged, within caps: 3 demo calls a day per browser (6 per network), one free call to a real
  helpline per verified phone number with up to 30 minutes on hold, 300 minutes of calls a day for the whole service,
  and a daily spending limit that pauses new calls until midnight UTC.
- **Tested on six helplines so far,** the ones above, and tuned call by call. Each new line has shown something to
  tune: a menu that gives only seconds to answer, a voice bot that wants shorter replies, a transfer that sounds like a
  person. Other companies' menus will show more, so On Hold lists only the lines it has been tested on.
- English menus only.
- The browser can ring only while the page is open, so real calls ring your phone instead.
- One live call per account at a time.

## Next steps

**The most important next step: test on many more helplines, from different regions, and tune the agent on each.**
Every helpline so far has taught the engine something, and each lesson became a regression test built from that
call. Getting On Hold right for everyone means doing that across hundreds of companies' menus and voice bots.

Then: On Hold for Android on Google Play. It is the web app itself in a trusted web activity, so Android always matches
the web. A native Android app is in development in its own folder to replace it later. After the hackathon:

- **The iOS app** on the App Store.
- **Paid plans,** on the web, Android and iOS: the first call free, then $3.99 a call, 3 calls for $9.99 or 10 for
  $29.99, or Plus at $8.99 a month with 3 calls. Calls are prepaid, a credit covers up to 60 minutes on hold and 30
  minutes talking, and it comes back if no person answers. A typical call costs about $1.10 to run; the numbers behind
  every price are in [`docs/business-model.md`](docs/business-model.md).
- **Business plans,** for people who call companies for a living: $3.50 per connected call, or a team seat at $99 a
  month with 40 connected calls, several calls at once and notes. Patient advocates and
  travel advisors first, then medical billing teams once health-data agreements are in place.
- **A Family plan:** one account calling for parents or relatives.

## Repository

| Path | What it is |
|---|---|
| [`apps/web`](apps/web) | The web app: React, Vite, React Flow |
| [`apps/server`](apps/server) | The call server: the call engine, the demo helpline, sign-up and the caps |
| [`apps/android`](apps/android) | The Android app: the live web app in a trusted web activity, package `site.hammerlimbo.onhold` |
| [`apps/android-native`](apps/android-native) | A native Android app in development, not shipped yet |
| [`infra/`](infra) | The AWS stack in AWS CDK, and the scripts that put its keys and restart the server |
| [`packages/menu-map`](packages/menu-map) | The menu map: each call's path drawn as a tree, with property tests |
| [`packages/protocol`](packages/protocol) | Call events and the recorded demo call |
| [`spikes/`](spikes) | The two measured experiments: pressing keys, and bringing the user in |
| [`scripts/check-phone-numbers.ts`](scripts/check-phone-numbers.ts) | Fails if any tracked file holds something shaped like a phone number |
| [`.kiro/`](.kiro) | Steering, specs, hooks and skills |
| [`docs/runs.md`](docs/runs.md) | Every real run, with its measured numbers |
| [`docs/results.md`](docs/results.md) | The call engine's measured figures with their N, written by `pnpm measure` |
| [`assets/`](assets) | The banner, the animation, logos and screenshots, with their sources in `assets/src/` |

```bash
pnpm lint          # ESLint, no warnings allowed
pnpm typecheck     # TypeScript, every package
pnpm test          # Vitest, 1,042 tests
pnpm check:phones  # no phone numbers in tracked files
pnpm build         # the web app
```

## Deploy

The web app is served by Cloudflare Pages (project `on-hold`) at `https://onhold.hammerlimbo.site`. With Wrangler signed in:

```sh
pnpm deploy:web
```

It builds `apps/web` and uploads `apps/web/dist`. `apps/web/public/_headers` keeps `sw.js` uncached and serves `/.well-known/assetlinks.json` as JSON. CI does not deploy.

## Credits

The menu map is drawn with [React Flow](https://reactflow.dev) (`@xyflow/react`, MIT licence). Its attribution badge
is hidden in the app, which the React Flow maintainers allow for non-commercial projects
([discussion](https://github.com/xyflow/xyflow/discussions/3369)); this line credits it instead. The app's typeface is
Archivo (SIL Open Font License), self-hosted from `@fontsource-variable/archivo`. Logos belong to their owners.

## License

[Apache License 2.0](LICENSE)
