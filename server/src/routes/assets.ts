import { Router } from "express";
import { Types } from "mongoose";
import { z } from "zod";
import { NetworkAsset } from "../models/NetworkAsset.js";
import { recordAudit } from "../services/audit.js";
import { authenticate, allowRoles } from "../middleware/authenticate.js";
import { asyncHandler } from "../utils/asyncHandler.js";

export const assetsRouter = Router();
assetsRouter.use(authenticate);

const assetSchema = z.object({
  assetTag: z.string().trim().min(2).max(40),
  name: z.string().trim().min(2).max(160),
  type: z.enum(["tower", "router", "switch", "fiber", "radio", "core", "power", "other"]),
  status: z.enum(["active", "maintenance", "degraded", "retired"]).optional(),
  criticality: z.enum(["low", "medium", "high", "critical"]).optional(),
  manufacturer: z.string().trim().max(120).optional(),
  model: z.string().trim().max(120).optional(),
  serialNumber: z.string().trim().max(120).optional(),
  site: z.string().trim().max(160).optional(),
  location: z.string().trim().max(240).optional(),
  ipAddress: z.string().trim().max(45).optional(),
  notes: z.string().trim().max(2000).optional()
});

assetsRouter.get("/", asyncHandler(async (request, response) => {
  const page = Math.max(1, Number(request.query.page) || 1);
  const pageSize = Math.min(100, Math.max(1, Number(request.query.pageSize) || 20));
  const filter: Record<string, unknown> = { organizationId: new Types.ObjectId(request.auth!.organizationId) };
  if (typeof request.query.status === "string") filter.status = request.query.status;
  if (typeof request.query.type === "string") filter.type = request.query.type;
  if (typeof request.query.q === "string" && request.query.q.trim()) {
    filter.$text = { $search: request.query.q.trim() };
  }
  const [items, total] = await Promise.all([
    NetworkAsset.find(filter).sort({ updatedAt: -1 }).skip((page - 1) * pageSize).limit(pageSize).lean(),
    NetworkAsset.countDocuments(filter)
  ]);
  response.json({ items, pagination: { page, pageSize, total, pages: Math.ceil(total / pageSize) } });
}));

assetsRouter.post("/", allowRoles("owner", "admin", "operator"), asyncHandler(async (request, response) => {
  const parsed = assetSchema.safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({ error: { code: "VALIDATION_ERROR", details: parsed.error.flatten() } });
    return;
  }
  const asset = await NetworkAsset.create({
    ...parsed.data,
    organizationId: request.auth!.organizationId,
    createdBy: request.auth!.userId,
    updatedBy: request.auth!.userId
  });
  await recordAudit({
    organizationId: request.auth!.organizationId,
    actorId: request.auth!.userId,
    action: "asset.created",
    entityType: "NetworkAsset",
    entityId: asset._id,
    metadata: { assetTag: asset.assetTag }
  });
  response.status(201).json({ item: asset });
}));

assetsRouter.patch("/:id", allowRoles("owner", "admin", "operator"), asyncHandler(async (request, response) => {
  if (!Types.ObjectId.isValid(String(request.params.id))) {
    response.status(400).json({ error: { code: "INVALID_ID", message: "Asset id is invalid" } });
    return;
  }
  const parsed = assetSchema.partial().safeParse(request.body);
  if (!parsed.success || Object.keys(parsed.data ?? {}).length === 0) {
    response.status(400).json({ error: { code: "VALIDATION_ERROR", details: parsed.success ? "At least one field is required" : parsed.error.flatten() } });
    return;
  }
  const asset = await NetworkAsset.findOneAndUpdate(
    { _id: String(request.params.id), organizationId: request.auth!.organizationId },
    { $set: { ...parsed.data, updatedBy: request.auth!.userId } },
    { new: true, runValidators: true }
  );
  if (!asset) {
    response.status(404).json({ error: { code: "ASSET_NOT_FOUND", message: "Asset not found" } });
    return;
  }
  await recordAudit({
    organizationId: request.auth!.organizationId,
    actorId: request.auth!.userId,
    action: "asset.updated",
    entityType: "NetworkAsset",
    entityId: asset._id,
    metadata: { changedFields: Object.keys(parsed.data) }
  });
  response.json({ item: asset });
}));

assetsRouter.get("/:id", asyncHandler(async (request, response) => {
  if (!Types.ObjectId.isValid(String(request.params.id))) {
    response.status(400).json({ error: { code: "INVALID_ID", message: "Asset id is invalid" } });
    return;
  }
  const item = await NetworkAsset.findOne({ _id: String(request.params.id), organizationId: request.auth!.organizationId }).lean();
  if (!item) {
    response.status(404).json({ error: { code: "ASSET_NOT_FOUND", message: "Asset not found" } });
    return;
  }
  response.json({ item });
}));
