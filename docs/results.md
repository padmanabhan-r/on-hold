# Measured results

Every number here is written by `node scripts/measure.ts`, from two sources: replays of the recorded calls to our
own demo helpline through the real call engine (`apps/server/test/fixtures/calls/`, the same replays the tests
run), and the log of real calls in [`runs.md`](runs.md). Each states its N. Run the script again after a new
entry in `runs.md`.

| Measure | Value | N | From |
|---|---|---|---|
| Real calls placed by the call engine and the demo helpline | 8 | 8 calls | docs/runs.md, the latest Real_Call_Run count |
| Menu prompts heard | 2 | 5 recorded calls | replays |
| Menu options heard, and kept on the saved map | 6 heard, 6 on the map | 2 prompts heard, 2 prompts on the map | replays |
| Keys pressed, and how many were right | 2 of 2 right | 2 presses on 1 call with a menu | replays |
| People detected | 2 of 2 | 2 calls with a person | replays |
| False alarms (a person detected on music, a recording or silence) | 0 | 5 recorded calls | replays |
| Answer to the queue line, working the menu (a first call) | 37.9 s | 1 call | the recording of demo-press-2-then-1-hold-then-agent |
| Answer to the queue line, on the saved route | 8.2 s | 1 call | docs/runs.md, the saved-route call (its first sound was the queue line) |
| Seconds saved on the saved route | 29.7 s | 1 call each way | the two rows above |
| Time on hold before the person, replayed | 36.2 s | 1 call | replay of demo-press-2-then-1-hold-then-agent |
| Twilio cost per call | $0.0563 | 8 calls, $0.4505 in all | docs/runs.md, the latest total Twilio has priced |

Recorded calls replayed: `demo-agent-greeting`, `demo-hold-announcement-over-music`, `demo-hold-music-only`, `demo-press-2-then-1-hold-then-agent`, `demo-silence-before-goodbye`.
