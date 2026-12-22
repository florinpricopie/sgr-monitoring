# ADR 007 — Reconcile operating mode independently of command expiry

**Status** — Accepted

## Context

A machine can pause just before the ten-second deadline and lose its MQTT acknowledgment. The command then expires even though collection stopped. A later reading of 45% fill says nothing about whether the machine accepts containers. A delayed pre-pause reading could also arrive after a successful result.

## Decision

The device owns its operating mode. PostgreSQL owns command deadlines and history. Each newly applied `setMode` increments a per-device counter, including a change of reason or a repeated target with a new command ID. SQLite commits the mode, reason, counter, command identity and replayable result together. Telemetry carries the current snapshot. Replaying a command returns the snapshot originally saved for that command.

Both paths use the same [ordering rule](../../backend/src/shared/application/device-mode/device-mode-reconciliation.rules.ts) under the PostgreSQL device lock. Accept the first snapshot or a higher version with a new identity. For a positive version check the machine, command type, mode and reason against a known, non-failed command. A pending or expired command can provide this identity. A telemetry report never completes a command.

| Input | Effect |
| --- | --- |
| Timely matching success | Finalize once and reconcile the mode in the same transaction. |
| Late result | Leave the deadline decision intact. Wait for telemetry. |
| Higher valid telemetry version | Advance mode even if the command expired. |
| Older or identical snapshot | Keep the current mode. |
| Same version with conflicting contents | Log a warning and keep the mode. |
| Replayed reading ID | Skip the entire duplicate, including its mode. |

The measurement time orders fill and incident readings. The simulator counter orders mode. The server summary version orders catalog snapshots. Recording a reading and reconciling its mode produces one summary change and, when enabled, one transactional outbox message.

## Consequences

The map can recover without a second command. For example, an expired Freeze can coexist with a machine waiting for RetuRO. The console explains the outcome only when the latest expired mode command matches the reported ID. Connectivity loss delays recovery until the next accepted report. No automatic retry of expired intent occurs.

The protocol assumes a single durable writer for each device. A normal restart preserves its counter. A replacement store can only recover the state PostgreSQL has seen. See [upgrade and recovery](../device-protocol.md#upgrade-and-recovery) for the limits of a reset.
