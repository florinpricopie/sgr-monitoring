# CI and demo delivery

The [CI workflow](../.github/workflows/ci.yml) runs independent jobs so a failing browser test does not hide a backend or documentation failure. The [delivery workflow](../.github/workflows/delivery.yml) starts after the audit, workflow policy and infrastructure checks. The final **CI summary** includes its result.

| Event | Core checks | Realtime browser and Floci integration | Build and verify demo |
| --- | --- | --- | --- |
| Public PR from a branch in the same repository, except bots | Yes | Yes | AMD64 |
| Public PR from a fork or bot | Yes | No | AMD64 |
| Push to public `main` | Yes | Yes | AMD64 |
| Private PR or push to private `main` | Skipped | Skipped | Skipped |
| Manual CI in either repository | Yes | Yes | AMD64 |

A manual release rehearsal or eligible public tag runs the same checks, then replaces the single demo build with separate AMD64 and ARM64 builds.

Private automatic events may appear in Actions with all jobs skipped. Once the workflow is on the default branch, choose **Actions → CI → Run workflow** and select a trusted branch. Both realtime jobs give Floci access to the Docker socket. Only dispatch revisions you trust. CI jobs have read-only access to repository contents. Only the public CodeQL job requests permission to write security events.

## Checks and diagnostics

Core checks cover dependency audits, backend unit and PostgreSQL integration tests, frontend coverage and production build, simulator tests, architecture boundaries, upgrade and recovery tests, MQTT resilience, seven Compose combinations, documentation and polling E2E. See [testing](testing.md) for application commands. Run the remaining checks from the repository root with Node.js 24 and Docker Compose.

```sh
bash .github/scripts/check-compose.sh
npm ci --prefix .github --ignore-scripts
npm --prefix .github test
node .github/scripts/check-docs.mjs
```

The documentation check reads tracked Markdown intended for publication. It validates local links, heading anchors, images, JSON examples and Mermaid syntax, and flags private or obsolete paths. It does not fetch external URLs.

**CI summary** fails for a failed, cancelled or unexpectedly skipped prerequisite. It expects both realtime jobs to be skipped on fork or bot PRs and CodeQL to be skipped in private repositories. On browser, MQTT or Floci failures, inspect the job log and the seven-day diagnostics artifact for available Playwright traces, screenshots, service status and filtered Compose errors captured before teardown.

For public branch protection, require **CI summary** after verifying the check on a PR. The summary requires the AMD64 delivery job in ordinary runs. During release checks it requires that job to be skipped because the release workflow builds both platforms separately. A skipped private PR run is not evidence that checks passed. Review local test results for the same commit.

## Security and dependency updates

- Review npm, Docker and GitHub Actions updates manually. Prioritize security fixes and run the relevant checks locally. Only dispatch hosted CI with explicit approval.
- Plan major upgrades separately. Keep the Node.js runtime, Docker build stages, CI and Node type definitions on the same major. Upgrade related NestJS packages together. Review new Actions majors separately and verify commit pins against upstream tags.
- The [npm audit script](../.github/scripts/audit.sh) checks production and development dependencies in the backend, frontend, simulator, realtime Lambda and CI tools. It requires no install. Run `bash .github/scripts/audit.sh "$(mktemp -d)"` with npm and jq.
- Public runs also analyze JavaScript and TypeScript with CodeQL. Review alerts under **Security → Code scanning**. Check for an existing default CodeQL setup before enabling this advanced workflow.
- Delivery generates its Bake plan from Compose, checks for newer base images and uses a separate GitHub Actions cache per service and architecture. The [Trivy scan](../.github/scripts/scan-images.sh) reads the three local images before export. PostgreSQL and Mosquitto are pulled separately and are outside the archive.

npm findings at moderate severity or above block CI. Trivy blocks high and critical findings with a fixed version. Full reports retain findings without a fix for review. Scanner errors and incomplete reports fail their job. The `npm-audit` and `trivy-images-<arch>` artifacts retain JSON reports for seven days.

To reproduce the image checks locally with Docker, jq and Trivy, run

```sh
export COMPOSE_PROJECT_NAME=sgr-local-scan
reports=$(mktemp -d)
docker compose build --pull backend frontend simulator
bash .github/scripts/scan-images.sh "$reports"
bash .github/scripts/package-demo.sh "$reports/demo.tar.gz"
```

## Coverage

Run `npm run test:coverage` in each application directory after `npm ci`. CI keeps the three reports for seven days. The frontend uses [Vitest coverage](testing.md). The backend and simulator use Node.js 24 and produce `coverage.lcov`. Thresholds apply to files loaded by the unit tests, including compiled JavaScript under `backend/.test-build/src`. PostgreSQL integration tests run separately.

| Suite | Lines | Branches | Functions |
| --- | ---: | ---: | ---: |
| Backend | 70% | 70% | 55% |
| Simulator | 85% | 80% | 80% |

## Release checks

The [versioned release workflow](releases.md) calls the same CI checks and replaces the normal single-architecture delivery with a two-architecture build. Manual release runs are rehearsals. The workflow-policy job evaluates the actual YAML conditions, validates permissions and artifact retention, and runs `bash .github/scripts/test-release.sh` with fake registry and GitHub commands to exercise publication safeguards.

## Demo artifact

Delivery builds the Linux x86-64 demo and transfers it as `unverified-demo-amd64` (one day). A fresh runner extracts the archive, loads the images and starts Compose with builds disabled. It checks the UI routes, device list, telemetry and Freeze/Unfreeze round trips. Only after these checks pass is the verified archive retained for seven days. This workflow does not create a release or publish images to a registry.

Sign in to GitHub, download the verified `.tar.gz` from the run's **Artifacts** section and save it in an empty directory. From that directory run

```sh
tar -xzf sgr-monitoring-demo-linux-amd64-*.tar.gz
docker image load --input images.tar
docker compose up --no-build
```

The archive includes the backend, frontend, and simulator images, the Compose file, and the Mosquitto configuration. Docker Compose can pull PostgreSQL and Mosquitto if they are missing locally.
