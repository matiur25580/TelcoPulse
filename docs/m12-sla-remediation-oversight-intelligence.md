# M12 — SLA remediation oversight intelligence

## Purpose
Provide a bounded, tenant-scoped view of corrective-action plan accountability using the remediation's persisted due date and current governed workflow status. The endpoint identifies overdue open work, work due within seven days, execution workload and submissions awaiting independent verification.

## API
- `GET /api/v1/sla-remediations/oversight` — returns an as-of timestamp, the fixed seven-day due-soon window, aggregate lifecycle counts and up to 50 oldest overdue open remediation records.
- The endpoint requires authentication. Organization scope is derived exclusively from the authenticated server-side identity.
- The response includes only a compact set of remediation fields and same-tenant populated incident/owner labels.

## Deterministic rules
- `overdue`: non-terminal remediation with persisted `dueAt` earlier than the request's server time.
- `dueSoon`: non-terminal remediation due from the request time through the next seven 24-hour periods.
- `activeExecution`: approved, in-progress or rework-required workflow states.
- `awaitingVerification`: submitted-for-verification workflow state.
- Verified and rejected plans are terminal and excluded from overdue/due-soon counts.
- Overdue detail is sorted by earliest due date and capped at 50 records; counts are computed by a tenant-filtered database aggregation, not from that capped list.

## Boundaries
This is workflow oversight, not proof of network restoration, measured SLA recovery, an automatically calculated contractual deadline, predictive risk, or a live telemetry integration. The seven-day window is a display classification only; no new SLA or due date is inferred. All dates use the server clock and persisted plan due dates.
