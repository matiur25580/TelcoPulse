# M13 implementation — Restoration verification

## API and workspace
- `GET /api/v1/restoration-reviews?page=1&pageSize=20&status=pending` — tenant-scoped, bounded review queue.
- `POST /api/v1/restoration-reviews/incidents/:incidentId` — propose verification for the incident's active service impacts.
- `PATCH /api/v1/restoration-reviews/:id/decision` — independent approve, reject, or request-rework decision with rationale.
- The React restoration workspace is integrated into the primary dashboard.

## Safeguards
- Organization context comes only from the authenticated session.
- Evidence is bounded reference metadata; there is no arbitrary URL or upload endpoint.
- A proposer cannot decide their own review; the UI reflects this restriction and the API enforces it.
- Review decisions use version/status compare-and-set; stale decisions return HTTP 409.
- Incident closure is blocked until every currently active service impact is covered by an approved review.
- Proposal and decision events are recorded in the audit stream.

## Boundaries
This is an internal operator/reviewer workflow. It does not detect network recovery, query carrier telemetry, or independently prove restoration.

## Verification status
Focused policy unit tests cover service-impact coverage, reviewer separation, and decision mapping. Full CI is required before merge; API integration coverage against MongoDB remains a follow-up validation requirement.
