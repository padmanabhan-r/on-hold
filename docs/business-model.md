# Business model

What On Hold costs to run, what it will charge, and how spending stays covered. Payments are not built yet: they
come after the hackathon, through RevenueCat, for the web app and the store apps.

## What one call costs

| Item | Price | Source |
|---|---|---|
| Our line to the helpline (US local or toll-free) | $0.0140 a minute, the whole call | [Twilio US voice](https://www.twilio.com/en-us/voice/pricing/us) |
| Listening stream (menu and hold only; it stops when you join) | $0.0044 a minute | same |
| Joining in the browser | $0.0040 a minute | same |
| Ringing your phone (US) | $0.0140 a minute | same |
| Transcription (realtime) | $0.22 an hour, about $0.0037 a minute | [ElevenLabs API pricing](https://elevenlabs.io/pricing/api) |
| Decisions (Claude Haiku 5.5) | $0.10 in, $0.50 out per million tokens: about $0.02 a call | [Claude Haiku 5.5](https://platform.claude.com/docs/en/models/haiku-5-5/overview) |
| Sign-up code by text (US) | $0.05 + $0.0083, once per user | [Twilio Verify](https://www.twilio.com/en-us/verify/pricing) |

Prices as listed on 30 Nov 2026. A minute on hold costs about $0.022; a minute talking, with your phone rung, about
$0.028.

| | Typical call: 2 min menu, 25 min hold, 10 min talk | Long call: 1 min menu, 60 min hold, 20 min talk |
|---|---|---|
| Our line to the helpline | $0.52 | $1.13 |
| Listening stream | $0.12 | $0.27 |
| Transcription | $0.10 | $0.22 |
| Decisions | $0.02 | $0.03 |
| Ringing your US phone | $0.14 | $0.28 |
| **Total** | **about $0.90** | **about $1.93** |

Fixed costs: two phone numbers at $1.15 a month each, and one small always-on server with its database (an estimate
of $25 to $30 a month, to be checked against the first AWS bill).

## Pricing

Most people call customer service a few times a year, when something goes wrong, so the main product is paying per
call, with a monthly plan for people who call often. It is priced per call, not per minute: nobody controls how long
a company keeps them on hold, and metering the wait would charge the user for the company's delay. A call credit
covers up to 60 minutes on hold.

| Plan | Price | What you get |
|---|---|---|
| First call | Free | One call, up to 30 minutes on hold, once per verified phone number |
| One call | $2.99 | Up to 60 minutes on hold |
| 5 calls | $9.99 | Credits that don't expire |
| Plus | $5.99 a month, or $49 a year | 4 calls a month, call history and saved routes |

After a 15% store fee, one call brings in $2.54 against about $0.90 for a typical call and $1.93 for a long one.

## How spending stays covered

- **Prepaid only.** A call starts only when a credit is reserved; there is never a bill afterwards.
- **Hard caps per call:** 60 minutes on hold per credit (the user is asked before a second credit is used), and a cap
  on talk time.
- **One free call per verified phone number,** so the free call can't be claimed again with new accounts.
- **A daily budget for the whole service, with an off switch.**
- **Saved routes make repeat calls cheaper:** they skip the menu.
- **US and Canada first,** where the helplines are and where ringing a phone is cheapest.

## Later

- A Family plan: one account calls for parents or relatives.
- A Business plan for small businesses that wait on suppliers, insurers and carriers every week.
- The menu maps themselves: every call adds to a map of a company's phone menu that the company doesn't publish.
  Aggregated and anonymous, that is useful to consumer groups and to the companies' own service teams.
