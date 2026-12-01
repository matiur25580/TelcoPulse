import { Router } from "express";
import { Types } from "mongoose";
import { z } from "zod";
import { NetworkAsset } from "../models/NetworkAsset.js";
import { NetworkChange } from "../models/NetworkChange.js";
import { TopologyLink } from "../models/TopologyLink.js";
import { recordAudit } from "../services/audit.js";
import { calculateChangeRisk, findImpactedAssets, hasWindowConflict } from "../services/topologyImpact.js";
import { authenticate, allowRoles } from "../middleware/authenticate.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { createReference } from "../utils/identifiers.js";

export const changesRouter = Router();
changesRouter.use(authenticate);

const createSchema = z.object({
  title: z.string().trim().min(4).max(180),
  description: z.string().max(3000).optional(),
  changeType: z.enum(["planned", "emergency"]),
  assetIds: z.array(z.string().refine(Types.ObjectId.isValid)).min(1).max(30),
  windowStart: z.coerce.date(),
  windowEnd: z.coerce.date(),
  implementationPlan: z.string().trim().min(10).max(4000),
  rollbackPlan: z.string().trim().min(10).max(4000)
}).superRefine((value, context) => {
  if (value.windowEnd <= value.windowStart) context.addIssue({ code: z.ZodIssueCode.custom, path: ["windowEnd"], message: "Change window end must be after start" });
  if (new Set(value.assetIds).size !== value.assetIds.length) context.addIssue({ code: z.ZodIssueCode.custom, path: ["assetIds"], message: "Asset list must not contain duplicates" });
});

const transitions: Record<string, string[]> = {
  draft: ["submitted", "cancelled"],
  submitted: ["approved", "rejected", "cancelled"],
  approved: ["scheduled", "rejected", "cancelled"],
  rejected: ["draft"],
  scheduled: ["in_progress", "cancelled"],
  in_progress: ["completed", "cancelled"],
  completed: [],
  cancelled: []
};

changesRouter.get("/", asyncHandler(async (request, response) => {
  const page = Math.max(1, Number(request.query.page) || 1);
  const pageSize = Math.min(100, Math.max(1, Number(request.query.pageSize) || 20));
  const filter: Record<string, unknown> = { organizationId: request.auth!.organizationId };
  if (typeof request.query.status === "string") filter.status = request.query.status;
  if (typeof request.query.riskBand === "string") filter.riskBand = request.query.riskBand;
  const [items, total] = await Promise.all([
    NetworkChange.find(filter).sort({ windowStart: 1 }).skip((page - 1) * pageSize).limit(pageSize).populate("assetIds", "assetTag name criticality").populate("impactAssetIds", "assetTag name criticality").populate("createdBy", "name").populate("approvedBy", "name").lean(),
    NetworkChange.countDocuments(filter)
  ]);
  response.json({ items, pagination: { page, pageSize, total, pages: Math.ceil(total / pageSize) } });
}));

changesRouter.get("/:id", asyncHandler(async (request, response) => {
  if (!Types.ObjectId.isValid(String(request.params.id))) { response.status(400).json({ error: { code: "INVALID_ID", message: "Change id is invalid" } }); return; }
  const item = await NetworkChange.findOne({ _id: request.params.id, organizationId: request.auth!.organizationId }).populate("assetIds", "assetTag name criticality").populate("impactAssetIds", "assetTag name criticality").populate("createdBy", "name").populate("approvedBy", "name").lean();
  if (!item) { response.status(404).json({ error: { code: "CHANGE_NOT_FOUND", message: "Change not found" } }); return; }
  response.json({ item });
}));

changesRouter.post("/", allowRoles("owner", "admin", "operator"), asyncHandler(async (request, response) => {
  const parsed = createSchema.safeParse(request.body);
  if (!parsed.success) { response.status(400).json({ error: { code: "VALIDATION_ERROR", details: parsed.error.flatten() } }); return; }
  const organizationId = request.auth!.organizationId;
  const assets = await NetworkAsset.find({ _id: { $in: parsed.data.assetIds }, organizationId }).select("_id criticality").lean();
  if (assets.length !== parsed.data.assetIds.length) { response.status(400).json({ error: { code: "INVALID_ASSET_SCOPE", message: "Every change asset must belong to your organization" } }); return; }
  const links = await TopologyLink.find({ organizationId, relationship: "depends_on", status: { $ne: "decommissioned" } }).select("sourceAssetId targetAssetId relationship").lean();
  const impactAssetIds = findImpactedAssets(parsed.data.assetIds, links.map(link => ({ sourceAssetId: String(link.sourceAssetId), targetAssetId: String(link.targetAssetId), relationship: link.relationship })));
  const impactAssets = impactAssetIds.length ? await NetworkAsset.find({ _id: { $in: impactAssetIds }, organizationId }).select("_id criticality").lean() : [];
  const risk = calculateChangeRisk({ changeType: parsed.data.changeType, criticalities: assets.map(asset => asset.criticality as "low" | "medium" | "high" | "critical"), impactedAssetCount: impactAssets.length });
  const item = await NetworkChange.create({
    ...parsed.data, changeNumber: createReference("CHG"), organizationId, impactAssetIds: impactAssets.map(asset => asset._id),
    riskScore: risk.score, riskBand: risk.band, createdBy: request.auth!.userId, updatedBy: request.auth!.userId
  });
  await recordAudit({ organizationId, actorId: request.auth!.userId, action: "change.created", entityType: "NetworkChange", entityId: item._id, metadata: { changeNumber: item.changeNumber, riskScore: risk.score, riskBand: risk.band, impactedAssets: impactAssets.length } });
  response.status(201).json({ item, impact: { impactedAssets: impactAssets, risk } });
}));

changesRouter.patch("/:id/status", allowRoles("owner", "admin", "operator"), asyncHandler(async (request, response) => {
  if (!Types.ObjectId.isValid(String(request.params.id))) { response.status(400).json({ error: { code: "INVALID_ID", message: "Change id is invalid" } }); return; }
  const parsed = z.object({ status: z.enum(["submitted", "approved", "rejected", "scheduled", "in_progress", "completed", "cancelled", "draft"]), decisionNotes: z.string().max(1000).optional() }).safeParse(request.body);
  if (!parsed.success) { response.status(400).json({ error: { code: "VALIDATION_ERROR", details: parsed.error.flatten() } }); return; }
  const item = await NetworkChange.findOne({ _id: request.params.id, organizationId: request.auth!.organizationId });
  if (!item) { response.status(404).json({ error: { code: "CHANGE_NOT_FOUND", message: "Change not found" } }); return; }
  if (!transitions[item.status]?.includes(parsed.data.status)) { response.status(409).json({ error: { code: "INVALID_STATUS_TRANSITION", message: `Cannot move a change from ${item.status} to ${parsed.data.status}` } }); return; }
  if (parsed.data.status === "approved" && !["owner", "admin"].includes(request.auth!.role)) { response.status(403).json({ error: { code: "APPROVAL_REQUIRED", message: "Only an owner or admin can approve a network change" } }); return; }
  if (parsed.data.status === "scheduled") {
    if (item.windowStart <= new Date()) { response.status(400).json({ error: { code: "CHANGE_WINDOW_PASSED", message: "A change can only be scheduled for a future window" } }); return; }
    const existing = await NetworkChange.find({ organizationId: request.auth!.organizationId, _id: { $ne: item._id }, status: { $in: ["scheduled", "in_progress"] }, windowStart: { $lt: item.windowEnd }, windowEnd: { $gt: item.windowStart } }).select("assetIds windowStart windowEnd").lean();
    const conflict = hasWindowConflict({ start: item.windowStart, end: item.windowEnd, assetIds: item.assetIds.map(String) }, existing.map(change => ({ start: change.windowStart, end: change.windowEnd, assetIds: change.assetIds.map(String) })));
    if (conflict) { response.status(409).json({ error: { code: "CHANGE_WINDOW_CONFLICT", message: "Another scheduled change overlaps this window on one or more assets" } }); return; }
  }
  item.status = parsed.data.status;
  item.updatedBy = new Types.ObjectId(request.auth!.userId);
  if (parsed.data.status === "submitted") item.submittedAt = new Date();
  if (parsed.data.status === "approved") { item.approvedAt = new Date(); item.approvedBy = new Types.ObjectId(request.auth!.userId); }
  if (parsed.data.status === "in_progress") item.startedAt = new Date();
  if (parsed.data.status === "completed") item.completedAt = new Date();
  if (parsed.data.decisionNotes !== undefined) item.decisionNotes = parsed.data.decisionNotes;
  await item.save();
  await recordAudit({ organizationId: request.auth!.organizationId, actorId: request.auth!.userId, action: "change.status_changed", entityType: "NetworkChange", entityId: item._id, metadata: { status: item.status, decisionNotes: item.decisionNotes } });
  response.json({ item });
}));
