# ADR 002 — Reconcile device data in the active view

**Status** — Accepted

## Context

An HTTP read can complete after a newer WebSocket summary arrives. A detail notification carries no full snapshot, and a pending command can expire without further telemetry.

## Decision

The active view owns one [update client](../../frontend/src/features/devices/api/deviceUpdates.ts). Read on mount and connection, poll during disconnection and coalesce concurrent refresh requests. Parse HTTP responses and pushed device summaries using the same [Zod contracts](../../frontend/src/features/devices/model/deviceSchema.ts).

The catalog uses the higher summary version. An HTTP read wins a tie, while duplicate socket frames are ignored. A detail event triggers a fresh read. The detail hook schedules a read at command expiry when connected. The operator tab stores the pending command ID in session storage per device. A read that started before the submission completed cannot settle that command.

## Consequences

Local hooks avoid synchronizing a second store with the transport. Returning to a view incurs a new read. A missed notification can leave data stale until another update or refresh. Session storage is optional and a different tab can still see the pending command from the backend.

Reevaluate a shared cache when simultaneous views need the same subscription or repeated reads cause measurable delays. Preserve the [ordering and recovery tests](../../frontend/tests/integration/realtime/deviceUpdates.spec.ts) when changing ownership.
