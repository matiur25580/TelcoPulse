import { Router } from "express";
import { Types } from "mongoose";
import { z } from "zod";
import { Incident } from "../models/Incident.js";
import { ServiceImpact } from "../models/ServiceImpact.js";
import { RestorationReview } from "../models/RestorationReview.js";
import { hasCompleteRestorationCoverage } from "../services/restorationVerification.js";
import { NetworkAsset } from "../models/NetworkAsset.js";
import { User } from "../models/User.js";
import { recordAudit } from "../services/audit.js";
import { evaluateIncidentSla } from "../services/slaMonitor.js";
import { canTransitionIncident, getSlaTargets, type IncidentStatus } from "../services/incidentLifecycle.js";
import { authenticate, allowRoles } from "../middleware/authenticate.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { createReference } from "../utils/identifiers.js";

export const incidentsRouter = Router();
incidentsRouter.use(authenticate);

const createSchema = z.object({
  title: z.string().trim().min(4).max(180),
  description: z.string().trim().min(8).max(5000),
  severity: z.enum(["P1", "P2", "P3", "P4"]).default("P3"),
  affectedAssetIds: z.array(z.string().refine(Types.ObjectId.isValid)).max(30).default([])
});


incidentsRouter.get("/sla/overview", asyncHandler(async (request, response) => {
  const limit = Math.min(200, Math.max(1, Number(request.query.limit) || 100));
  const incidents = await Incident.find({
    organizationId: request.auth!.organizationId,
    status: { $nin: ["resolved", "closed"] }
  }).sort({ severity: 1, responseDueAt: 1 }).limit(limit)
    .select("incidentNumber title severity status responseDueAt resolutionDueAt acknowledgedAt resolvedAt assignedTo")
    .populate("assignedTo", "name email").lean();
  const items = incidents.map((incident) => ({
    ...incident,
    sla: evaluateIncidentSla({
      responseDueAt: incident.responseDueAt,
      resolutionDueAt: incident.resolutionDueAt,
      acknowledgedAt: incident.acknowledgedAt,
      resolvedAt: incident.resolvedAt,
      status: incident.status
    })
  }));
  const summary = items.reduce((counts, item) => {
    counts[item.sla.overall] += 1;
    return counts;
  }, { on_track: 0, at_risk: 0, breached: 0, met: 0 });
  response.json({ summary, items, limit, evaluatedAt: new Date().toISOString() });
}));

incidentsRouter.get("/", asyncHandler(async (request, response) => {
  const page = Math.max(1, Number(request.query.page) || 1);
  const pageSize = Math.min(100, Math.max(1, Number(request.query.pageSize) || 20));
  const filter: Record<string, unknown> = { organizationId: request.auth!.organizationId };
  if (typeof request.query.status === "string") filter.status = request.query.status;
  if (typeof request.query.severity === "string") filter.severity = request.query.severity;
  const [items, total] = await Promise.all([
    Incident.find(filter).sort({ createdAt: -1 }).skip((page - 1) * pageSize).limit(pageSize).populate("affectedAssetIds", "assetTag name type").lean(),
    Incident.countDocuments(filter)
  ]);
  response.json({ items, pagination: { page, pageSize, total, pages: Math.ceil(total / pageSize) } });
}));

incidentsRouter.post("/", allowRoles("owner", "admin", "operator"), asyncHandler(async (request, response) => {
  const parsed = createSchema.safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({ error: { code: "VALIDATION_ERROR", details: parsed.error.flatten() } });
    return;
  }
  if (parsed.data.affectedAssetIds.length) {
    const count = await NetworkAsset.countDocuments({
      _id: { $in: parsed.data.affectedAssetIds },
      organizationId: request.auth!.organizationId
    });
    if (count !== parsed.data.affectedAssetIds.length) {
      response.status(400).json({ error: { code: "INVALID_ASSET_SCOPE", message: "Every affected asset must belong to your organization" } });
      return;
    }
  }
  const now = new Date();
  const targets = getSlaTargets(parsed.data.severity);
  const incident = await Incident.create({
    ...parsed.data,
    incidentNumber: createReference("INC"),
    organizationId: request.auth!.organizationId,
    responseDueAt: new Date(now.getTime() + targets.responseMinutes * 60_000),
    resolutionDueAt: new Date(now.getTime() + targets.resolutionMinutes * 60_000),
    createdBy: request.auth!.userId,
    updatedBy: request.auth!.userId
  });
  await recordAudit({
    organizationId: request.auth!.organizationId,
    actorId: request.auth!.userId,
    action: "incident.created",
    entityType: "Incident",
    entityId: incident._id,
    metadata: { incidentNumber: incident.incidentNumber, severity: incident.severity }
  });
  response.status(201).json({ item: incident });
}));

incidentsRouter.patch("/:id/status", allowRoles("owner", "admin", "operator"), asyncHandler(async (request, response) => {
  if (!Types.ObjectId.isValid(String(request.params.id))) {
    response.status(400).json({ error: { code: "INVALID_ID", message: "Incident id is invalid" } });
    return;
  }
  const parsed = z.object({ status: z.enum(["open", "investigating", "monitoring", "resolved", "closed"]) }).safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({ error: { code: "VALIDATION_ERROR", details: parsed.error.flatten() } });
    return;
  }
  const incident = await Incident.findOne({ _id: String(request.params.id), organizationId: request.auth!.organizationId });
  if (!incident) {
    response.status(404).json({ error: { code: "INCIDENT_NOT_FOUND", message: "Incident not found" } });
    return;
  }
  if (parsed.data.status === "closed") {
    const activeImpacts = await ServiceImpact.find({
      organizationId: request.auth!.organizationId,
      incidentId: incident._id,
      status: "active"
    }).distinct("_id");
    if (activeImpacts.length > 0) {
      const approvedImpactIds = await RestorationReview.distinct("affectedServices.serviceImpactId", {
        organizationId: request.auth!.organizationId,
        incidentId: incident._id,
        status: "approved"
      });
      if (!hasCompleteRestorationCoverage(
        activeImpacts.map((id: Types.ObjectId) => id.toString()),
        approvedImpactIds.map((id: Types.ObjectId) => id.toString())
      )) {
        response.status(409).json({ error: { code: "RESTORATION_VERIFICATION_REQUIRED", message: "Every active service impact needs an approved restoration review before incident closure" } });
        return;
      }
    }
  }
  if (!canTransitionIncident(incident.status as IncidentStatus, parsed.data.status)) {
    response.status(409).json({ error: { code: "INVALID_STATUS_TRANSITION", message: `Cannot move an incident from ${incident.status} to ${parsed.data.status}` } });
    return;
  }
  incident.status = parsed.data.status;
  incident.updatedBy = new Types.ObjectId(request.auth!.userId);
  if (parsed.data.status === "investigating" && !incident.acknowledgedAt) incident.acknowledgedAt = new Date();
  if (parsed.data.status === "resolved") incident.resolvedAt = new Date();
  if (parsed.data.status === "investigating") incident.resolvedAt = undefined;
  await incident.save();
  await recordAudit({
    organizationId: request.auth!.organizationId,
    actorId: request.auth!.userId,
    action: "incident.status_changed",
    entityType: "Incident",
    entityId: incident._id,
    metadata: { status: incident.status }
  });
  response.json({ item: incident });
}));

incidentsRouter.patch("/:id/assign", allowRoles("owner", "admin", "operator"), asyncHandler(async (request, response) => {
  if (!Types.ObjectId.isValid(String(request.params.id))) {
    response.status(400).json({ error: { code: "INVALID_ID", message: "Incident id is invalid" } });
    return;
  }
  const parsed = z.object({ userId: z.string().refine(Types.ObjectId.isValid) }).safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({ error: { code: "VALIDATION_ERROR", details: parsed.error.flatten() } });
    return;
  }
  const [incident, assignee] = await Promise.all([
    Incident.findOne({ _id: String(request.params.id), organizationId: request.auth!.organizationId }),
    User.findOne({ _id: parsed.data.userId, organizationId: request.auth!.organizationId, active: true }).select("_id")
  ]);
  if (!incident) {
    response.status(404).json({ error: { code: "INCIDENT_NOT_FOUND", message: "Incident not found" } });
    return;
  }
  if (!assignee) {
    response.status(400).json({ error: { code: "INVALID_ASSIGNEE", message: "Assignee must be an active member of your organization" } });
    return;
  }
  incident.assignedTo = assignee._id;
  incident.updatedBy = new Types.ObjectId(request.auth!.userId);
  await incident.save();
  await recordAudit({
    organizationId: request.auth!.organizationId,
    actorId: request.auth!.userId,
    action: "incident.assigned",
    entityType: "Incident",
    entityId: incident._id,
    metadata: { assignedTo: assignee._id.toString() }
  });
  response.json({ item: incident });
}));
