# M11 — SLA breach remediation governance

## Purpose
Turn incident response/resolution SLA breaches and at-risk service events into accountable corrective-action plans with independent approval, evidence-backed completion and separation-of-duties verification. The workflow records operator decisions; it does not automatically remediate network conditions.

## API
- `GET /api/v1/sla-remediations` — tenant-scoped, paginated remediation register with status and incident filters.
- `POST /api/v1/sla-remediations` — create a proposed remediation linked to a same-tenant incident and optional incident-linked service impact/work order.
- `PATCH /api/v1/sla-remediations/:id/decision` — owner/admin independently approves or rejects with a reason; requester cannot decide their own proposal.
- `PATCH /api/v1/sla-remediations/:id/progress` — assigned owner/admin starts work or submits completion with a summary and secure evidence reference.
- `PATCH /api/v1/sla-remediations/:id/verification` — independent owner/admin verifies or requests rework; requester and assigned owner cannot verify.
- `GET /api/v1/sla-remediations/:id/events` — ordered lifecycle history.

## Governance and security
- Organization scope is always derived from the authenticated user; linked incident, impact, work order and active owner are verified within that organization.
- Owner/admin/operator can propose; owner/admin review; only assigned owner or administrator can update progress; independent owner/admin verifies.
- Allowed lifecycle: proposed → approved/rejected → in progress → submitted for verification → verified/rework required → in progress.
- Verification submission requires a meaningful completion summary and at least one HTTPS or approved `vault://` evidence pointer. File bytes are never uploaded or served.
- Lifecycle events are append-only records and all decisions are also audited.
- Pagination is bounded and tenant-scoped indexes support register queries.

## Boundaries
This is an internal service-assurance workflow, not an automated network repair engine, SLA credit/billing calculator, customer notification sender, live telemetry feed or proof that service availability has recovered. SLA measurements remain based on existing manually recorded incident and service-impact data.
