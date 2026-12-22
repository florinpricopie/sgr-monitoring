#!/usr/bin/env bash
set -euo pipefail

version=$(bash .github/scripts/release-version.sh "${1:-}")
prefix=ghcr.io/florinpricopie/sgr-monitoring
export DOCKER_CONFIG
DOCKER_CONFIG=$(mktemp -d)
services=(backend frontend simulator)
for service in "${services[@]}"; do
  docker buildx imagetools inspect --raw "$prefix-$service:$version" |
    jq -e '[.manifests[].platform | select(.os == "linux") | .architecture] | sort == ["amd64","arm64"]' ||
    { echo "Check public GHCR visibility and platforms for $service, then rerun the failed job." >&2; exit 1; }
  for arch in amd64 arm64; do
    docker pull --platform "linux/$arch" "$prefix-$service:$version"
  done
done
