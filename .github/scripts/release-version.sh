#!/usr/bin/env bash
set -euo pipefail

version=${1:-}
number='(0|[1-9][0-9]*)'
if [[ ! $version =~ ^v$number\.$number\.$number$ || ${#version} -gt 120 ]]; then
  echo 'Expected a stable vMAJOR.MINOR.PATCH without leading zeroes (max 120 characters).' >&2
  exit 1
fi
printf '%s\n' "$version"
