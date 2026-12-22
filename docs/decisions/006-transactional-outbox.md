# ADR 006 — Commit device changes and notification intent together

**Status** — Accepted

## Context

Publishing to SQS after a database commit leaves a window where a crash can lose the notification. Publishing before commit can expose a change that later rolls back.

## Decision

With SQS enabled, the [outbox](../../backend/src/infrastructure/database/device-change-outbox.ts) inserts one row for each changed device transaction. Catalog changes increment the per-device version and capture the resulting summary. Detail-only changes carry the device ID without a snapshot.

A worker leases an available row for ten seconds, releases the database connection, sends the message and deletes the row after success. A lease that expires makes the same message ID eligible again.

## Consequences

Committed work survives a process restart while PostgreSQL retains the row. A prolonged outage grows the backlog. A crash after sending and before deletion can duplicate the message. Consumers must handle retries and reordering. SQS publication does not guarantee delivery to a disconnected browser.

Without a queue URL the application still increments summary versions but creates no outbox rows for later replay. See the [delivery test](../../tests/integration/realtime/README.md) for queue removal and recovery.
