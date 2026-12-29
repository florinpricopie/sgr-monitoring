# Versioned releases

The [release workflow](../.github/workflows/release.yml) distributes the default polling demo. It does not deploy a service. The optional realtime stack still uses the [source setup](realtime.md).

## Run a published version

When a version is available, choose a stable tag from [GitHub Releases](https://github.com/florinpricopie/sgr-monitoring/releases). Download `SHA256SUMS` and one archive into an empty directory. Replace `vX.Y.Z` with the selected tag. Docker Compose with Linux containers is required.

| Archive | Contents |
| --- | --- |
| `sgr-monitoring-vX.Y.Z-compose.tar.gz` | Compose and Mosquitto configuration. Pulls the versioned app images from GHCR. |
| `sgr-monitoring-vX.Y.Z-linux-amd64.tar.gz` | Configuration and the three application images for x86-64. |
| `sgr-monitoring-vX.Y.Z-linux-arm64.tar.gz` | Configuration and the three application images for ARM64. |

For the small Compose download, run

```sh
version=vX.Y.Z
archive="sgr-monitoring-$version-compose.tar.gz"
grep -F "  $archive" SHA256SUMS | shasum -a 256 -c - &&
  tar -xzf "$archive" &&
  docker compose pull &&
  docker compose up -d --wait
```

For the larger archive, set `archive` to the matching filename and verify and extract it the same way. Replace the pull and startup commands with

```sh
docker image load -i images.tar
docker compose up --no-build -d --wait
```

PostgreSQL and Mosquitto are pulled separately if missing. Open the [map](http://localhost:8080/) and [operator console](http://localhost:8080/admin). Stop with `docker compose down`. Preserve volumes for the next run. Check the release notes before reusing data with another version.

## Device read cutover

**v1.5.0 breaks read compatibility with v1.0.0.** The two releases use different read APIs. Keep a copy of the [v1.0.0 bundle](https://github.com/florinpricopie/sgr-monitoring/releases/tag/v1.0.0) if you need to roll back.

1. Inventory clients using the [four retired routes](api.md#device-read-migration). Back up PostgreSQL and simulator state. Record the Compose project name with `docker compose ls`.
2. Update clients to use `POST /graphql` and [cursor pagination](api.md#paginated-catalog). Configure custom simulators with `BACKEND_GRAPHQL_URL`. Change health checks to `GET /ready`.
3. Stop v1.0.0 with `docker compose down`, keeping the volumes. Start the entire v1.5.0 bundle using the [installation steps](#run-a-published-version) and the same Compose project name. If the directory changes, set `COMPOSE_PROJECT_NAME` explicitly. Verify readiness, the catalog and command status before reconnecting clients.

To roll back, stop v1.5.0 with `docker compose down` and start the complete v1.0.0 bundle with the same project name and volumes. Restore the REST clients and their configuration. Check `GET /devices` and the last command on a known machine. This API change adds no database migration.

## Rehearse a release

From **Actions → Versioned release → Run workflow**, select a trusted revision and enter a stable version such as `v0.0.0`. Manual runs always stop after uploading the `release-<version>` artifact, retained for seven days. The two architecture archives can run locally. The small Compose bundle refers to the future public images and needs an already published version to pull successfully.

The workflow uses the [CI summary](ci-cd.md), then builds and scans on native Linux AMD64 and ARM64 runners. Separate runners load the exported images, verify platform, version and revision, and exercise telemetry, Freeze and Unfreeze. Assembly compares both configurations and generates checksums and installation notes. Fixable high and critical findings block delivery under the current [security policy](ci-cd.md#security-and-dependency-updates).

## Publication rules

Only a newly pushed stable `vMAJOR.MINOR.PATCH` tag in the public `florinpricopie/sgr-monitoring` repository can publish. Each component is a decimal integer without leading zeroes. The tagged commit must be reachable from `main`. Forced updates, deletions, prereleases and build metadata are excluded. Protect release tags and restrict who can create them.

After verification the publisher checks the current tag, existing releases and checksums. It loads the tested images without rebuilding, pushes architecture tags and creates the versioned multi-platform manifests for `ghcr.io/florinpricopie/sgr-monitoring-{backend,frontend,simulator}`. No floating `latest` tag is pushed.

Only the image job has `packages: write`. A separate read-only runner uses an empty Docker configuration to inspect each manifest and pull all six service/platform combinations anonymously. Only after all pulls succeed can the job with `contents: write` recheck the tag, release uniqueness and checksums and create a GitHub Release with installation instructions, generated change notes and the four download assets. [GHCR initially creates packages as private](https://docs.github.com/en/packages/working-with-a-github-packages-registry/working-with-the-container-registry). For the first release, set all three packages to public after the initial push, then rerun the failed anonymous verification and its dependent release job while the verified artifact is available. A failed publication can leave images in GHCR. Inspect them before retrying. Never move a published tag.
