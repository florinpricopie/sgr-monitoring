#!/usr/bin/env bash
set -euo pipefail

base=(-f compose.yaml)
sqs=("${base[@]}" -f compose.sqs.yaml)
realtime=("${sqs[@]}" -f compose.realtime.yaml)
browser=("${base[@]}" -f frontend/tests/e2e/compose.yaml)
validate() {
  docker compose -p sgr-check "$@" config --quiet
}

validate "${base[@]}"
validate "${sqs[@]}"
validate "${realtime[@]}"
validate "${realtime[@]}" -f tests/integration/realtime/compose.yaml
validate "${browser[@]}"
validate "${browser[@]}" -f compose.sqs.yaml -f compose.realtime.yaml -f frontend/tests/e2e/realtime.yaml
validate "${base[@]}" -f tests/integration/mqtt/compose.yaml
