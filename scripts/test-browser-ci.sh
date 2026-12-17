#!/usr/bin/env bash
set -euo pipefail
suite="${1:?Supply a browser suite name}"
log="${RUNNER_TEMP:-/tmp}/world-sim-http.log"
python3 -m http.server 8080 --bind 127.0.0.1 > "$log" 2>&1 &
server=$!
trap 'kill "$server" 2>/dev/null || true' EXIT
for i in {1..20}; do
  if curl -fsS http://127.0.0.1:8080/ >/dev/null 2>&1; then
    if ! WORLDBUILDER_TEST_URL=http://127.0.0.1:8080 node tests/browser-smoke.mjs "$suite"; then
      tail -30 "$log"
      exit 1
    fi
    exit 0
  fi
  sleep 1
done
cat "$log"
exit 1
