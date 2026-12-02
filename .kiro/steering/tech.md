---
inclusion: always
---
# Tech

## Rules
- **Kiro is the build tool only.** The running app never calls Kiro. Runtime services: Twilio, ElevenLabs, the Anthropic API (our own key) and AWS.
- Keys live server-side only: `.env` locally, AWS Systems Manager Parameter Store (SecureString) for the deployed server. Never committed, logged or sent to the browser. Validate `X-Twilio-Signature` on every Twilio webhook and stream.
- Check model IDs, SDK versions and API shapes against current docs before relying on them, and link the docs in the design.

## Stack
- TypeScript throughout. Node.js 24 LTS, pnpm workspaces, Vitest, fast-check.
- Server: one long-running Node process serving HTTP, Twilio webhooks, Twilio media WebSockets and the app WebSocket.
- Web: installable PWA in React and Vite, on Cloudflare Pages at `onhold.hammerlimbo.site`. React Flow draws the menu map. Live updates over WebSocket. No web push.
- Storage: until deploy, cap counters and call records are held in memory; at deploy they move to DynamoDB, with users. Menu trees are not stored (owner, 2 Dec 2026): each call's map is built on the page from that call's own events, and kept with its past call in the browser.
- AWS region: `us-east-1` (N. Virginia), because the helplines we call are in the US and Twilio handles their calls in its default region, US1, in the eastern US; a server next to US1 keeps the audio round trip short. [[regions]](https://www.twilio.com/docs/global-infrastructure/understanding-twilio-regions)
- Hosting: one always-on EC2 instance (`t4g.micro`) with Caddy in front for HTTPS, defined with AWS CDK, sized to run on the account's free credits. Serverless functions can't hold a call's WebSocket for an hour.

## Call pipeline
1. The server creates the outbound call from the assistant's number with Twilio's REST API, setting `TimeLimit` as a hard backstop on call length. [[call]](https://www.twilio.com/docs/voice/api/call-resource)
2. The server listens on a one-way `<Start><Stream>` that carries only the inbound audio (8 kHz μ-law) and keeps running through call updates. [[streams]](https://www.twilio.com/docs/voice/media-streams) [[twiml]](https://www.twilio.com/docs/voice/twiml/stream)
3. A free, local silence gate marks each 20 ms frame silent or not from its level alone. Only the frames of non-silent segments go to ElevenLabs realtime speech-to-text (`scribe_v3_live`, which accepts `ulaw_8000`, so no transcoding). [[stt]](https://elevenlabs.io/docs/api-reference/speech-to-text/v-1-speech-to-text-realtime)
4. Claude Sonnet 5.5 (`claude-sonnet-5-5`) makes the fast choices during a call (which key, is this a person) with thinking off, labels the goal before dialling, names each map step and writes the end-of-call summary. The Fast_Model and the Planning_Model are both Sonnet 5.5 since 2 Dec 2026. [[models]](https://platform.claude.com/docs/en/about-claude/models/overview)
5. Keys are pressed by a call update whose TwiML is `<Play digits>` and leaves the stream running: 5 of 5 landed, 522–1,225 ms, no gap in the audio (`docs/runs.md`, 24 Nov 2026). [[call]](https://www.twilio.com/docs/voice/api/call-resource)
   - `SendDigits` at call creation is never used (owner, 2 Dec 2026): every key is chosen on the call, from the menu it hears. Key tones are never sent as audio on any stream: 0 of 6 landed (same run).
6. Speaking to a menu, only when it demands speech, and the notice and apology in `safety.md` are a call update that plays a hosted clip with `<Play>`.
   - Voices: three ElevenLabs voices, one per speaker, so the person who picks up sounds like someone else (the owner's call, 1 Dec 2026; this replaces one voice for every clip). The company's phone menu, queue line and hold announcement: "On Hold - Cobweb Lane phone menu" (`pgGZD0CfzFUtOSy9yJef`), made for this app with Voice Design to sound like an automated phone system, saved to the account so it never expires. On Hold's own lines to a person: Adam Cross (`HdI8DDQNjJGf1UOh1gG0`). Morgan, the demo's agent: Lauren (`DODLEQrClDo8wCz460ld`), the most natural conversational voice of those compared, at lower stability for natural variation. Both are Voice Library voices with a 730-day notice period, past judging; the premade default voices expire on 31 Dec 2026 and are not used. Chosen in `apps/server/src/demo-helpline/voices.ts`; each can be overridden in config (`ELEVENLABS_MENU_VOICE_ID`, `ELEVENLABS_ASSISTANT_VOICE_ID`, `ELEVENLABS_AGENT_VOICE_ID`). [[design]](https://elevenlabs.io/docs/api-reference/text-to-voice/design) [[voices]](https://elevenlabs.io/docs/help-center/product/voices/my-voices/what-are-default-voices)
   - Morgan, the demo helpline's agent, is an ElevenLabs Agents voice agent (owner, 1 Dec 2026: natural turn-taking, like a human). After the hold the helpline asks ElevenLabs' register-call endpoint for TwiML that connects its own leg to the agent with `<Connect><Stream>`; if that fails, it falls back to its own speech `<Gather>` loop with stored clips. The agent's language model runs at ElevenLabs and is never a Claude model, not even as a backup (Claude runs only on the owner's Anthropic key): Gemini 3.5 Flash-Lite, about $0.0045 a minute, backups Gemini 3.1 Flash-Lite and GPT-5.4 Nano. The voice-assistant line's agent runs on Gemini 3.8 Flash at low reasoning effort (about $0.018 a minute), backups Gemini 3.5 Flash-Lite and GPT-5.4 Nano. Zero retention mode, no recording. Made and updated by `apps/server/scripts/setup-eleven-agent.ts`. The agent's stream is a second Twilio stream on the demo helpline's own leg, about $0.0044 a minute for the agent's 2 minutes at most. [[register-call]](https://elevenlabs.io/docs/eleven-agents/phone-numbers/twilio-integration/register-call)
   - Clips are made once as MP3, stored and played with `<Play>`. `ulaw_8000` is used only for the inbound speech-to-text feed and the test fixtures. [[tts]](https://elevenlabs.io/docs/api-reference/text-to-speech/stream)
7. When a person answers: the notice, then an alert on the page, in the tab title and with a sound. The user joins from the browser by default, through Twilio's Voice JavaScript SDK with a receive-only access token (`<Dial><Client>`). The browser rings only while an On Hold page is open, and the app says so. Ringing the user's verified phone is a later opt-in, not built yet. [[client]](https://www.twilio.com/docs/voice/twiml/client)
- The menu map is `packages/menu-map`: a pure library with no I/O. The page merges one call's path into an empty tree to draw that call's map; nothing is carried from one call to the next (owner, 2 Dec 2026).

## Known limits (checked 22–24 Nov 2026)
- A bidirectional `<Connect><Stream>` can't send key presses and ends when the call's TwiML is replaced, so the server doesn't use it. [[streams]](https://www.twilio.com/docs/voice/media-streams) [[twiml]](https://www.twilio.com/docs/voice/twiml/stream)
- ConversationRelay (`sendDigits`) is not used: it brings its own speech recognition, needs console onboarding and Twilio's AI/ML addendum, and adds $0.07 a minute, hold included. [[relay]](https://www.twilio.com/docs/voice/conversationrelay/websocket-messages) [[relay-twiml]](https://www.twilio.com/docs/voice/twiml/connect/conversationrelay) [[pricing]](https://www.twilio.com/en-us/voice/pricing/us)
- India: calls to Indian numbers only from non-Indian numbers; Indian toll-free numbers unreachable; voice one-time codes may be blocked. So helplines called are outside India, an Indian user's mobile is rung from our US number, and no code is ever spoken. [[india]](https://www.twilio.com/en-us/guidelines/in/voice)
- Load balancer idle timeout defaults to 60 s (max 4000 s). Set it above the call cap and keep sockets busy. [[alb]](https://docs.aws.amazon.com/elasticloadbalancing/latest/application/edit-load-balancer-attributes.html)
- One task means a deploy drops calls in flight. Drain active calls before deploying.
- Twilio approved this account's business profile on 24 Nov 2026, so calls to +1 numbers are allowed and the error 21216 block no longer applies. [[e21216]](https://www.twilio.com/docs/api/errors/21216) [[us-calling]](https://help.twilio.com/articles/42720101060379)
- A Twilio SIP domain can't stand in for a phone number: dialling a `.sip.twilio.com` address is refused unless a SIP phone is registered on it (error 13255). [[e13255]](https://www.twilio.com/docs/api/errors/13255)

## Cost and caps
- A hold can last an hour, so a held minute must stay cheap: silence never goes to speech-to-text, and models run only on committed segments.
- Cost per held minute: **not measured yet.** Measure it on a real demo-helpline call (Twilio minutes, speech-to-text seconds, tokens, the server's share), record it in `docs/runs.md`, and quote only that figure.
- Caps (values set in the `call-engine` spec): call length, calls per user per day, minutes for the whole service per day, a rate limit on every endpoint, and a clear message when a cap is hit. Cap counters are held in memory, so a server restart resets them; `TimeLimit` stays the hard backstop.
- If replies feel slow, the fallback is a realtime speech model from another provider. Note it; don't build it.
