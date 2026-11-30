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

You should see `Test Files  42 passed (42)` and `Tests  313 passed (313)`. The menu map's property-based tests run
here too. Optional, the same checks CI runs:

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

You should see `VITE … ready` and `Local: http://localhost:5173/`. Open that address.

**Try it:** tap **Try it**. Within a few seconds the call starts: the map draws the main menu, then the billing menu
after the key 2, then the refund queue after the key 1, and the hold timer runs. After about 50 seconds a person
answers: the map's last node turns green and **Join** appears. Then open **Saved menus and past calls** to see the
saved map.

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

The live call engine, the demo helpline and its deploy are being built. They read these from `.env`, which you make
from the example (never commit it):

```bash
cp .env.example .env
```

| Variable | Where to get it |
|---|---|
| `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN` | [Twilio Console](https://console.twilio.com/) → Account info, on the home page |
| `ASSISTANT_PHONE_NUMBER`, `DEMO_HELPLINE_PHONE_NUMBER` | Twilio Console → Phone Numbers → Buy a number: two US numbers with voice, one for the assistant and one for the demo helpline (a number can't call itself) |
| `ELEVENLABS_API_KEY` | [ElevenLabs](https://elevenlabs.io/app/settings/api-keys) → Settings → API keys. A plan with Eleven Music, for the demo helpline's hold music |
| `ANTHROPIC_API_KEY` | [Claude Console](https://platform.claude.com/settings/keys) → API keys |
| `PUBLIC_BASE_URL` | The HTTPS address Twilio reaches: the tunnel address from step 5 in development |
| `AWS_REGION` | `us-east-1` |

This section grows with the steps to run a live call once the engine lands.

## Troubleshooting

| What you see | Why | Fix |
|---|---|---|
| `ERR_PNPM_UNSUPPORTED_ENGINE` or a Node.js version error | Node.js isn't version 24 | Install Node.js 24 and open a new terminal |
| `pnpm: command not found` | pnpm isn't enabled | `corepack enable`, then `corepack prepare pnpm@10.33.2 --activate` |
| `Port 5173 is in use` | Another dev server is running | Stop it, or use another port: `--port 5174` |
| `Blocked request. This host is not allowed` | The address isn't `localhost` or a `trycloudflare.com` tunnel | Open `http://localhost:5173`, or use the tunnel from step 5 |
| The tunnel address doesn't load at first | Cloudflare takes a few seconds to route a new tunnel | Wait ten seconds and reload |
| The phone shows an old version of the app | The service worker kept the earlier one | Reload once more, or clear the site's data in the browser |
