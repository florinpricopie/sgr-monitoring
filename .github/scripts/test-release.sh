#!/usr/bin/env bash
# Exercise the release boundary without a registry, credentials or real image layers.
set -euo pipefail

reject() {
  if "$@" >/dev/null 2>&1; then
    echo "Expected rejection: $*" >&2
    exit 1
  fi
}
for tag in v0.0.0 v1.2.3 v100.20.30; do
  [[ $(bash .github/scripts/release-version.sh "$tag") == "$tag" ]] || exit 1
done
for tag in '' 1.2.3 v1.0 v01.0.0 v1.02.3 v1.2.03 v1.0.0-rc.1 v1.0.0+build 'v1.0.0/next'; do
  reject bash .github/scripts/release-version.sh "$tag"
done

temp=$(mktemp -d)
trap 'rm -rf "$temp"' EXIT
export PATH="$temp:$PATH" LOG="$temp/commands" TMPDIR="$temp"
export GITHUB_ACTIONS=true GITHUB_REPOSITORY=florinpricopie/sgr-monitoring
export GITHUB_EVENT_NAME=push GITHUB_REF_TYPE=tag GITHUB_REF_NAME=v1.2.3
export GH_TOKEN=placeholder GITHUB_ACTOR=test
cat > "$temp/gh" <<'MOCK'
#!/usr/bin/env bash
case "$*" in
  *commits/*) echo "${REVISION:-$(git rev-parse HEAD)}" ;;
  *releases*) echo "${EXISTING:-}" ;;
  *visibility*) echo "${VISIBILITY:-public}" ;;
  'release create '*) echo "$*" >> "$LOG" ;;
  *) exit 1 ;;
esac
MOCK
cat > "$temp/docker" <<'MOCK'
#!/usr/bin/env bash
echo "$*" >> "$LOG"
case "$*" in
  'pull '*)
    [[ -z ${DENIED:-} && -n ${DOCKER_CONFIG:-} && ! -f $DOCKER_CONFIG/config.json ]] || exit 1 ;;
  'login '*|'image load') cat >/dev/null ;;
  'buildx imagetools inspect '*)
    [[ -z ${INCOMPLETE:-} ]] || exit 1
    echo '{"manifests":[{"platform":{"os":"linux","architecture":"amd64"}},{"platform":{"os":"linux","architecture":"arm64"}}]}' ;;
esac
MOCK
chmod +x "$temp/gh" "$temp/docker"
[[ $(command -v gh) == "$temp/gh" && $(command -v docker) == "$temp/docker" ]] || exit 1
(
  cd "$temp"
  touch images.tar RELEASE.md
  for variant in compose linux-amd64 linux-arm64; do
    tar -czf "sgr-monitoring-v1.2.3-$variant.tar.gz" images.tar
  done
  shasum -a 256 sgr-monitoring-*.tar.gz > SHA256SUMS
)
publish=(bash .github/scripts/publish-release.sh images "$temp")
reject env GITHUB_EVENT_NAME=workflow_dispatch "${publish[@]}"
reject env GITHUB_REPOSITORY=example/fork "${publish[@]}"
reject env VISIBILITY=private "${publish[@]}"
reject env REVISION=changed "${publish[@]}"
reject env EXISTING=v1.2.3 "${publish[@]}"
[[ ! -e $LOG ]] || exit 1
pulls=(bash .github/scripts/verify-pulls.sh v1.2.3)
release=(bash .github/scripts/publish-release.sh release "$temp")
reject env INCOMPLETE=1 "${pulls[@]}"
reject env DENIED=1 "${pulls[@]}"
if grep -q '^release create ' "$LOG"; then exit 1; fi
: > "$LOG"
"${publish[@]}"
if grep -q '^release create ' "$LOG"; then exit 1; fi
"${pulls[@]}"
for service in backend frontend simulator; do
  for arch in amd64 arm64; do
    grep -Fxq "pull --platform linux/$arch ghcr.io/florinpricopie/sgr-monitoring-$service:v1.2.3" "$LOG"
  done
done
"${release[@]}"
[[ $(grep -c '^image push --platform ' "$LOG") == 6 ]] || exit 1
[[ $(grep -c '^buildx imagetools create ' "$LOG") == 3 ]] || exit 1
[[ $(grep -c '^buildx imagetools inspect ' "$LOG") == 3 ]] || exit 1
grep -q '^release create v1.2.3 --verify-tag ' "$LOG"
: > "$LOG"
echo invalid >> "$temp/sgr-monitoring-v1.2.3-compose.tar.gz"
reject "${publish[@]}"
reject "${release[@]}"
[[ ! -s $LOG ]] || exit 1
echo 'Release policy and simulated publication passed.'
