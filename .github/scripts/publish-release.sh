#!/usr/bin/env bash
set -euo pipefail

[[ ${GITHUB_ACTIONS:-} == true && ${GITHUB_EVENT_NAME:-} == push &&
   ${GITHUB_REPOSITORY:-} == florinpricopie/sgr-monitoring &&
   ${GITHUB_REF_TYPE:-} == tag ]] || { echo 'Publication requires a public upstream tag push.' >&2; exit 1; }
version=$(bash .github/scripts/release-version.sh "$GITHUB_REF_NAME")
repo="repos/$GITHUB_REPOSITORY"
[[ $(gh api "$repo" --jq .visibility) == public ]] || { echo "Repository must be public." >&2; exit 1; }
[[ $(gh api "$repo/commits/$version" --jq .sha) == "$(git rev-parse HEAD)" ]] || { echo "Tag changed." >&2; exit 1; }
existing=$(gh api --paginate "$repo/releases" --jq '.[].tag_name')
if grep -Fxq "$version" <<< "$existing"; then
  echo "Release $version already exists. Choose a new version." >&2
  exit 1
fi

operation=${1:?Expected images or release}
cd "${2:?Release directory required}"
archives=("sgr-monitoring-$version-"{compose,linux-amd64,linux-arm64}.tar.gz)
shasum -a 256 "${archives[@]}" | cmp - SHA256SUMS
case "$operation" in
  release)
    gh release create "$version" --verify-tag --title "SGR Monitoring $version" \
      --notes-file RELEASE.md --generate-notes SHA256SUMS "${archives[@]}"
    exit 0 ;;
  images) ;;
  *) exit 1 ;;
esac
export DOCKER_CONFIG
DOCKER_CONFIG=$(mktemp -d)
echo "$GH_TOKEN" | docker login ghcr.io -u "$GITHUB_ACTOR" --password-stdin
trap 'docker logout ghcr.io >/dev/null' EXIT
prefix=ghcr.io/florinpricopie/sgr-monitoring
services=(backend frontend simulator)
for arch in amd64 arm64; do
  tar -xOzf "sgr-monitoring-$version-linux-$arch.tar.gz" images.tar | docker image load
  for service in "${services[@]}"; do
    target="$prefix-$service:$version-$arch"
    docker image tag "sgr-monitoring-$service:$version" "$target"
    docker image push --platform "linux/$arch" "$target"
  done
done
for service in "${services[@]}"; do
  target="$prefix-$service:$version"
  docker buildx imagetools create --tag "$target" "$target-amd64" "$target-arm64"
done
