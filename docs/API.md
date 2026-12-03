# TelcoPulse API reference

Base URL: `/api/v1`

All protected routes require `Authorization: Bearer <accessToken>`. Access tokens expire after eight hours. Tokens are intentionally held in browser memory by the sample client.

## Authentication

| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/auth/register` | Create an organization and its first owner |
| POST | `/auth/login` | Authenticate an existing member |
| GET | `/auth/me` | Return current member and organization |

Registration body:

```json
{
  "organizationName": "Northstar Telecom",
  "name": "Alex Morgan",
  "email": "alex@example.com",
  "password": "use-a-unique-12-char-password"
}
```

Login body:

```json
{ "email": "alex@example.com", "password": "your-password" }
```

## Organization members

| Method | Endpoint | Role |
|---|---|---|
| GET | `/users` | Owner, admin |
| POST | `/users` | Owner, admin |
| PATCH | `/users/:id/role` | Owner, admin |

An owner can assign admin, operator, or viewer. An admin cannot grant admin privileges. Owner membership cannot be demoted through this endpoint.

## Network assets

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/assets?page=1&pageSize=20` | Tenant-scoped, paginated inventory |
| GET | `/assets/:id` | Fetch one asset inside the current organization |
| POST | `/assets` | Register an asset |
| PATCH | `/assets/:id` | Update an asset |

Supported asset types: tower, router, switch, fiber, radio, core, power, other. Status values: active, maintenance, degraded, retired. Asset tags are unique within an organization.

Example asset:

```json
{
  "assetTag": "TWR-DEL-001",
  "name": "Delhi Central Tower",
  "type": "tower",
  "criticality": "critical",
  "site": "North region"
}
```

## Incidents and service-level targets

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/incidents?page=1&pageSize=20` | Tenant-scoped incident queue |
| GET | `/incidents/sla/overview?limit=100` | Live response/resolution SLA health for active incidents (maximum 200) |
| POST | `/incidents` | Open an incident and calculate SLA deadlines |
| PATCH | `/incidents/:id/status` | Move through the validated lifecycle |
| PATCH | `/incidents/:id/assign` | Assign to an active organization member |

The SLA overview evaluates each active incident against its response and resolution deadlines. Each target is classified as `on_track`, `at_risk` (within the 30-minute warning window), or `breached`; acknowledged/resolved timestamps are used to determine whether completed targets were met. The response includes tenant-scoped counts, per-incident state, remaining minutes or breach duration, and an evaluation timestamp. This endpoint is a read-time evaluation; it does not claim to send notifications or run a background scheduler.

Initial severity-based SLA defaults:

| Severity | Response target | Resolution target |
|---|---:|---:|
| P1 | 15 minutes | 4 hours |
| P2 | 30 minutes | 8 hours |
| P3 | 4 hours | 24 hours |
| P4 | 8 hours | 72 hours |

Allowed incident transitions are explicit: open → investigating → monitoring → resolved → closed, with a controlled return from resolved/monitoring to investigating where remediation needs to resume. Closed incidents are terminal.

## Work orders and technician dispatch

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/work-orders?page=1&pageSize=20` | Tenant-scoped, paginated work queue |
| GET | `/work-orders/technicians` | Active owner/admin/operator members eligible for dispatch |
| GET | `/work-orders/dispatch-board?from=2026-12-02T00:00:00.000Z&to=2026-12-09T00:00:00.000Z` | Scheduled work orders in a date range (maximum 14 days) |
| POST | `/work-orders` | Create a work order against an in-tenant asset; optionally assign and schedule it |
| PATCH | `/work-orders/:id/schedule` | Assign/reschedule a work order with overlap validation |
| PATCH | `/work-orders/:id/status` | Update its validated lifecycle |

Work order statuses: queued, assigned, in_progress, completed, cancelled. Asset, incident, and assignee references are checked against the authenticated organization before creation or scheduling. Scheduled assignments store a start, end, and duration (15–480 minutes; default 60). A technician cannot receive overlapping assigned/in-progress work orders; adjacent windows are allowed. Rescheduling excludes the work order being edited from its own conflict search. Completed and cancelled work orders cannot be rescheduled. Conflict responses use HTTP 409 and `TECHNICIAN_SCHEDULE_CONFLICT`.

Example schedule request:

```json
{
  "assignedTo": "64f000000000000000000001",
  "scheduledFor": "2026-12-02T09:00:00.000Z",
  "durationMinutes": 90
}
```

The dispatch board is a read-time view of scheduled assignments, not a background calendar or notification service. Schedule validation is application-level; deployments requiring strict concurrent booking guarantees should add a MongoDB transaction/locking strategy before scaling dispatch writes across multiple concurrent schedulers.

## Operations and audit

- `GET /dashboard/summary` returns asset, active incident, critical incident, and open work-order counts.
- `GET /audit?page=1&pageSize=25` is restricted to owner/admin and returns append-only audit events.

## Authorization and tenant isolation

- The API derives organization scope from the authenticated user record; it never accepts an organization ID from request bodies or query parameters as an authority.
- All tenant-owned reads, updates, and counts include the authenticated organization ID.
- Cross-tenant asset, incident, and member references are rejected.
- Viewer roles are read-only. Owner/admin/operator may perform operational writes; owner/admin manage members and audit access.
- Passwords are hashed with bcrypt (12 rounds). JWT signing secrets are environment-provided and production rejects the development fallback.
- Validation uses Zod; duplicate tenant asset tags and incident/work-order references are protected by compound unique indexes.
- Audit records are written for organization/member, asset, incident, and work-order mutations, including work-order scheduling and rescheduling.

## Incident communications governance (M9)\n\n| Method | Endpoint | Purpose |\n|---|---|---|\n| GET | `/communications?page=1&pageSize=25&incidentId=<id>` | Tenant-scoped, paginated incident update timeline |\n| POST | `/communications` | Append an operator-authored incident update |\n\nEach update is linked to an incident in the authenticated organization and records a per-incident sequence, audience (`internal`, `field`, `enterprise_customer`, `public`), channel (`internal_log`, `email_draft`, `sms_draft`, `status_page_draft`), update type (`initial`, `progress`, `restoration`), message and occurrence time. Records are append-only and audited. Email/SMS/status-page channels are drafts/classifications only: the API does not send or publish messages. Concurrent writers should use a transaction-backed sequence allocator before relying on gap-free sequence numbers.\n\n## Reliability scorecards (M10)\n\n| Method | Endpoint | Purpose |\n|---|---|---|\n| GET | `/reliability/scorecard?from=2026-12-01T00:00:00.000Z&to=2027-01-01T00:00:00.000Z` | Tenant-scoped operational scorecard for a bounded period |\n\nThe default period is the preceding 30 days; callers may request up to 366 days. The scorecard summarizes incident counts/severity, mean acknowledgement and resolution durations where timestamps exist, service-impact downtime and subscriber-minutes, problem backlog and completed change requests. Each source is capped at 1,000 records and the response exposes source counts plus truncation flags. It uses operator-recorded data and does not represent measured availability, contractual SLA certification, deduplicated customers or live telemetry.\n\n## Error envelope

Errors use a stable structure:

```json
{ "error": { "code": "VALIDATION_ERROR", "message": "..." } }
```

Common HTTP responses: 400 validation/reference error, 401 unauthenticated, 403 forbidden, 404 tenant-scoped resource not found, 409 duplicate, schedule conflict or invalid lifecycle transition, and 500 unexpected server error.

## Network topology and dependency impact (M5)

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/topology/graph` | Tenant-scoped asset nodes and active/planned topology links |
| POST | `/topology/links` | Create a typed relationship between two in-tenant assets |
| DELETE | `/topology/links/:id` | Decommission a link without deleting its history |
| GET | `/topology/impact/:assetId` | Traverse recorded dependency links to estimate downstream blast radius |

Relationship types are `depends_on`, `connects_to`, `backs_up`, and `feeds`. Self-links and dependency cycles are rejected. The impact endpoint follows only active/planned `depends_on` edges and reports a potential dependency blast radius, not live telemetry or guaranteed service impact.

## Network change control (M6)

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/changes?page=1&pageSize=20&status=submitted&riskBand=high` | Tenant-scoped change register |
| GET | `/changes/:id` | Change detail with asset and impact references |
| POST | `/changes` | Create a change request and deterministic risk estimate |
| PATCH | `/changes/:id/status` | Submit, approve/reject, schedule, start, complete or cancel |

A change request includes affected assets, maintenance window, implementation plan and rollback plan. Risk score is a deterministic planning estimate using change type, maximum selected asset criticality and count of transitively dependent assets. Only owners/admins may approve. Scheduling rejects overlapping windows for shared assets among scheduled/in-progress changes. Lifecycle transitions are allow-listed and audited. This is application-level validation; no automated network configuration, traffic draining, maintenance execution, or live service telemetry is claimed.


## Problem management and root-cause intelligence (M7)

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/problems?page=1&pageSize=20&status=investigating&rootCauseCategory=fiber` | Tenant-scoped problem register |
| POST | `/problems` | Link recurring incidents/assets to a problem record |
| PATCH | `/problems/:id` | Update root-cause evidence, workaround, actions and lifecycle |

Problem records group multiple organization-owned incidents and optional network assets. Root-cause categories include configuration, hardware, software, capacity, power, fiber, third party, environmental and unknown. Lifecycle transitions are guarded: open → investigating → known_error/resolved → closed; resolved records may be reopened for investigation. Resolution requires a documented root-cause summary and at least one corrective action. Mutations are audited. The feature records operator analysis; it does not claim automated causal inference.

## Service impact and quality intelligence (M8)

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/service-impacts?page=1&pageSize=20&status=active` | Tenant-scoped service impact register |
| GET | `/service-impacts/summary?from=2026-12-01T00:00:00.000Z&to=2027-01-01T00:00:00.000Z` | Service/region impact aggregation |
| POST | `/service-impacts` | Record an incident's affected service, region, aggregate subscriber count and impact start |
| PATCH | `/service-impacts/:id/restore` | Record restoration time |

Each incident can have one impact record per organization. The summary derives downtime minutes from impact start/restoration timestamps and subscriber-minutes as the entered aggregate affected-subscriber count multiplied by downtime. Active impacts use evaluation time. The response groups impact by service and region and reports active incident counts. These operator-entered records are not unique-customer counts, measured service availability, billing data, live telemetry or an SLA certification. Restoration timestamps must be between impact start and the current time.


## Incident communications governance (M9)

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/communications?page=1&pageSize=25&incidentId=<id>` | Tenant-scoped, paginated incident update timeline |
| POST | `/communications` | Append an operator-authored incident update |

Each update is linked to an incident in the authenticated organization and records a per-incident sequence, audience (`internal`, `field`, `enterprise_customer`, `public`), channel (`internal_log`, `email_draft`, `sms_draft`, `status_page_draft`), update type (`initial`, `progress`, `restoration`), message and occurrence time. Records are append-only and audited. Email/SMS/status-page channels are drafts/classifications only: the API does not send or publish messages. Concurrent writers should use a transaction-backed sequence allocator before relying on gap-free sequence numbers.

## Reliability scorecards (M10)

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/reliability/scorecard?from=2026-12-01T00:00:00.000Z&to=2027-01-01T00:00:00.000Z` | Tenant-scoped operational scorecard for a bounded period |

The default period is the preceding 30 days; callers may request up to 366 days. The scorecard summarizes incident counts/severity, mean acknowledgement and resolution durations where timestamps exist, service-impact downtime and subscriber-minutes, problem backlog and completed change requests. Each source is capped at 1,000 records and the response exposes source counts plus truncation flags. It uses operator-recorded data and does not represent measured availability, contractual SLA certification, deduplicated customers or live telemetry.


## SLA remediation governance (M11)

All routes require a bearer access token and derive organization scope from the authenticated user.

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/v1/sla-remediations` | Bounded paginated register; optional `status`, `incidentId`, `page`, `pageSize` filters |
| POST | `/api/v1/sla-remediations` | Propose remediation linked to same-tenant incident, optional service impact/work order and active owner |
| PATCH | `/api/v1/sla-remediations/:id/decision` | Owner/admin independent approval or rejection with reason |
| PATCH | `/api/v1/sla-remediations/:id/progress` | Assigned owner/admin starts work or submits completion summary and evidence pointers |
| PATCH | `/api/v1/sla-remediations/:id/verification` | Independent owner/admin verifies or requests rework |
| GET | `/api/v1/sla-remediations/:id/events` | Append-only ordered lifecycle history |

Completion evidence references must use HTTPS or an approved `vault://` pointer; no file bytes are uploaded or served. Requesters cannot approve their own proposal, and neither requester nor assigned owner can verify completion. See `docs/m11-sla-remediation-governance.md` for lifecycle and boundaries.


## SLA remediation oversight intelligence (M12)

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/sla-remediations/oversight` | Tenant-scoped remediation lifecycle summary and up to 50 oldest overdue open plans |

The response includes an `asOf` timestamp, a fixed seven-day due-soon window, counts for proposed/active/awaiting-verification/verified/rejected plans, and overdue/due-soon counts. The overdue list is sorted by persisted due date and capped at 50; aggregate counts are calculated separately across all tenant records. Only verified and rejected states are terminal for due-date classification. The endpoint derives organization scope from the authenticated identity and does not accept a client organization identifier. The due-soon window is an operational display classification, not a contractual SLA or inferred deadline. This endpoint does not establish network restoration or measured SLA recovery. See `docs/m12-sla-remediation-oversight-intelligence.md`.
