#!/usr/bin/env bash
set -euo pipefail

output=${1:?Provide an absolute archive path}
project=${COMPOSE_PROJECT_NAME:?Set a unique Compose project name}
bundle=$(mktemp -d)
prefix=$project
tag=latest
if [[ -n ${RELEASE_VERSION:-} ]]; then
  tag=$(bash .github/scripts/release-version.sh "$RELEASE_VERSION")
  prefix=sgr-monitoring
  for service in backend frontend simulator; do
    docker image tag "$project-$service:latest" "$prefix-$service:$tag"
  done
fi
mkdir "$bundle/mosquitto"
cp mosquitto/mosquitto.conf "$bundle/mosquitto/"

# Keep the broker bind mount relative and make the archive independent of source directories.
docker compose config --format json --no-path-resolution |
  jq -S --arg project "$prefix" --arg tag "$tag" '
    del(.networks.default.name, .volumes[].name) | .name = $project
    | .services |= with_entries(
        if .value.build then
          .value.image = ($project + "-" + .key + ":" + $tag) | del(.value.build)
        else . end)
  ' > "$bundle/compose.yaml"

docker image save --output "$bundle/images.tar" \
  "$prefix-backend:$tag" "$prefix-frontend:$tag" "$prefix-simulator:$tag"
tar -C "$bundle" -czf "$output" compose.yaml mosquitto images.tar
