#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../../.."
project="sgr-mqtt-$(node -p 'crypto.randomUUID()')"
compose() {
  docker compose -p "$project" -f compose.yaml -f tests/integration/mqtt/compose.yaml "$@"
}
. ./.github/scripts/compose-cleanup.sh
compose up --build -d --wait --wait-timeout 120 simulator
device="http://$(compose port backend 3000)/devices/sgr-01"
get() { curl --max-time 4 -fsS "$device$1"; }
command() {
  curl --max-time 4 -fsS --json "{\"type\":\"setMode\",\"mode\":\"$1\"}" "$device/commands" | jq -er .commandId
}
await_state() {
  local path=$1 condition=$2
  for _ in {1..35}; do
    if get "$path" | jq -e --arg previous "${previous:-}" --arg id "${id:-}" "$condition" >/dev/null; then return; fi
    sleep 1
  done
  echo "Timed out waiting for $condition" >&2
  return 1
}

await_state '' '.latestReading != null'
compose stop mosquitto
previous=$(get '' | jq -er '.latestReading.measuredAt')
id=$(command maintenance)
await_state "/commands/$id" '.status == "expired"'
compose start mosquitto
await_state '' '.latestReading.measuredAt > $previous and .mode == "active"'
get "/commands/$id" | jq -e '.status == "expired"'
for mode in maintenance active; do
  id=$(command "$mode")
  await_state "/commands/$id" '.status == "applied"'
  await_state '' ".lastModeCommandId == \$id and .mode == \"$mode\""
done
echo 'PASS MQTT outage, expiry, fresh telemetry and both command directions'
