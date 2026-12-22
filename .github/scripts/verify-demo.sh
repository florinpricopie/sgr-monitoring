#!/usr/bin/env bash
set -euo pipefail

archive=${1:?Provide the demo archive path}
bundle=$(mktemp -d)
tar -xzf "$archive" -C "$bundle"
cd "$bundle"
export COMPOSE_PROJECT_NAME="sgr-smoke-$$"
docker image load --input images.tar
if [[ -n ${RELEASE_VERSION:-} ]]; then
  for service in backend frontend simulator; do
    docker image inspect "sgr-monitoring-$service:$RELEASE_VERSION" |
      jq -e --arg arch "$RELEASE_ARCH" --arg version "$RELEASE_VERSION" --arg sha "$GITHUB_SHA" '
        .[0] | .Os == "linux" and .Architecture == $arch and
        .Config.Labels["org.opencontainers.image.version"] == $version and
        .Config.Labels["org.opencontainers.image.revision"] == $sha'
  done
fi
trap 'docker compose down --volumes' EXIT
docker compose up --no-build --wait --wait-timeout 120

base=http://127.0.0.1:8080
device=$base/api/devices/sgr-01
get() { curl -fsS --max-time 5 "$1"; }
get "$base/" >/dev/null
get "$base/admin" >/dev/null
get "$base/admin/devices/sgr-01" >/dev/null
get "$base/api/devices" | jq -e 'length == 3'
for _ in {1..30}; do
  if get "$device" | jq -e '.latestReading != null and .mode == "active"' >/dev/null; then
    break
  fi
  sleep 1
done
get "$device" | jq -e '.latestReading != null and .mode == "active"'

change_mode() {
  local mode=$1 id status
  id=$(curl -fsS --max-time 5 --json "{\"type\":\"setMode\",\"mode\":\"$mode\"}" \
    "$device/commands" | jq -er '.commandId')
  for _ in {1..15}; do
    status=$(get "$device/commands/$id" | jq -er '.status')
    case "$status" in
      applied)
        get "$device" | jq -e --arg mode "$mode" --arg id "$id" \
          '.mode == $mode and .lastModeCommandId == $id'
        return ;;
      pending) sleep 1 ;;
      *) echo "$mode returned $status" >&2; return 1 ;;
    esac
  done
  echo "Timed out waiting for $mode" >&2
  return 1
}
change_mode maintenance
change_mode active
