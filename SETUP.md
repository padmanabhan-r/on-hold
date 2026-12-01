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
pnpm --filter @on-hold/web dev --port 5173 --strictPort
```

You should see `VITE … ready` and `Local: http://localhost:5173/`. Open that address: the landing page, with the
recorded demo drawing its map beside the headline.

**Try it:** tap **Try the demo call**. The app opens at `/app/call` and the call starts: the map draws the main menu,
then the billing menu after the key 2, then the refund queue after the key 1, and the hold timer runs. After about 50
seconds a person answers: the map's last node turns green and **Join** appears. Then open **Past calls** to see the
call, its summary and the path it took, or **Saved menus** to see the saved map. The app itself lives under `/app`.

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
| `ELEVENLABS_VOICE_ID` | The voice the demo helpline speaks in. The clips in the repository are made in `6WwXjDDEMyNmFG95zycZ`; another voice needs `node apps/server/scripts/generate-clips.ts` first (a plan with Eleven Music) |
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
instead). To turn it on, set `SESSION_SECRET` and `TWILIO_VERIFY_SERVICE_SID`, then make the "press 1" clip once:

```bash
node apps/server/scripts/generate-clips.ts --phone-join
```

The server refuses to start with sign-in on and that clip missing. Each sign-in costs $0.05 for a successful
verification plus the text message ($0.0083 to a US number), from Twilio's Verify pricing.

In the app, **New call** then shows **Sign in for real calls**: type your mobile number, tap **Text me a code**, type
the code, and choose **Ring my phone** or **Ring this page**. The company list there comes from the server, and a
toll-free number typed in place of a company is looked up on the list; a number the rules refuse gets its reason.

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
- A real company needs a signed-in account; the demo helpline needs none. A number a user types is called only when
  it is toll-free and on this list, and then the list's number is dialled, never the typed one.
- Restart the server after you change the list.

### Run it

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

4. Open the tunnel address on your phone or laptop and tap **Try the demo call**. Tap **Listen in** to hear the call
   as it goes (your microphone stays off). While the call waits on hold, tap **Notify me** and **Allow the
   microphone**. When the simulated agent answers, the page turns green and rings, and a
   notification with a **Join** button appears if you allowed one: tap **Join** and talk. Keep the page open until
   then; the call rings there and nowhere else.

5. When you're done, give the demo number back its old setting:

   ```bash
   node apps/server/scripts/point-voice-url.ts restore
   ```

With `REAL_CALL_RUN=1` in `.env`, the server counts every call against a spend gate (at most 10 calls and $1.00 of
Twilio cost, counted from the calls it has placed, in `apps/server/.run/`), and refuses a call that could pass it.
`node apps/server/scripts/price-run.ts` shows what Twilio has billed so far. Without it, the daily dollar limit
(`DAILY_TWILIO_LIMIT_USD`) is the only spending check, as on the deployed server.

## 7. Deploy on AWS

The call server runs on AWS as one Fargate task behind a load balancer in `us-east-1`, defined with AWS CDK in
[`infra/`](infra/). `infra/` is installed on its own, outside the workspace. You need the AWS CLI, Docker running
(the deploy builds the server's image), and a subdomain whose DNS you control; the example below uses
`call.example.com`.

1. Sign in to AWS and check it. Set a budget alarm in the console (Billing → Budgets) while you're there.

   ```bash
   aws configure sso            # or `aws configure` with an IAM user's access key
   aws sts get-caller-identity  # prints your account ID
   ```

2. Install the CDK app, check it, and prepare the account once:

   ```bash
   cd infra
   pnpm install --ignore-workspace
   pnpm test && npx cdk synth --quiet
   npx cdk bootstrap aws://ACCOUNT_ID/us-east-1
   ```

3. Put the keys in AWS Secrets Manager as one JSON secret named `on-hold/server`, read from your `.env` without
   printing them (add `SESSION_SECRET`, `TWILIO_VERIFY_SERVICE_SID` and the others to `.env` first if you use sign-in):

   ```bash
   node -e "process.loadEnvFile('../.env'); const k = ['TWILIO_ACCOUNT_SID','TWILIO_AUTH_TOKEN','TWILIO_API_KEY_SID','TWILIO_API_KEY_SECRET','ASSISTANT_PHONE_NUMBER','DEMO_HELPLINE_PHONE_NUMBER','ELEVENLABS_API_KEY','ANTHROPIC_API_KEY','SESSION_SECRET','TWILIO_VERIFY_SERVICE_SID','REVIEWER_PHONE_NUMBER','REVIEWER_CODE','OWNER_PHONE_NUMBER','COMPANY_LIST']; require('fs').writeFileSync('/tmp/on-hold-secret.json', JSON.stringify(Object.fromEntries(k.map((x) => [x, process.env[x] ?? '']))), { mode: 0o600 })"
   aws secretsmanager create-secret --region us-east-1 --name on-hold/server --secret-string file:///tmp/on-hold-secret.json
   rm /tmp/on-hold-secret.json
   ```

4. Deploy, with your subdomain:

   ```bash
   npx cdk deploy -c domain=call.example.com
   ```

   The deploy waits for the certificate. In a second terminal, read the record that proves the domain is yours:

   ```bash
   ARN=$(aws acm list-certificates --region us-east-1 --query "CertificateSummaryList[?DomainName=='call.example.com'].CertificateArn" --output text)
   aws acm describe-certificate --region us-east-1 --certificate-arn "$ARN" --query "Certificate.DomainValidationOptions[0].ResourceRecord"
   ```

   Add it at your DNS host as a `CNAME`, its `Name` pointing to its `Value` (on Cloudflare: **DNS only**, the grey
   cloud). The deploy carries on within a few minutes and prints `LoadBalancerDns`.

5. Point the subdomain at the load balancer: a `CNAME` from `call.example.com` to the `LoadBalancerDns` value, DNS
   only again. Then `https://call.example.com/health` answers `ok`.

The deployed server keeps the caps, accounts, saved menus and call records in DynamoDB, so a redeploy forgets none of
them (a call's transcript lines expire after 7 days by DynamoDB's TTL). It listens on every address inside its container
(`LISTEN_HOST=0.0.0.0`), and trusts only the load balancer's `X-Forwarded-For` entry for the caller's address
(`TRUSTED_PROXY=alb`). A deploy replaces the one task, so wait until no call is live before you deploy.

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
