import cors from "cors";
import express from "express";
import helmet from "helmet";
import { env } from "./config/env.js";
import { healthRouter } from "./routes/health.js";
import { authRouter } from "./routes/auth.js";
import { assetsRouter } from "./routes/assets.js";
import { incidentsRouter } from "./routes/incidents.js";
import { workOrdersRouter } from "./routes/workOrders.js";
import { auditRouter } from "./routes/audit.js";
import { dashboardRouter } from "./routes/dashboard.js";
import { usersRouter } from "./routes/users.js";
import { topologyRouter } from "./routes/topology.js";
import { changesRouter } from "./routes/changes.js";
import { problemsRouter } from "./routes/problems.js";
import { serviceImpactsRouter } from "./routes/serviceImpacts.js";
import { communicationsRouter } from "./routes/communications.js";
import { reliabilityRouter } from "./routes/reliability.js";
import { slaRemediationsRouter } from "./routes/slaRemediations.js";
import { slaRemediationOversightRouter } from "./routes/slaRemediationOversight.js";
import { restorationReviewsRouter } from "./routes/restorationReviews.js";

export const app = express();

app.disable("x-powered-by");
app.use(helmet());
app.use(cors({ origin: env.CLIENT_ORIGIN, credentials: true }));
app.use(express.json({ limit: "1mb" }));

app.get("/api/v1", (_request, response) => {
  response.json({ name: "TelcoPulse API", version: "v1" });
});
app.use("/api/v1/health", healthRouter);
app.use("/api/v1/auth", authRouter);
app.use("/api/v1/users", usersRouter);
app.use("/api/v1/assets", assetsRouter);
app.use("/api/v1/incidents", incidentsRouter);
app.use("/api/v1/work-orders", workOrdersRouter);
app.use("/api/v1/audit", auditRouter);
app.use("/api/v1/dashboard", dashboardRouter);
app.use("/api/v1/topology", topologyRouter);
app.use("/api/v1/changes", changesRouter);
app.use("/api/v1/problems", problemsRouter);
app.use("/api/v1/service-impacts", serviceImpactsRouter);
app.use("/api/v1/communications", communicationsRouter);
app.use("/api/v1/reliability", reliabilityRouter);
app.use("/api/v1/sla-remediations", slaRemediationsRouter);
app.use("/api/v1/sla-remediation-oversight", slaRemediationOversightRouter);
app.use("/api/v1/restoration-reviews", restorationReviewsRouter);

app.use((_request, response) => {
  response.status(404).json({ error: { code: "NOT_FOUND", message: "Route not found" } });
});

app.use((error: unknown, _request: express.Request, response: express.Response, _next: express.NextFunction) => {
  if (error && typeof error === "object" && "code" in error && error.code === 11000) {
    response.status(409).json({ error: { code: "DUPLICATE_RESOURCE", message: "A record with this identifier already exists" } });
    return;
  }
  console.error("Unhandled API error", error);
  response.status(500).json({ error: { code: "INTERNAL_ERROR", message: "An unexpected error occurred" } });
});
