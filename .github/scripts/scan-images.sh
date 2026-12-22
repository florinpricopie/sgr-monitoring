#!/usr/bin/env bash
set -euo pipefail

reports=${1:?Provide a report directory}
project=${COMPOSE_PROJECT_NAME:?Set the Compose project used for the build}
mkdir -p "$reports"
failed=0
for service in backend frontend simulator; do
  image="$project-$service:latest"
  report="$reports/$service.json"
  if ! trivy image --image-src docker --scanners vuln --exit-code 0 --no-progress \
    --format json --output "$report" "$image"; then
    failed=1
    continue
  fi
  if ! jq -e '.ArtifactType == "container_image" and (.Results | type == "array" and length > 0)
    and any(.Results[]; .Class == "os-pkgs")' "$report" >/dev/null; then
    echo "Incomplete scan for $image" >&2
    failed=1
    continue
  fi
  jq -r --arg name "$service" '
    [.Results[]?.Vulnerabilities[]?.Severity] |
    "\($name) — \(map(select(. == "CRITICAL")) | length) critical, \(map(select(. == "HIGH")) | length) high, \(length) total"
  ' "$report"
  # Keep the complete report, including findings without a vendor fix.
  if ! jq -e 'all(.Results[].Vulnerabilities[]?;
    (.Severity != "HIGH" and .Severity != "CRITICAL") or ((.FixedVersion // "") == ""))' "$report" >/dev/null; then
    echo "Fixable high or critical vulnerabilities in $image" >&2
    failed=1
  fi
done
exit "$failed"
