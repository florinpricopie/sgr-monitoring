# ADR 003 — Give each device a stable operator URL

**Status** — Accepted

## Context

Operators need to reload or bookmark device details. Existing demo links use the device query parameter. Loading Leaflet for an operator who goes directly to a device adds unnecessary work.

## Decision

Use [React Router](../../frontend/src/app/App.tsx) with `/admin/devices/:id`. Replace legacy `/admin?device=:id` history entries with the canonical route. Key the detail page by ID so navigating between devices resets command tracking. Load the map on demand. [Nginx](../../frontend/nginx.conf) serves the app for the known operator paths and preserves API proxying.

## Consequences

Direct loads and client navigation must agree. Each new route needs a direct-load check against Nginx. The [browser tests](../../frontend/tests/e2e/devices.spec.ts) exercise reloads and legacy links with a real backend. Revisit the explicit Nginx path list if route growth makes keeping these definitions aligned difficult.
