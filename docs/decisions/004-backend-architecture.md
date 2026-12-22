# ADR 004 — Group backend operations by feature

**Status** — Accepted

## Context

An operator starts a command over HTTP. Its result arrives over MQTT and can race a background expiry check. These entry points need the same rules even though they have different payloads and lifetimes.

## Decision

Keep devices, telemetry, commands and events in [separate NestJS features](../../backend/src/features). Controllers and subscribers translate input and invoke a handler. Handlers coordinate work through application contracts. Rules evaluate supplied values. Adapters own SQL, broker calls and transaction boundaries.

For example, the telemetry adapter parses a timestamp while the [recording handler](../../backend/src/features/telemetry/application/record/record-telemetry.handler.ts) checks the fill range. A transport change leaves that check in place. Bind implementations in the feature module and share only contracts and infrastructure needed across features.

## Consequences

Rules can be tested without Docker. Transactions still need integration tests. Each operation adds wiring, and a cross-feature change may require an explicit shared contract. [Architecture tests](../../backend/test/architecture/features.test.ts) reject direct feature imports, including type-only imports. They also check that handlers stay independent of SQL and transport details.
