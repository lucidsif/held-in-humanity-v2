#!/bin/bash
# Screenshot the built EmDash site (1280 full-page + 390) via headless Chrome
# on a throwaway profile; kills the temp server and profile on exit.
#
# Usage: shoot.sh [PORT] [OUT1280] [OUT390]
#   PORT     default 4401
#   OUT1280  default /tmp/after-home-1280-full.png
#   OUT390   default /tmp/after-home-390.png
#
# Requires: run from the project root, with `npx astro build` done first.
set -u
DIR="${HH_DIR:-$PWD}"
[[ -f "$DIR/package.json" && -d "$DIR/dist/server" ]] || { echo "HH_DIR (default cwd) must be the project root with a fresh build"; exit 1; }
NODE=/Users/lucid_ego/.nvm/versions/node/v24.0.1/bin/node
CHROME='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
PORT=${1:-4401}
OUT1280=${2:-/tmp/after-home-1280-full.png}
OUT390=${3:-/tmp/after-home-390.png}
cd "$DIR" || exit 1
PROF=$(mktemp -d)
SRV=
trap '[[ -n "$SRV" ]] && kill "$SRV" 2>/dev/null; rm -rf "$PROF"' EXIT
HOST=127.0.0.1 PORT="$PORT" "$NODE" dist/server/entry.mjs &>/tmp/emdash-server.log &
SRV=$!
sleep 3
# sanity: make sure OUR server owns the port (stale servers from other
# sessions may squat ports; see the owner pid before trusting the shot)
lsof -i :"$PORT" -P 2>/dev/null | awk 'NR==2 {print "port'$PORT' owner pid:", $2}'
curl -s -o /dev/null -w 'server=%{http_code}\n' "http://127.0.0.1:$PORT/" || { cat /tmp/emdash-server.log; exit 1; }
"$CHROME" --headless=new --user-data-dir="$PROF" --window-size=1280,7200 --hide-scrollbars \
  --screenshot="$OUT1280" --virtual-time-budget=8000 "http://127.0.0.1:$PORT/" 2>&1 | tail -1
"$CHROME" --headless=new --user-data-dir="$PROF" --window-size=390,6000 --hide-scrollbars \
  --screenshot="$OUT390" --virtual-time-budget=8000 "http://127.0.0.1:$PORT/" 2>&1 | tail -1
ls -la "$OUT1280" "$OUT390"
