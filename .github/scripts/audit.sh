#!/usr/bin/env bash
set -euo pipefail

reports=${1:?Provide a report directory}
mkdir -p "$reports"
failed=0
for project in backend frontend simulator lambdas/realtime .github; do
  name=${project##*/}
  report="$reports/${name#.}.json"
  status=0
  npm --prefix "$project" audit --include=dev --audit-level=moderate --json > "$report" || status=$?
  if ! jq -e '(.error == null) and (.metadata.vulnerabilities |
    [.critical,.high,.moderate,.low,.info] as $counts |
    all($counts[]; type == "number" and . >= 0) and ($counts | add) == .total)' "$report" >/dev/null; then
    echo "Could not audit $project" >&2
    failed=1
    continue
  fi
  jq -r --arg name "$project" '.metadata.vulnerabilities |
    "\($name) — \(.critical) critical, \(.high) high, \(.moderate) moderate, \(.low) low"' "$report"
  if [[ $status != 0 ]] || ! jq -e '.metadata.vulnerabilities | .moderate + .high + .critical == 0' "$report" >/dev/null; then
    failed=1
  fi
done
exit "$failed"
