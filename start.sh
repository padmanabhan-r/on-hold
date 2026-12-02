#!/usr/bin/env bash
# Starts On Hold on this machine.
#
#   ./start.sh         the app at http://localhost:5173, with the recorded sample call. No keys needed.
#   ./start.sh live    the live app and the call server, reachable through a Cloudflare quick tunnel.
#                      Needs .env filled in (see SETUP.md, "Live calls") and cloudflared installed.
#
# Ctrl-C stops everything it started.
set -euo pipefail
cd "$(dirname "$0")"

if ! command -v pnpm >/dev/null 2>&1; then
  echo "pnpm is not installed. Install Node.js 24 and pnpm 10 first (SETUP.md, step 1)." >&2
  exit 1
fi
if [ ! -d node_modules ]; then
  echo "Installing packages…"
  pnpm install
fi

mode="${1:-sample}"

if [ "$mode" = "sample" ]; then
  echo "Starting the app at http://localhost:5173. Open it and tap Try a sample call."
  exec pnpm --filter @on-hold/web dev --port 5173 --strictPort
fi

if [ "$mode" != "live" ]; then
  echo "Usage: ./start.sh [live]" >&2
  exit 1
fi

if [ ! -f .env ]; then
  echo "No .env file. Copy .env.example to .env and fill it in (SETUP.md, \"Live calls\")." >&2
  exit 1
fi
if ! command -v cloudflared >/dev/null 2>&1; then
  echo "cloudflared is not installed. On macOS: brew install cloudflared" >&2
  exit 1
fi

port="${PORT:-8787}"
log="$(mktemp -t on-hold-tunnel.XXXXXX)"
pids=()
cleanup() {
  for pid in ${pids[@]+"${pids[@]}"}; do kill "$pid" 2>/dev/null || true; done
  rm -f "$log"
}
trap cleanup EXIT INT TERM

echo "Opening a tunnel to port ${port}…"
cloudflared tunnel --url "http://127.0.0.1:$port" >"$log" 2>&1 &
pids+=("$!")
url=""
for _ in $(seq 1 30); do
  url="$(grep -oE 'https://[a-z0-9-]+\.trycloudflare\.com' "$log" | head -1 || true)"
  [ -n "$url" ] && break
  sleep 1
done
if [ -z "$url" ]; then
  echo "The tunnel didn't start. Its output:" >&2
  cat "$log" >&2
  exit 1
fi

echo "Building the live app…"
if ! pnpm --filter @on-hold/web build:live >"$log.build" 2>&1; then
  echo "The live app failed to build:" >&2
  cat "$log.build" >&2
  exit 1
fi
rm -f "$log.build"

echo
echo "  On Hold is starting at $url"
echo "  Open that address in a browser. Calls from it are real calls and cost money."
echo "  The demo helpline's number still answers at the deployed server; this script never changes it."
echo
PUBLIC_BASE_URL="$url" PORT="$port" pnpm --filter @on-hold/server start &
pids+=("$!")
wait ${pids[@]+"${pids[@]}"}
