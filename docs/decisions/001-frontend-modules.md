# ADR 001 — Organize the frontend by feature

**Status** — Accepted

## Context

The public map and operator console display the same device status. They use different layouts and expose different actions. Duplicating the acceptance rules could make a machine appear available on one screen and unavailable on the other.

## Decision

Keep device rules, contracts and status UI in [devices](../../frontend/src/features/devices/index.ts). Map and admin consume its public exports. Compose both features in app. Shared code must be independent of device terminology. A feature publishes only the symbols other modules need through its index.

Use PascalCase for React components, a Page suffix for routes and camelCase for TypeScript modules and hooks. Group tests by suite and feature under `frontend/tests`. This keeps production modules separate and lets each suite use its own runtime.

## Consequences

The map and admin depend on devices. Changing the public device contract requires checking both consumers. The [build check](../../frontend/scripts/boundaries.mjs) rejects deep imports and cycles. Moving every reused component into shared would hide these domain dependencies.

Revisit the dependency direction if devices needs behavior from an operator workflow. First consider composing the workflow in app. Extract a separate domain module if several independent features need the same rules without the UI.
