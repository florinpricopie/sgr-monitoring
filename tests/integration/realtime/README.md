# Realtime integration tests

This suite exercises the backend, PostgreSQL, Mosquitto and the local WebSocket delivery stack without a browser or simulator. It deletes the test queue to exercise outbox recovery.

Use a trusted Docker host. Floci needs `/var/run/docker.sock` to launch Lambda containers, giving it control of the Docker engine. Use Compose with support for `!reset`, a POSIX shell, `od`, `tr` and `/dev/urandom`. Node.js runs in Docker. The first run downloads images (including the Node.js 22 Lambda runtime) and npm dependencies. No AWS credentials are needed.

Run from the repository root.

```sh
./tests/integration/realtime/run.sh
```

A successful run prints thirteen `PASS` lines and exits with status 0. For the browser scenario, see [browser tests](../../../docs/testing.md#browser-tests).

## Isolation and cleanup

Each invocation prints its unique `sgr-realtime-test-<suffix>` Compose project name. Parallel runs have separate databases, queues, volumes and networks. Floci attaches Lambda containers to the corresponding project network. Queue setup waits for Floci's health check. The test publishes no host ports.

The exit trap runs `docker compose down --volumes --rmi local` for that project, including after a failed check. If the process is forcibly killed, use the project name printed at startup to identify its resources.

## What the thirteen PASS lines check

Two additional checks use isolated source and dead-letter queues. The verifier drives visibility retries and invokes the deployed broadcast Lambda directly with invalid JSON, then redrives a corrected message. The normal changes queue keeps its original configuration. The eleven checks below exercise the live mapping and stack.

1. A temporary table with an existing connection gets the index. Repeating provisioning preserves that subscription.
2. The verifier checks the active index schema. Four clients connect, including two for `sgr-01`. The first client switches from `sgr-03` to the catalog using `subscribe`. Queries wait for the new membership to appear in the index.
3. The verifier posts two bag replacement commands through HTTP. Only the matching device sockets receive `device.detail.updated`.
4. The verifier injects one `device.changed` message with a versioned summary into SQS and waits for the catalog and matching device sockets.
5. Floci reports zero visible and zero in-flight messages.
6. The catalog snapshot and matching detail invalidation share the SQS message ID. Both connections to the same device receive identical messages. The other device receives no extra update.
7. Closing the sockets invokes `$disconnect` and removes all test subscriptions from the index.
8. After deleting the temporary queue, the verifier creates a third command and reads its ID back through the GraphQL query `device(id: "sgr-03") { latestCommand { commandId } }`.
9. The script reads the pending outbox ID, restarts the backend, confirms the ID survived and opens a subscription for `sgr-03`.
10. The verifier recreates the queue and waits for the original ID on the WebSocket.
11. PostgreSQL has no pending notification for the third device after recovery.

The verifier uses the same [realtime stack](../../../lambdas/realtime/provision.mjs) and Nginx WebSocket path as the demo, with host ports disabled. Lambda needs no connection to the SGR database.

## Scope

The test starts PostgreSQL and Mosquitto with the backend. The simulator stays off so telemetry cannot interfere with the test messages. The handler trusts the requested device ID and queries the device index. Before deploying, authorize subscriptions, account for index propagation delay, handle stale connections and tolerate duplicate deliveries. This test does not validate AWS IAM or guarantee exactly-once delivery.
