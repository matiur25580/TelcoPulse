import { Router } from "express";
import { z } from "zod";
import { Incident } from "../models/Incident.js";
import { ServiceImpact } from "../models/ServiceImpact.js";
import { ProblemRecord } from "../models/ProblemRecord.js";
import { NetworkChange } from "../models/NetworkChange.js";
import { buildReliabilityScorecard } from "../services/reliabilityScorecard.js";
import { authenticate } from "../middleware/authenticate.js";
import { asyncHandler } from "../utils/asyncHandler.js";

export const reliabilityRouter = Router();
reliabilityRouter.use(authenticate);

reliabilityRouter.get("/scorecard", asyncHandler(async (request, response) => {
  const now = new Date();
  const parsed = z.object({
    from: z.coerce.date().optional(),
    to: z.coerce.date().optional()
  }).safeParse(request.query);
  if (!parsed.success) {
    response.status(400).json({ error: { code: "INVALID_DATE_RANGE", message: "Provide valid ISO date values" } });
    return;
  }
  const to = parsed.data.to ?? now;
  const from = parsed.data.from ?? new Date(to.getTime() - 30 * 24 * 60 * 60_000);
  if (to <= from || to.getTime() - from.getTime() > 366 * 24 * 60 * 60_000 || to > now) {
    response.status(400).json({ error: { code: "INVALID_DATE_RANGE", message: "Date range must be positive, no longer than 366 days, and not in the future" } });
    return;
  }
  const organizationId = request.auth!.organizationId;
  const createdRange = { $gte: from, $lt: to };
  const [incidents, impacts, problems, changes, incidentCount, impactCount, problemCount, changeCount] = await Promise.all([
    Incident.find({ organizationId, createdAt: createdRange }).select("severity status createdAt acknowledgedAt resolvedAt").sort({ createdAt: 1 }).limit(1001).lean(),
    ServiceImpact.find({ organizationId, impactStartedAt: createdRange }).select("affectedSubscribers impactStartedAt restoredAt").sort({ impactStartedAt: 1 }).limit(1001).lean(),
    ProblemRecord.find({ organizationId, createdAt: createdRange }).select("status").sort({ createdAt: 1 }).limit(1001).lean(),
    NetworkChange.find({ organizationId, createdAt: createdRange }).select("status").sort({ createdAt: 1 }).limit(1001).lean(),
    Incident.countDocuments({ organizationId, createdAt: createdRange }),
    ServiceImpact.countDocuments({ organizationId, impactStartedAt: createdRange }),
    ProblemRecord.countDocuments({ organizationId, createdAt: createdRange }),
    NetworkChange.countDocuments({ organizationId, createdAt: createdRange })
  ]);
  const truncated = {
    incidents: incidentCount > 1000,
    impacts: impactCount > 1000,
    problems: problemCount > 1000,
    changes: changeCount > 1000
  };
  const scorecard = buildReliabilityScorecard({
    incidents: incidents.slice(0, 1000),
    impacts: impacts.slice(0, 1000),
    problems: problems.slice(0, 1000),
    changes: changes.slice(0, 1000),
    evaluatedAt: now
  });
  response.json({
    period: { from: from.toISOString(), to: to.toISOString() },
    scorecard,
    sourceCounts: { incidents: incidentCount, impacts: impactCount, problems: problemCount, changes: changeCount },
    truncated,
    note: "Operational indicators are calculated from recorded incident, impact, problem and change records. They are not measured network availability, contractual SLA certification, customer-deduplicated counts or live telemetry."
  });
}));
