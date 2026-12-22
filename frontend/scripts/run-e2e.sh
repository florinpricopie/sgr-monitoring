#!/usr/bin/env bash
set -euo pipefail

# Unique project, database and simulator volumes for each run.
project="sgr-e2e-$(node -p 'crypto.randomUUID()')"
files=(-f ../compose.yaml -f tests/e2e/compose.yaml)
if [[ ${1:-} == --realtime ]]; then
  shift
  files+=(-f ../compose.sqs.yaml -f ../compose.realtime.yaml -f tests/e2e/realtime.yaml)
  export SGR_E2E_MODE=realtime
else
  export SGR_E2E_MODE=polling
fi
compose() {
  docker compose -p "$project" "${files[@]}" "$@"
}
. ../.github/scripts/compose-cleanup.sh

if [[ $SGR_E2E_MODE == realtime ]]; then
  # Discover the random socket port before Vite embeds the URL.
  compose up --build --wait --wait-timeout 180 backend simulator
  socket="$(compose port websocket 80)"
  compose build --build-arg "VITE_WEBSOCKET_URL=ws://$socket/ws" frontend
  compose up --no-deps --wait frontend
else
  compose up --build --wait --wait-timeout 120
fi
export SGR_E2E_SIMULATOR="$(compose ps -q simulator)"
export SGR_E2E_URL="http://$(compose port frontend 80)"
playwright test "$@"
