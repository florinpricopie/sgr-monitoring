#!/usr/bin/env bash
set -euo pipefail

version=$(bash .github/scripts/release-version.sh "${1:-}")
out=${2:?Directory containing the two verified archives}
bundle=$(mktemp -d)
prefix=ghcr.io/florinpricopie/sgr-monitoring
for arch in amd64 arm64; do
  archive="$out/sgr-monitoring-$version-linux-$arch.tar.gz"
  tar -xOzf "$archive" compose.yaml > "$bundle/$arch.json"
  jq -e --arg version "$version" '
    .services as $services |
    all("backend", "frontend", "simulator"; $services[.].image == ("sgr-monitoring-" + . + ":" + $version))
  ' "$bundle/$arch.json" >/dev/null
  tar -xOzf "$archive" mosquitto/mosquitto.conf | cmp - mosquitto/mosquitto.conf
done
cmp "$bundle/amd64.json" "$bundle/arm64.json"

# Derive the pull-only distribution from the exact configuration exercised by both smoke tests.
jq --arg prefix "$prefix" --arg version "$version" '
  .name = "sgr-monitoring"
  | reduce ["backend", "frontend", "simulator"][] as $service (.;
      .services[$service].image = ($prefix + "-" + $service + ":" + $version))
' "$bundle/amd64.json" > "$bundle/compose.yaml"
mkdir "$bundle/mosquitto"
cp mosquitto/mosquitto.conf "$bundle/mosquitto/"
docker compose -f "$bundle/compose.yaml" config --quiet
jq -e 'all(.services[]; has("image") and (has("build") | not))' "$bundle/compose.yaml" >/dev/null
tar -C "$bundle" -czf "$out/sgr-monitoring-$version-compose.tar.gz" compose.yaml mosquitto
(
  cd "$out"
  shasum -a 256 "sgr-monitoring-$version-"{compose,linux-amd64,linux-arm64}.tar.gz > SHA256SUMS
  shasum -a 256 -c SHA256SUMS
)
cat > "$out/RELEASE.md" <<EOF
## Run SGR Monitoring $version

**Breaking API change.** The catalog, device detail, command status and inbox GET routes now return HTTP 404.
Use [GraphQL for device reads](https://github.com/florinpricopie/sgr-monitoring/blob/$version/docs/api.md#device-read-migration).
Both REST writes and the readiness probe remain available.
See the [rollback instructions](https://github.com/florinpricopie/sgr-monitoring/blob/$version/docs/releases.md#device-read-cutover) before upgrading.

Download \`sgr-monitoring-$version-compose.tar.gz\` and \`SHA256SUMS\` into an empty directory.
Use Docker Compose on Linux AMD64 or ARM64, including Docker Desktop.

\`\`\`sh
grep '  sgr-monitoring-$version-compose.tar.gz$' SHA256SUMS | shasum -a 256 -c -
tar -xzf sgr-monitoring-$version-compose.tar.gz
docker compose pull
docker compose up -d --wait
\`\`\`

Open [the map](http://localhost:8080/) and [operator console](http://localhost:8080/admin).
Stop with \`docker compose down\`. Volumes retain demo data.

Alternatively, extract the Linux archive for your CPU, run \`docker image load -i images.tar\`
and \`docker compose up --no-build -d --wait\`. PostgreSQL and Mosquitto may still need a download.
EOF
