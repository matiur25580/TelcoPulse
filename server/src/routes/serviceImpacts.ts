import { Router } from "express";
import { Types } from "mongoose";
import { z } from "zod";
import { ServiceImpact } from "../models/ServiceImpact.js";
import { Incident } from "../models/Incident.js";
import { NetworkAsset } from "../models/NetworkAsset.js";
import { recordAudit } from "../services/audit.js";
import { calculateImpactMetrics } from "../services/serviceImpact.js";
import { authenticate, allowRoles } from "../middleware/authenticate.js";
import { asyncHandler } from "../utils/asyncHandler.js";

export const serviceImpactsRouter = Router();
serviceImpactsRouter.use(authenticate);

serviceImpactsRouter.get("/summary", asyncHandler(async (request, response) => {
  const parsed = z.object({ from: z.coerce.date().optional(), to: z.coerce.date().optional() }).safeParse(request.query);
  if (!parsed.success || (parsed.data.from && parsed.data.to && parsed.data.to <= parsed.data.from)) {
    response.status(400).json({ error: { code: "INVALID_DATE_RANGE", message: "Provide a valid positive date range" } }); return;
  }
  const filter: Record<string, unknown> = { organizationId: request.auth!.organizationId };
  if (parsed.data.from || parsed.data.to) filter.impactStartedAt = { ...(parsed.data.from ? { $gte: parsed.data.from } : {}), ...(parsed.data.to ? { $lt: parsed.data.to } : {}) };
  const items = await ServiceImpact.find(filter).sort({ impactStartedAt: -1 }).limit(500).lean();
  const now = new Date();
  const metrics = items.map(item => ({ ...item, ...calculateImpactMetrics({ affectedSubscribers: item.affectedSubscribers, impactStartedAt: item.impactStartedAt, restoredAt: item.restoredAt, now }) }));
  const byService = new Map<string, { serviceName: string; region: string; incidents: number; activeIncidents: number; affectedSubscribers: number; downtimeMinutes: number; subscriberMinutes: number }>();
  for (const item of metrics) {
    const key = `${item.serviceName.toLowerCase()}::${item.region.toLowerCase()}`;
    const current = byService.get(key) ?? { serviceName: item.serviceName, region: item.region, incidents: 0, activeIncidents: 0, affectedSubscribers: 0, downtimeMinutes: 0, subscriberMinutes: 0 };
    current.incidents += 1;
    current.activeIncidents += item.isActive ? 1 : 0;
    current.affectedSubscribers += item.affectedSubscribers;
    current.downtimeMinutes += item.downtimeMinutes;
    current.subscriberMinutes += item.subscriberMinutes;
    byService.set(key, current);
  }
  response.json({ summary: { incidents: metrics.length, activeIncidents: metrics.filter(item => item.isActive).length, affectedSubscribers: metrics.reduce((sum, item) => sum + item.affectedSubscribers, 0), downtimeMinutes: metrics.reduce((sum, item) => sum + item.downtimeMinutes, 0), subscriberMinutes: metrics.reduce((sum, item) => sum + item.subscriberMinutes, 0) }, byService: [...byService.values()].sort((a,b) => b.subscriberMinutes - a.subscriberMinutes), items: metrics, evaluatedAt: now.toISOString(), note: "Metrics are calculated from manually recorded incident impact windows and subscriber counts. They are not measured availability, billing, or live network telemetry." });
}));

serviceImpactsRouter.get("/", asyncHandler(async (request, response) => {
  const page = Math.max(1, Number(request.query.page) || 1);
  const pageSize = Math.min(100, Math.max(1, Number(request.query.pageSize) || 20));
  const filter: Record<string, unknown> = { organizationId: request.auth!.organizationId };
  if (typeof request.query.status === "string") filter.status = request.query.status;
  const [items, total] = await Promise.all([
    ServiceImpact.find(filter).sort({ impactStartedAt: -1 }).skip((page - 1) * pageSize).limit(pageSize)
      .populate("incidentId", "incidentNumber title severity status").populate("assetIds", "assetTag name").lean(),
    ServiceImpact.countDocuments(filter)
  ]);
  response.json({ items, pagination: { page, pageSize, total, pages: Math.ceil(total / pageSize) } });
}));

serviceImpactsRouter.post("/", allowRoles("owner", "admin", "operator"), asyncHandler(async (request, response) => {
  const parsed = z.object({
    incidentId: z.string().refine(Types.ObjectId.isValid),
    serviceName: z.string().trim().min(2).max(120),
    region: z.string().trim().min(2).max(120),
    affectedSubscribers: z.number().int().min(0).max(100000000),
    assetIds: z.array(z.string().refine(Types.ObjectId.isValid)).max(30).default([]),
    impactStartedAt: z.coerce.date(),
    notes: z.string().trim().max(2000).optional()
  }).safeParse(request.body);
  if (!parsed.success) { response.status(400).json({ error: { code: "VALIDATION_ERROR", details: parsed.error.flatten() } }); return; }
  const [incident, assets] = await Promise.all([
    Incident.findOne({ _id: parsed.data.incidentId, organizationId: request.auth!.organizationId }).select("_id"),
    parsed.data.assetIds.length ? NetworkAsset.find({ _id: { $in: parsed.data.assetIds }, organizationId: request.auth!.organizationId }).select("_id").lean() : Promise.resolve([])
  ]);
  if (!incident || assets.length !== parsed.data.assetIds.length) { response.status(400).json({ error: { code: "INVALID_REFERENCE_SCOPE", message: "Incident and linked assets must belong to your organization" } }); return; }
  const item = await ServiceImpact.create({ ...parsed.data, organizationId: request.auth!.organizationId, createdBy: request.auth!.userId, updatedBy: request.auth!.userId });
  await recordAudit({ organizationId: request.auth!.organizationId, actorId: request.auth!.userId, action: "service_impact.recorded", entityType: "ServiceImpact", entityId: item._id, metadata: { serviceName: item.serviceName, region: item.region, affectedSubscribers: item.affectedSubscribers } });
  response.status(201).json({ item });
}));

serviceImpactsRouter.patch("/:id/restore", allowRoles("owner", "admin", "operator"), asyncHandler(async (request, response) => {
  if (!Types.ObjectId.isValid(String(request.params.id))) { response.status(400).json({ error: { code: "INVALID_ID", message: "Impact id is invalid" } }); return; }
  const parsed = z.object({ restoredAt: z.coerce.date().optional() }).safeParse(request.body);
  if (!parsed.success) { response.status(400).json({ error: { code: "VALIDATION_ERROR", details: parsed.error.flatten() } }); return; }
  const item = await ServiceImpact.findOne({ _id: request.params.id, organizationId: request.auth!.organizationId });
  if (!item) { response.status(404).json({ error: { code: "SERVICE_IMPACT_NOT_FOUND", message: "Service impact record not found" } }); return; }
  if (item.status === "restored") { response.status(409).json({ error: { code: "ALREADY_RESTORED", message: "Service impact has already been restored" } }); return; }
  const restoredAt = parsed.data.restoredAt ?? new Date();
  if (restoredAt < item.impactStartedAt || restoredAt > new Date()) { response.status(400).json({ error: { code: "INVALID_RESTORATION_TIME", message: "Restoration time must be between impact start and now" } }); return; }
  item.restoredAt = restoredAt;
  item.status = "restored";
  item.updatedBy = new Types.ObjectId(request.auth!.userId);
  await item.save();
  await recordAudit({ organizationId: request.auth!.organizationId, actorId: request.auth!.userId, action: "service_impact.restored", entityType: "ServiceImpact", entityId: item._id, metadata: { restoredAt: restoredAt.toISOString() } });
  response.json({ item, metrics: calculateImpactMetrics({ affectedSubscribers: item.affectedSubscribers, impactStartedAt: item.impactStartedAt, restoredAt }) });
}));
