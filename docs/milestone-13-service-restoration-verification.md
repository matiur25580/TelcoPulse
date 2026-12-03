# M13 — Service Restoration Verification & Incident Closure

## Outcome
Provide an auditable operator workflow to verify recovery of incident-affected services before internal incident closure.

## Acceptance criteria
- Create a tenant-scoped restoration review linked to an incident and its recorded service-impact entries.
- Capture proposed restoration time, affected service references, operator observations, and safe evidence-reference metadata.
- Require an authorized reviewer distinct from the proposer to approve, reject, or request rework with rationale.
- Permit incident closure only when all linked active service impacts have an approved restoration review, subject to existing explicit emergency policy.
- Use conditional transitions to prevent duplicate or stale concurrent decisions.
- Preserve append-only actor-attributed review and lifecycle events.
- Provide bounded tenant-filtered APIs, responsive queue/detail UI, deterministic policy tests, authorization/tenant-isolation tests, and API documentation.

## Boundaries
No telemetry polling, carrier integration, automatic restoration detection, public subscriber notification, or claim of network recovery.