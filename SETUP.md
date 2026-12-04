# Set up and run On Hold

From `git clone` to the app running on your laptop and your phone. The web app plays a whole recorded call to the
demo helpline, so this part needs no keys, no accounts and no server.

## 1. What you need

| Tool | Version | Check it with |
|---|---|---|
| Git | any recent | `git --version` |
| Node.js | 24 (the repository asks for `>=24 <25`) | `node --version` prints `v24.…` |
| pnpm | 10 | `pnpm --version` prints `10.…` |
| Chrome, Edge, Safari or Firefox | current | |
| `cloudflared` (optional) | current | `cloudflared --version`; only to open the app on your phone |

Install them:

| | macOS | Linux | Windows |
|---|---|---|---|
| Node.js 24 | `brew install node@24`, or the installer from [nodejs.org](https://nodejs.org/) | your package manager, or [nodejs.org](https://nodejs.org/) | the installer from [nodejs.org](https://nodejs.org/) |
| pnpm | `corepack enable`, then `corepack prepare pnpm@10.33.2 --activate` | same | same, in PowerShell |
| `cloudflared` | `brew install cloudflared` | [Cloudflare's downloads](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/) | `winget install --id Cloudflare.cloudflared` |

## 2. Get the code and install

```bash
git clone https://github.com/padmanabhan-r/on-hold.git
cd on-hold
pnpm install --frozen-lockfile
```

You should see pnpm finish with a list of packages added and no errors. It takes about a minute the first time.

## 3. Check that everything passes

```bash
pnpm test
```

You should see `Test Files  82 passed (82)` and `Tests  613 passed (613)`. The menu map's property-based tests, the
call engine's safety properties and the replays of recorded demo calls run here too, with no keys and no network. Optional, the same checks CI runs:

```bash
pnpm lint
pnpm typecheck
pnpm check:phones
pnpm build
```

Each ends with no errors. `pnpm build` writes the web app to `apps/web/dist`.

## 4. Run the app

```bash
./start.sh
```

It installs the packages if they're missing and starts the app (the same as
`pnpm --filter @on-hold/web dev --port 5173 --strictPort`).

You should see `VITE … ready` and `Local: http://localhost:5173/`. Open that address: the landing page, with the
recorded demo drawing its map beside the headline.

**Try it:** tap **Try a sample call**. The app opens at `/app/call` and the call starts: the map draws the main menu,
then the billing menu after the key 2, then the refund queue after the key 1, and the hold timer runs. After about 50
seconds a person answers: the map's last node turns green and **Join** appears. Then open **Past calls** to see the
call, its summary, the path it took and its own map. The app itself lives under `/app`.

## 5. Open it on your phone (optional)

A phone needs HTTPS for the app's service worker, and a Cloudflare quick tunnel gives the dev server that without a
Cloudflare account. Keep the dev server from step 4 running, and in a second terminal:

```bash
cloudflared tunnel --url http://localhost:5173
```

It prints an address like `https://<four-words>.trycloudflare.com`. Open it on your phone. The address changes each
time the tunnel starts. Besides `localhost`, the dev server accepts only `*.trycloudflare.com` names.

While the tunnel runs, anyone with the address can load your dev server. Stop it with Ctrl+C when you're done.

## 6. Live calls

A live call is real: the server places it from your Twilio number to the demo helpline, works the menu, waits on hold,
and rings the page when the simulated agent answers. Each one costs a few US cents of Twilio time, plus a little
speech-to-text and model use.

### Keys

The server reads them from `.env`, which you make from the example (never commit it):

```bash
cp .env.example .env
```

| Variable | Where to get it |
|---|---|
| `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN` | [Twilio Console](https://console.twilio.com/) → Account info, on the home page |
| `TWILIO_API_KEY_SID`, `TWILIO_API_KEY_SECRET` | Twilio Console → Account → API keys & tokens → Create API key (Standard). The page uses it to take the call in the browser |
| `ASSISTANT_PHONE_NUMBER`, `DEMO_HELPLINE_PHONE_NUMBER` | Twilio Console → Phone Numbers → Buy a number: two US numbers with voice, one for the assistant and one for the demo helpline (a number can't call itself). E.164, like `+1…` |
| `ELEVENLABS_API_KEY` | [ElevenLabs](https://elevenlabs.io/app/settings/api-keys) → Settings → API keys |
| `ELEVENLABS_MENU_VOICE_ID`, `ELEVENLABS_ASSISTANT_VOICE_ID`, `ELEVENLABS_AGENT_VOICE_ID` | Optional. Leave them empty: the demo speaks in three chosen voices, the phone menu, On Hold's assistant and Morgan the agent, and the clips in the repository are made in them. Another voice needs `node apps/server/scripts/generate-clips.ts` first (a plan with Eleven Music) |
| `ELEVENLABS_ASSISTANT_AGENT_ID` | Optional. On Hold's voice agent, which talks with a real company's voice assistant (a phone bot) until a person answers, is an ElevenLabs agent made by `node apps/server/scripts/setup-voice-agent.ts` (run it once with your own key and put the ID it prints here); `off` makes On Hold answer voice assistants with its own spoken clips. If the agent can't be reached during a call, On Hold falls back to those clips by itself |
| `ELEVENLABS_DEMO_AGENT_ID` | Optional. Morgan, the demo's agent, is an ElevenLabs agent made by `node apps/server/scripts/setup-eleven-agent.ts` (run it once with your own key and put the ID it prints here); `off` uses the helpline's own speech loop instead. If the agent can't be reached during a call, the helpline falls back to that loop by itself |
| `ANTHROPIC_API_KEY` | [Claude Console](https://platform.claude.com/settings/keys) → API keys |
| `PUBLIC_BASE_URL` | The HTTPS address Twilio and your phone reach: the tunnel address below, with no trailing slash |
| `ON_HOLD_OFF` | Optional. `on` refuses every new call |
| `REAL_CALL_RUN` | Optional, on this machine only. `1` counts every call against the spend gate described under "Run it" below; never set it on the deployed server |
| `COMPANY_LIST`, `COMPANY_LIST_FILE` | Optional. The real companies On Hold may call; see "Add a company" below |
| `DAILY_TWILIO_LIMIT_USD`, `SERVICE_MINUTES_PER_DAY` | Optional. No new call once the day's Twilio cost reaches the limit (default `1.00`); the whole service's call minutes a day (default `60`) |
| `SESSION_SECRET` | Optional. Turns on sign-in for real helplines: 32 or more random characters, e.g. from `openssl rand -base64 48` |
| `TWILIO_VERIFY_SERVICE_SID` | Twilio Console → Verify → Services → Create new (SMS on): the `VA…` SID. Sends the sign-in codes |
| `REVIEWER_PHONE_NUMBER`, `REVIEWER_CODE` | Optional. A test number and a fixed 6 to 10 digit code that sign in without a text, for an app store's reviewers; demo calls only |
| `OWNER_PHONE_NUMBER` | Optional. Your own number, so your account isn't held to one free call |

### Sign-in and the phone ring

Real helplines need an account: the user types their phone number, gets a code by text, and is signed in. When a
person answers a real call, On Hold rings that phone and asks them to press 1 to join (they can choose the browser
instead). To turn it on, set `SESSION_SECRET` and `TWILIO_VERIFY_SERVICE_SID`, then make the clips, which include the "press 1" clip:

```bash
node apps/server/scripts/generate-clips.ts
```

The server refuses to start with sign-in on and that clip missing. Each sign-in costs $0.05 for a successful
verification plus the text message ($0.0083 to a US number), from Twilio's Verify pricing.

In the app, **New call** then shows **Sign in for real calls**: type your mobile number, tap **Text me a code**, type
the code, and choose **Ring my phone** or **Ring this page**. The company list there comes from the server, and a
toll-free US or Canada number typed in place of a company is called after the dial rules pass; a number the rules
refuse gets its reason.

### Add a company

On Hold calls only the demo helpline and the companies on its list. The list holds each company's published
customer-service line, so it never goes in the repository: put it in `apps/server/companies.json` (git ignores that
file), or in `COMPANY_LIST` as one line of JSON, or point `COMPANY_LIST_FILE` at another `.json` file.

```json
[
  { "id": "example-airline", "name": "Example Airline", "number": "+1XXXXXXXXXX", "category": "airline" }
]
```

- `id`: lowercase letters, digits and dashes. `name`: what the app shows. `number`: E.164, from the company's own
  website. `category`: optional, one lowercase word.
- The server checks the list when it starts and refuses to start on a bad entry, naming its `id`, never its number.
  It refuses numbers outside the US and Canada, emergency and three-digit service numbers, premium-rate and other
  special numbers, and tax, benefits and bank lines (by `category` or by name). It checks every number again at the
  moment it dials.
- A real company needs a signed-in account; the demo helpline needs none. A typed number that matches a company on
  this list dials the list's number; any other toll-free US or Canada number is dialled once it passes the dial rules.
- Restart the server after you change the list.

### Run it

**The quick way:** `./start.sh live` opens the tunnel, builds the live app and starts the server with the tunnel's
address as `PUBLIC_BASE_URL`, then prints the address to open. Ctrl-C stops it all. It never changes the demo
number's setting, so step 3 below is still yours to run when you want the demo number to answer here.

**Step by step:**

1. Start a tunnel to the server's port, and put the address it prints into `PUBLIC_BASE_URL`:

   ```bash
   cloudflared tunnel --url http://127.0.0.1:8787
   ```

2. In a second terminal, build the live web app and start the server:

   ```bash
   pnpm --filter @on-hold/web build:live
   pnpm --filter @on-hold/server start
   ```

   You should see `server listening on http://127.0.0.1:8787, public at https://….trycloudflare.com`. If a variable
   is missing or malformed, it refuses to start and names it.

3. Point the demo number's calls at the server (it finds the number by exact match and keeps its old setting):

   ```bash
   node apps/server/scripts/point-voice-url.ts point
   ```

4. Open the tunnel address on your phone or laptop and tap **Try a sample call**. Tap **Listen in** to hear the call
   as it goes (your microphone stays off). While the call waits on hold, tap **Notify me** and **Allow the
   microphone**. When the simulated agent answers, the page turns green and rings, and a
   notification with a **Join** button appears if you allowed one: tap **Join** and talk. Keep the page open until
   then; the call rings there and nowhere else.

5. When you're done, give the demo number back its old setting:

   ```bash
   node apps/server/scripts/point-voice-url.ts restore
   ```

With `REAL_CALL_RUN=1` in `.env`, the server counts every call against a spend gate (at most 30 calls and $4.00 of
Twilio cost, counted from the calls it has placed, in `apps/server/.run/`), and refuses a call that could pass it.
`node apps/server/scripts/price-run.ts` shows what Twilio has billed so far.

Before changing how On Hold decides (the menu prompt or the voice agent's instructions), run the menu eval: `node
apps/server/scripts/menu-eval.ts --runs 2`. It asks the real model about real moments from every helpline tested so far and
should print that every case passes, so a fix for one helpline never breaks another. It costs a few cents. Without it, the daily dollar limit
(`DAILY_TWILIO_LIMIT_USD`) is the only spending check, as on the deployed server.

## 7. Deploy on AWS

The call server runs on AWS as one small EC2 instance in `us-east-1`, defined with AWS CDK in [`infra/`](infra/).
Caddy on the instance serves HTTPS with a free Let's Encrypt certificate and passes calls, pages and WebSockets to the
server's container. `infra/` is installed on its own, outside the workspace. You need the AWS CLI (2.32 or later),
Docker running (the deploy builds the server's image), and a subdomain whose DNS you control; the steps use
`call.example.com`.

What it costs a month, at on-demand prices in `us-east-1`:

| Part | Price | A month |
|---|---|---|
| EC2 `t4g.micro`, CPU credits set to standard so it never bills past its baseline | $0.0084 an hour | $6.13 |
| Its Elastic IP (a public IPv4 address) | $0.005 an hour | $3.65 |
| 8 GB `gp3` disk | $0.08 a GB | $0.64 |
| The server's image in ECR, about 0.5 GB, one more for each deploy until cleaned up | $0.10 a GB | about $0.05 |
| CloudWatch Logs, with US phone numbers masked | 5 GB a month free; masking $0.12 a GB scanned | under $0.01 |
| DynamoDB, four tables provisioned at 24 read and 24 write units in all | inside the always-free 25 and 25 | $0 |
| Parameter Store (standard), Run Command, Session Manager | free | $0 |
| Data out | the first 100 GB a month free | $0 |
| **In all** | | **about $10.50** |

On AWS's free account plan, that comes out of the sign-up credits and nothing is charged to a card.

1. Sign in to AWS and check it. Set a budget alarm in the console (Billing → Budgets) while you're there.

   ```bash
   aws login                    # or `aws configure sso`, or `aws configure` with an IAM user's access key
   aws sts get-caller-identity  # prints your account ID
   ```

   If you signed in with `aws login`, hand the session to the CDK CLI in this terminal before step 3:

   ```bash
   eval "$(aws configure export-credentials --format env)"
   ```

2. Install the CDK app and check it:

   ```bash
   cd infra
   pnpm install --ignore-workspace
   pnpm test && npx cdk synth --quiet -c domain=call.example.com
   ```

3. Put the keys in Parameter Store, from your `.env`, before the first deploy. Add `SESSION_SECRET`,
   `TWILIO_VERIFY_SERVICE_SID` and the others to `.env` first if you use sign-in. The script prints the names it put
   and the names that are missing, never a value; `--dry-run` shows the names without putting anything.

   ```bash
   node scripts/put-params.ts
   ```

4. Prepare the account once, then deploy with your subdomain:

   ```bash
   npx cdk bootstrap aws://ACCOUNT_ID/us-east-1
   npx cdk deploy -c domain=call.example.com
   ```

   It prints `ElasticIp`. The instance installs Docker and starts the server and Caddy by itself.

5. Point the subdomain at that address: an `A` record from `call.example.com` to the `ElasticIp` value. On Cloudflare,
   make it **DNS only** (the grey cloud), so Caddy can get its certificate. Within a few minutes
   `https://call.example.com/health` answers `ok`.

6. For every later deploy, deploy, then restart the server on the new image. The restart waits for no call to be
   live, because a restart drops a call in flight:

   ```bash
   npx cdk deploy -c domain=call.example.com
   node scripts/update-server.ts
   ```

   Run `node scripts/update-server.ts` on its own after changing a key with `put-params.ts`.

The deployed server keeps the caps, accounts and call records in DynamoDB, so a restart forgets none of
them (a call's transcript lines expire after 7 days by DynamoDB's TTL). It listens on every address of its private
Docker network (`LISTEN_HOST=0.0.0.0`), where only Caddy can reach it, and trusts only the `X-Forwarded-For` entry Caddy
adds for the caller's address (`TRUSTED_PROXY=proxy`). The instance has no SSH; open a shell on it from the console
(Systems Manager → Session Manager) if you ever need one. Its logs are in CloudWatch, in the log group the deploy prints.

## 8. Build the Android app

The Android app in [`apps/android`](apps/android/) is a trusted web activity: it opens the live web app at
`https://call.hammerlimbo.site/app` full screen, so it is always the same app as the web. It needs Android Studio (for its
JDK and SDK) and the upload key's properties file at `~/.config/hammerlimbo/keys/onhold-upload.properties` (or the path in
`ONHOLD_SIGNING`), holding `storeFile`, `storePassword`, `keyAlias` and `keyPassword`.

```bash
cd apps/android
export JAVA_HOME="/Applications/Android Studio.app/Contents/jbr/Contents/Home"
./gradlew bundleRelease                # app/build/outputs/bundle/release/app-release.aab, for Google Play
./gradlew packageReleaseUniversalApk   # app/build/outputs/apk_from_bundle/release/app-release-universal.apk, to install by hand
```

Android only opens the app full screen, without a browser bar, when the site vouches for it:
`https://call.hammerlimbo.site/.well-known/assetlinks.json` (from `apps/web/public/.well-known/assetlinks.json`) lists the
app's package and the SHA-256 fingerprint of the key that signed it. It lists two fingerprints: the upload key's
(read it with `keytool -list -v -keystore <storeFile> -alias <keyAlias>`) for builds installed by hand, and Google Play's
app signing key's (Play Console: Test and release, App integrity, App signing) for installs from the store. If either key
changes, update the file and redeploy the web app; until it matches, the app still opens, but with a thin browser bar on top.

A native Android app is in development in [`apps/android-native`](apps/android-native/). It isn't shipped yet; when it is in
step with the web app it will replace the trusted web activity as an update to the same Play listing, with a higher
versionCode than the trusted web activity's 4.

## Troubleshooting

| What you see | Why | Fix |
|---|---|---|
| `ERR_PNPM_UNSUPPORTED_ENGINE` or a Node.js version error | Node.js isn't version 24 | Install Node.js 24 and open a new terminal |
| `pnpm: command not found` | pnpm isn't enabled | `corepack enable`, then `corepack prepare pnpm@10.33.2 --activate` |
| `Port 5173 is in use` | Another dev server is running | Stop it, or use another port: `--port 5174` |
| `Blocked request. This host is not allowed` | The address isn't `localhost` or a `trycloudflare.com` tunnel | Open `http://localhost:5173`, or use the tunnel from step 5 |
| The tunnel address doesn't load at first | Cloudflare takes a few seconds to route a new tunnel | Wait ten seconds and reload |
| The phone shows an old version of the app | The service worker kept the earlier one | Reload once more, or clear the site's data in the browser |
| `Refusing to start: … is missing` | A variable isn't in `.env` | Add it (section 6), then start the server again |
| The call shows Cut off at once, and Twilio says `busy` | The tunnel stopped, so Twilio can't reach the server | Start a new tunnel, put its address in `PUBLIC_BASE_URL`, restart the server and point the number again |
| "This page couldn't get ready to ring" | The page couldn't get a token or reach Twilio | Check `TWILIO_API_KEY_SID` and `TWILIO_API_KEY_SECRET`, then tap Join to try again |
| "The microphone is blocked" | The browser was told not to allow it | Allow the microphone for the site in the browser's settings, then reload |
| A start is refused, naming a cap | A daily cap or a rate limit was reached | It says when it resets; the daily caps reset at 00:00 UTC |
