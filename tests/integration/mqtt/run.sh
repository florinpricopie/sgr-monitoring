#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../../.."
project="sgr-mqtt-$(node -p 'crypto.randomUUID()')"
compose() {
  docker compose -p "$project" -f compose.yaml -f tests/integration/mqtt/compose.yaml "$@"
}
. ./.github/scripts/compose-cleanup.sh
compose up --build -d --wait --wait-timeout 120 simulator
. ./.github/scripts/graphql-reads.sh
base="http://$(compose port backend 3000)"
device="$base/devices/sgr-01"
submit_mode() {
  curl --max-time 4 -fsS --json "{\"type\":\"setMode\",\"mode\":\"$1\"}" "$device/commands" | jq -er .commandId
}
await_state() {
  local reader=$1 condition=$2
  for _ in {1..35}; do
    if "$reader" "${id:-}" | jq -e --arg previous "${previous:-}" --arg id "${id:-}" "$condition" >/dev/null; then return; fi
    sleep 1
  done
  echo "Timed out waiting for $condition" >&2
  return 1
}

await_state read_device '.latestReading != null'
compose stop mosquitto
previous=$(read_device | jq -er '.latestReading.measuredAt')
id=$(submit_mode maintenance)
await_state read_command '.status == "expired"'
compose start mosquitto
await_state read_device '.latestReading.measuredAt > $previous and .mode == "active"'
read_command "$id" | jq -e '.status == "expired"'
for mode in maintenance active; do
  id=$(submit_mode "$mode")
  await_state read_command '.status == "applied"'
  await_state read_device ".lastModeCommandId == \$id and .mode == \"$mode\""
  if [[ $mode == maintenance ]]; then
    compose run --rm --no-deps -T simulator node --input-type=module - "$id" <<'JS'
import assert from 'node:assert/strict';
import { bootstrapDevices } from './src/bootstrap.js';
import { DeviceSimulator } from './src/device-simulator.js';
import { EventQueue } from './src/event-queue.js';
const profile = { id: 'sgr-01', initialFillPercent: 0 };
const store = new EventQueue(':memory:');
await bootstrapDevices([profile], store, process.env.BACKEND_GRAPHQL_URL);
const machine = new DeviceSimulator(profile.id, profile, store);
assert.equal(machine.modeState.mode, 'maintenance');
assert.equal(machine.modeState.commandId, process.argv[2]);
store.close();
JS
  fi
done
compose stop db
test "$(curl -sS --max-time 8 -o /dev/null -w '%{http_code}' "$base/ready")" = 503
echo 'PASS paused bootstrap and unavailable database'
echo 'PASS MQTT outage, expiry, fresh telemetry and both command directions'
