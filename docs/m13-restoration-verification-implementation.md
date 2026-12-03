# M13 implementation — Restoration verification

## API

All endpoints require an authenticated organization member. Organization scope is derived from the authenticated session; client-supplied organization identifiers are ignored.

- `GET /api/v1/restoration-reviews?page=1&pageSize=20&status=pending` — bounded review queue.
- `POST /api/v1/restoration-reviews/incidents/:incidentId` — propose restoration verification for every currently active service impact on the incident.
- `PATCH /api/v1/restoration-reviews/:id/decision` — independently approve, reject, or request rework with rationale.

Evidence is stored as bounded metadata references only. Arbitrary URLs and file uploads are not accepted.

## Lifecycle and safeguards

- A pending review snapshots the active service impact identifiers and display facts at proposal time.
- The proposer cannot decide their own review.
- Decisions use a status/version compare-and-set; stale concurrent decisions return HTTP 409.
- Incident closure is blocked until each currently active service impact has coverage in an approved restoration review.
- Review proposals and decisions are recorded in the append-only audit stream.
- This workflow records internal verification; it does not detect network recovery or prove carrier/service telemetry.

## Verification

The pure policy tests cover complete impact coverage, empty impact sets, reviewer separation, and decision mapping. API integration coverage requiring MongoDB should be added to the repository's existing test harness before the feature is considered complete.
