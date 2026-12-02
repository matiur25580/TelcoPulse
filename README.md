# TelcoPulse

**Enterprise Telecom Network Operations & Service Assurance Platform**

TelcoPulse gives telecom operations teams one workspace for network inventory, incident response, SLA tracking, field work coordination, and reliability visibility.

## Delivered capabilities

- Organization registration, member management, role-based access, and tenant-isolated APIs
- Network asset inventory with tenant-unique asset tags, criticality, site metadata, and status tracking
- Incident management with severity-based response/resolution targets, assignments, and guarded lifecycle transitions
- Deterministic SLA health evaluation with on-track, at-risk, met, and breached states plus a tenant-scoped overview API
- Work orders linked to organization-owned assets and incidents
- Technician dispatch board with scheduled work windows, active-member assignment, and overlap conflict prevention
- Network topology graph, dependency blast-radius analysis, and audited change-control lifecycle
- Problem management linking recurring incidents to documented root causes, workarounds, corrective and preventive actions
- Service-impact register with service/region aggregation, restoration tracking, downtime and subscriber-minute measures
- Append-only incident communications timeline with audience/channel-labelled operator updates and message drafts
- Tenant-scoped reliability scorecards for incident response/resolution, service-impact exposure, problem backlog and completed changes
- Append-only audit event history for important operational mutations
- Operations dashboard with live asset, incident, and work-order summary metrics

## Technology

- **Web:** React 19, TypeScript, Vite
- **API:** Node.js 22, Express, TypeScript
- **Persistence:** MongoDB 8, Mongoose
- **Validation & security:** Zod, bcrypt, JWT, Helmet, tenant-scoped authorization
- **Quality:** Vitest, TypeScript checks, GitHub Actions
- **Runtime:** Docker Compose

## Local development

1. Copy `.env.example` to `.env`.
2. Replace `JWT_SECRET` with a random secret of at least 32 characters.
3. Install dependencies with `npm install`.
4. Start MongoDB locally or use `docker compose up mongo -d`.
5. Run `npm run dev`.

The API is available at `http://localhost:4000/api/v1`; the web application runs at `http://localhost:5173`.

## Validation

```bash
npm run typecheck
npm test
npm run build
```

## API documentation

See [docs/API.md](docs/API.md) for authentication, roles, endpoints, lifecycle rules, SLA evaluation, technician scheduling, error responses, and tenant-isolation guarantees.

## Milestone roadmap

- **M1 — Enterprise foundation:** completed and merged. TypeScript monorepo, validated configuration, secure Express baseline, React/Vite shell, health endpoint, Docker services, and CI.
- **M2 — Network operations core:** completed and merged. Organization identity and RBAC, tenant-scoped assets/incidents/work orders, severity-based SLA deadlines, audit history, dashboard metrics, and API documentation.
- **M3 — SLA health monitoring:** completed and merged. Deterministic response/resolution SLA evaluation, risk and breach classification, tenant-scoped overview endpoint, unit tests, and API documentation.
- **M4 — Technician dispatch and scheduling:** completed and merged. Dispatch board, active technician directory, scheduled work windows, overlap detection, rescheduling audit events, frontend workflow, and focused scheduling tests.
- **M5 — Network topology and dependency intelligence:** completed and merged. Tenant-scoped topology links, cycle protection, graph inventory and deterministic dependency blast-radius analysis.
- **M6 — Network change control:** completed and merged. Planned/emergency change requests, maintenance windows, implementation/rollback plans, deterministic risk scoring, role-gated approval, overlap prevention and audited lifecycle.
- **M7 — Problem and root-cause intelligence:** completed in this milestone. Incident correlation, root-cause categories, known-error/workaround records, corrective/preventive actions, guarded resolution and audit history.
- **M8 — Service impact intelligence:** completed in this milestone. Incident-linked service/region impact records, restoration tracking, downtime and subscriber-minute aggregation with explicit measurement boundaries.
- **M9 — Incident communications governance:** completed in this milestone. Append-only, sequenced incident updates with audience/channel classification, tenant isolation and audit history; message delivery remains an external operator workflow.
- **M10 — Reliability scorecards:** completed in this milestone. Bounded date-range reporting across incidents, service impacts, problems and changes, including acknowledgement/resolution averages and explicit data-quality boundaries.

## Security and operational boundaries

The authenticated server-side user record is the source of tenant scope. Client-supplied organization identifiers are never trusted. Access tokens expire after eight hours; the starter browser client keeps them in memory rather than persistent browser storage. Technician schedules are checked at application level against existing assigned/in-progress work; strict multi-writer scheduling guarantees would require a transaction/locking strategy. Configure secrets and infrastructure securely before production use. Production deployment remains operator-controlled.


---

## Product brief and intended users
TelcoPulse is built for network operations leaders, NOC engineers, service assurance teams, field dispatchers and telecom reliability analysts. A tenant-scoped command workspace for network assets, incidents, SLA response, technician dispatch, topology dependencies, change control, problems, service impacts and reliability scorecards.

## Enterprise capability map
- Network asset and service inventory with incident lifecycle and severity-derived targets.
- Technician dispatch, scheduled work windows and assignment conflict checks.
- Network topology, dependency blast-radius analysis and audited change control.
- Problem management, service-impact records and incident communication drafts.
- Bounded reliability scorecards with explicit measurement limitations.

## Architecture and quality
The repository uses a TypeScript MERN architecture with React/Vite, Express APIs and MongoDB/Mongoose. Keep authorization server-side, validate all input, use bounded pagination, preserve actor-attributed history and document the provenance of derived metrics. Run `npm run typecheck`, `npm test` and `npm run build` where defined; verify CI on the review branch.

## Security and operational boundaries
Tenant scope must come from authenticated membership, not client-supplied organization identifiers. Apply least privilege, protect secrets, use HTTPS, backups, observability and independent domain/security review before production. Operational metrics depend on the completeness and quality of recorded data; do not imply live integrations, certified measurements or autonomous safety decisions unless explicitly implemented and validated.

## Illustrative dashboard gallery
The following 12 vertically arranged screens are **illustrative mockups** with fictional records and metrics, not captured production screenshots or live telemetry.

![TelcoPulse twelve illustrative dashboard screens](docs/assets/dashboard-gallery.svg)

1. **Network operations overview** — a concept view for network operations overview.
2. **Network asset inventory** — a concept view for network asset inventory.
3. **Incident response command** — a concept view for incident response command.
4. **SLA health monitoring** — a concept view for sla health monitoring.
5. **Technician dispatch board** — a concept view for technician dispatch board.
6. **Network topology explorer** — a concept view for network topology explorer.
7. **Change control workspace** — a concept view for change control workspace.
8. **Problem and root-cause register** — a concept view for problem and root-cause register.
9. **Service impact intelligence** — a concept view for service impact intelligence.
10. **Incident communications timeline** — a concept view for incident communications timeline.
11. **Reliability scorecards** — a concept view for reliability scorecards.
12. **Audit and access governance** — a concept view for audit and access governance.

## Roadmap and production readiness
The milestone sections above remain the source of truth for delivered functionality. Further integrations, automated notifications, external data adapters, enhanced concurrency, resilience testing and independent domain validation should be treated as future work until implemented and verified.
