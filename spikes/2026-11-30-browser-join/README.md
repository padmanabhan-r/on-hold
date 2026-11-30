THROWAWAY spike. Not product code; nothing outside `spikes/` may import it.

# Browser join: take the Browser_Leg of a live demo call

A hand-run driver for proving the person-answered hand-over (`call-engine` task 9) on a real call before the web app
joins live calls itself. It plays the part of an On Hold page in a browser:

1. asks the running server for this browser's Access_Token (`GET /api/token`), which also gives it an Anonymous_Id
   cookie;
2. opens a page in headless Chrome with a fake microphone and registers with Twilio's Voice JavaScript SDK
   (`@twilio/voice-sdk` 2.19.0) under that token's identity;
3. starts one call to the demo helpline (`POST /api/calls`) with the same cookie;
4. taps Join two seconds after the Browser_Leg rings, and stays on until the call ends;
5. prints the page's log and the call's Call_Events, timed from the start request.

## Guards

- Places at most one call per run and never retries. The server's own spend gate decides whether it is placed.
- The only company it can name is `demo-helpline`, the fictional demo company. The server looks the number up on its
  allow-list; this script never sees a number.
- The page is served on `127.0.0.1` only. No audio is recorded.

## Run it

The server must be running (`pnpm --filter @on-hold/server start`) behind its tunnel, with the demo number pointed at it.

```sh
pnpm install --ignore-workspace
node join.ts 200
```
