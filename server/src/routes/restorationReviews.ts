import { Router } from "express";
import { Types } from "mongoose";
import { z } from "zod";
import { Incident } from "../models/Incident.js";
import { RestorationReview } from "../models/RestorationReview.js";
import { ServiceImpact } from "../models/ServiceImpact.js";
import { recordAudit } from "../services/audit.js";
import { canReviewRestoration, getRestorationReviewStatus } from "../services/restorationVerification.js";
import { authenticate, allowRoles } from "../middleware/authenticate.js";
import { asyncHandler } from "../utils/asyncHandler.js";

export const restorationReviewsRouter = Router();
restorationReviewsRouter.use(authenticate);

const evidenceSchema = z.object({
  label: z.string().trim().min(2).max(120),
  referenceId: z.string().trim().min(3).max(180).regex(/^[A-Za-z0-9._:-]+$/, "Use a safe evidence reference identifier")
});
const createSchema = z.object({
  proposedRestorationAt: z.coerce.date(),
  operatorObservations: z.string().trim().min(8).max(3000),
  evidenceReferences: z.array(evidenceSchema).max(20).default([])
});
const decisionSchema = z.object({
  decision: z.enum(["approve", "reject", "request_rework"]),
  rationale: z.string().trim().min(8).max(2000)
});

restorationReviewsRouter.get("/", asyncHandler(async (request, response) => {
  const parsed = z.object({
    page: z.coerce.number().int().min(1).max(100000).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(20),
    status: z.enum(["pending", "approved", "rejected", "rework_required"]).optional(),
    incidentId: z.string().refine(Types.ObjectId.isValid).optional()
  }).safeParse(request.query);
  if (!parsed.success) {
    response.status(400).json({ error: { code: "VALIDATION_ERROR", details: parsed.error.flatten() } });
    return;
  }
  const { page, pageSize, status, incidentId } = parsed.data;
  const filter: Record<string, unknown> = { organizationId: request.auth!.organizationId };
  if (status) filter.status = status;
  if (incidentId) filter.incidentId = incidentId;
  const [items, total] = await Promise.all([
    RestorationReview.find(filter).sort({ createdAt: -1 }).skip((page - 1) * pageSize).limit(pageSize)
      .populate("incidentId", "incidentNumber title severity status")
      .populate("proposedBy", "name email").populate("reviewedBy", "name email").lean(),
    RestorationReview.countDocuments(filter)
  ]);
  response.json({ items, pagination: { page, pageSize, total, pages: Math.ceil(total / pageSize) } });
}));

restorationReviewsRouter.post("/incidents/:incidentId", allowRoles("owner", "admin", "operator"), asyncHandler(async (request, response) => {
  const incidentId = String(request.params.incidentId);
  if (!Types.ObjectId.isValid(incidentId)) {
    response.status(400).json({ error: { code: "INVALID_ID", message: "Incident id is invalid" } });
    return;
  }
  const parsed = createSchema.safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({ error: { code: "VALIDATION_ERROR", details: parsed.error.flatten() } });
    return;
  }
  const incident = await Incident.findOne({ _id: incidentId, organizationId: request.auth!.organizationId }).select("_id status");
  if (!incident) {
    response.status(404).json({ error: { code: "INCIDENT_NOT_FOUND", message: "Incident not found" } });
    return;
  }
  const impacts = await ServiceImpact.find({
    organizationId: request.auth!.organizationId,
    incidentId: incident._id,
    status: "active"
  }).select("_id serviceName region affectedSubscribers").lean();
  if (impacts.length === 0) {
    response.status(409).json({ error: { code: "NO_ACTIVE_SERVICE_IMPACTS", message: "There are no active service impacts requiring restoration verification" } });
    return;
  }
  const existing = await RestorationReview.findOne({
    organizationId: request.auth!.organizationId,
    incidentId: incident._id,
    status: "pending"
  }).select("_id");
  if (existing) {
    response.status(409).json({ error: { code: "PENDING_REVIEW_EXISTS", message: "Resolve the pending restoration review before creating another" } });
    return;
  }
  const item = await RestorationReview.create({
    organizationId: request.auth!.organizationId,
    incidentId: incident._id,
    affectedServices: impacts.map((impact) => ({
      serviceImpactId: impact._id,
      serviceName: impact.serviceName,
      region: impact.region,
      affectedSubscribers: impact.affectedSubscribers
    })),
    proposedRestorationAt: parsed.data.proposedRestorationAt,
    operatorObservations: parsed.data.operatorObservations,
    evidenceReferences: parsed.data.evidenceReferences,
    proposedBy: request.auth!.userId
  });
  await recordAudit({
    organizationId: request.auth!.organizationId,
    actorId: request.auth!.userId,
    action: "restoration_review.proposed",
    entityType: "RestorationReview",
    entityId: item._id,
    metadata: { incidentId: incident._id.toString(), affectedServiceCount: impacts.length }
  });
  response.status(201).json({ item });
}));

restorationReviewsRouter.patch("/:id/decision", allowRoles("owner", "admin", "operator"), asyncHandler(async (request, response) => {
  const id = String(request.params.id);
  if (!Types.ObjectId.isValid(id)) {
    response.status(400).json({ error: { code: "INVALID_ID", message: "Restoration review id is invalid" } });
    return;
  }
  const parsed = decisionSchema.safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({ error: { code: "VALIDATION_ERROR", details: parsed.error.flatten() } });
    return;
  }
  const current = await RestorationReview.findOne({ _id: id, organizationId: request.auth!.organizationId });
  if (!current) {
    response.status(404).json({ error: { code: "REVIEW_NOT_FOUND", message: "Restoration review not found" } });
    return;
  }
  if (!canReviewRestoration(current.proposedBy.toString(), request.auth!.userId)) {
    response.status(403).json({ error: { code: "INDEPENDENT_REVIEW_REQUIRED", message: "The proposer cannot review their own restoration proposal" } });
    return;
  }
  const status = getRestorationReviewStatus(parsed.data.decision);
  const item = await RestorationReview.findOneAndUpdate(
    { _id: current._id, organizationId: request.auth!.organizationId, status: "pending", __v: current.__v },
    { $set: { status, decisionRationale: parsed.data.rationale, reviewedBy: new Types.ObjectId(request.auth!.userId), reviewedAt: new Date() }, $inc: { __v: 1 } },
    { new: true, runValidators: true }
  );
  if (!item) {
    response.status(409).json({ error: { code: "STALE_REVIEW", message: "The review changed or was decided by another user; refresh before retrying" } });
    return;
  }
  await recordAudit({
    organizationId: request.auth!.organizationId,
    actorId: request.auth!.userId,
    action: "restoration_review.decided",
    entityType: "RestorationReview",
    entityId: item._id,
    metadata: { incidentId: item.incidentId.toString(), decision: parsed.data.decision, rationale: parsed.data.rationale }
  });
  response.json({ item });
}));
