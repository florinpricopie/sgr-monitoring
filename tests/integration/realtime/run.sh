#!/bin/sh
set -eu
cd "$(dirname "$0")/../../.."

# Compose also uses this name to select the network for Floci's Lambda containers.
random=$(od -An -N 12 -tx1 /dev/urandom)
suffix=$(printf '%s' "$random" | tr -d '[:space:]')
test "${#suffix}" -eq 24
project="sgr-realtime-test-$suffix"
echo "Compose project: $project"

compose() {
  docker compose -p "$project" \
    -f compose.yaml -f compose.sqs.yaml -f compose.realtime.yaml \
    -f tests/integration/realtime/compose.yaml "$@"
}
. ./.github/scripts/compose-cleanup.sh
compose run --build --rm verify

# The verifier removes the test queue and commits a command for sgr-03.
pending() {
  compose exec -T db psql -U sgr -Atc "SELECT id FROM device_change_outbox WHERE device_id = 'sgr-03'"
}
id=$(pending)
test -n "$id"
compose restart --no-deps backend
test "$(pending)" = "$id"
compose run --rm --no-deps -e RECOVERY_ID="$id" verify
test -z "$(pending)"
echo "PASS outbox drained after backend restart and queue recovery"
