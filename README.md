# TelcoPulse

**Enterprise Telecom Network Operations & Service Assurance Platform**

TelcoPulse brings telecom infrastructure inventory, network incidents, field operations, service-level commitments, and reliability analytics into one operational workspace.

## Product capabilities

- Tenant-isolated network inventory and service topology
- Incident intake, severity, assignment, escalation, and restoration lifecycle
- SLA policy tracking and breach-risk visibility
- Field work coordination and maintenance history
- Auditable operational changes and reliability reporting

## Technology

- **Web:** React 19, TypeScript, Vite
- **API:** Node.js 22, Express, TypeScript
- **Persistence:** MongoDB 8, Mongoose
- **Validation & security:** Zod, Helmet, strict CORS configuration
- **Quality:** Vitest, TypeScript checks, GitHub Actions
- **Runtime:** Docker Compose

## Local development

1. Copy `.env.example` to `.env` and adjust values if needed.
2. Install dependencies with `npm install`.
3. Start MongoDB locally or use `docker compose up mongo -d`.
4. Run `npm run dev`.

The API health endpoint is available at `http://localhost:4000/api/v1/health`; the web application runs at `http://localhost:5173`.

## Validation

```bash
npm run typecheck
npm test
npm run build
```

## Delivery roadmap

- **M1 — Enterprise foundation:** TypeScript monorepo, validated environment configuration, hardened Express baseline, React/Vite application shell, health endpoint, Docker services, and CI checks.
- **M2 — Network operations core:** tenant-aware identity and access, network asset inventory, incident lifecycle, SLA policies, work coordination, audit events, and operations dashboard.

## Security boundaries

Secrets are supplied through environment variables and must never be committed. Tenant ownership is derived from authenticated server-side identity; clients must not be trusted to choose an organization scope. Production deployment, secrets, and infrastructure provisioning remain operator-controlled.
