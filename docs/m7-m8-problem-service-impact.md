# M7/M8 — Problem and service impact intelligence

## M7: Problem management

The problem register groups multiple tenant-owned incidents and optional assets under one recurring problem. Operators record a root-cause category, evidence summary, workaround, corrective actions and preventive actions. The lifecycle prevents direct resolution from an unreviewed state and requires a documented root cause plus at least one corrective action before resolution. Reopening a resolved problem is supported; closed records are terminal. Every mutation writes an audit event.

## M8: Service impact

An organization may record one service-impact record per incident. Records capture a service name, region, aggregate affected-subscriber estimate, optional related assets, impact start and restoration time. Analytics calculate elapsed downtime and subscriber-minutes, including live elapsed time for impacts not yet restored, and group results by service/region.

## M9: Incident communications governance\n\nOperators can append sequenced updates to an in-tenant incident timeline. Each update records the intended audience, channel classification, update type, message and occurrence time. Updates are immutable and audited. Email, SMS and status-page entries are drafts only; no external message is delivered. Sequence allocation is application-level and should be moved to a transactional counter if concurrent write throughput requires gap-free ordering.\n\n## M10: Reliability scorecards\n\nA bounded date-range endpoint summarizes tenant-owned incidents, service impacts, problems and network changes. It reports incident severity/state counts, average acknowledgement/resolution durations for records with timestamps, recorded downtime and subscriber-minutes, unresolved problems and completed changes. The endpoint caps each source at 1,000 records and returns source counts/truncation indicators.\n\n## Interpretation and boundaries

Subscriber counts are aggregate operator-entered values and may overlap between incidents; totals are not deduplicated customers. Subscriber-minutes are a simple exposure measure, not financial loss. No availability percentage is inferred because a verified service observation denominator is not collected. The feature does not provide live telemetry, customer-level data, automatic root-cause inference, notifications or SLA certification. All incident and asset references are verified against the authenticated tenant; organization IDs supplied by clients are never used as authority.
