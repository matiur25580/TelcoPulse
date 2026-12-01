import { Router } from "express";
import { Types } from "mongoose";
import { z } from "zod";
import { WorkOrder } from "../models/WorkOrder.js";
import { NetworkAsset } from "../models/NetworkAsset.js";
import { Incident } from "../models/Incident.js";
import { User } from "../models/User.js";
import { recordAudit } from "../services/audit.js";
import { authenticate, allowRoles } from "../middleware/authenticate.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { createReference } from "../utils/identifiers.js";

export const workOrdersRouter = Router();
workOrdersRouter.use(authenticate);

const createSchema = z.object({
  title: z.string().trim().min(4).max(180),
  description: z.string().trim().max(3000).optional(),
  priority: z.enum(["low", "normal", "high", "urgent"]).default("normal"),
  assetId: z.string().refine(Types.ObjectId.isValid),
  incidentId: z.string().refine(Types.ObjectId.isValid).optional(),
  assignedTo: z.string().refine(Types.ObjectId.isValid).optional(),
  scheduledFor: z.coerce.date().optional()
});

const transitions: Record<string, string[]> = {
  queued: ["assigned", "cancelled"],
  assigned: ["in_progress", "queued", "cancelled"],
  in_progress: ["completed", "assigned", "cancelled"],
  completed: [],
  cancelled: []
};

workOrdersRouter.get("/", asyncHandler(async (request, response) => {
  const page = Math.max(1, Number(request.query.page) || 1);
  const pageSize = Math.min(100, Math.max(1, Number(request.query.pageSize) || 20));
  const filter: Record<string, unknown> = { organizationId: request.auth!.organizationId };
  if (typeof request.query.status === "string") filter.status = request.query.status;
  const [items, total] = await Promise.all([
    WorkOrder.find(filter).sort({ createdAt: -1 }).skip((page - 1) * pageSize).limit(pageSize)
      .populate("assetId", "assetTag name type").populate("incidentId", "incidentNumber title").populate("assignedTo", "name email").lean(),
    WorkOrder.countDocuments(filter)
  ]);
  response.json({ items, pagination: { page, pageSize, total, pages: Math.ceil(total / pageSize) } });
}));

workOrdersRouter.post("/", allowRoles("owner", "admin", "operator"), asyncHandler(async (request, response) => {
  const parsed = createSchema.safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({ error: { code: "VALIDATION_ERROR", details: parsed.error.flatten() } });
    return;
  }
  const [asset, incident, assignee] = await Promise.all([
    NetworkAsset.findOne({ _id: parsed.data.assetId, organizationId: request.auth!.organizationId }).select("_id"),
    parsed.data.incidentId ? Incident.findOne({ _id: parsed.data.incidentId, organizationId: request.auth!.organizationId }).select("_id") : Promise.resolve(true),
    parsed.data.assignedTo ? User.findOne({ _id: parsed.data.assignedTo, organizationId: request.auth!.organizationId, active: true }).select("_id") : Promise.resolve(true)
  ]);
  if (!asset || !incident || !assignee) {
    response.status(400).json({ error: { code: "INVALID_REFERENCE", message: "Asset, incident, and assignee references must belong to your organization" } });
    return;
  }
  const workOrder = await WorkOrder.create({
    ...parsed.data,
    workOrderNumber: createReference("WO"),
    organizationId: request.auth!.organizationId,
    status: parsed.data.assignedTo ? "assigned" : "queued",
    createdBy: request.auth!.userId,
    updatedBy: request.auth!.userId
  });
  await recordAudit({
    organizationId: request.auth!.organizationId,
    actorId: request.auth!.userId,
    action: "work_order.created",
    entityType: "WorkOrder",
    entityId: workOrder._id,
    metadata: { workOrderNumber: workOrder.workOrderNumber }
  });
  response.status(201).json({ item: workOrder });
}));

workOrdersRouter.patch("/:id/status", allowRoles("owner", "admin", "operator"), asyncHandler(async (request, response) => {
  if (!Types.ObjectId.isValid(String(request.params.id))) {
    response.status(400).json({ error: { code: "INVALID_ID", message: "Work order id is invalid" } });
    return;
  }
  const parsed = z.object({ status: z.enum(["queued", "assigned", "in_progress", "completed", "cancelled"]) }).safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({ error: { code: "VALIDATION_ERROR", details: parsed.error.flatten() } });
    return;
  }
  const item = await WorkOrder.findOne({ _id: String(request.params.id), organizationId: request.auth!.organizationId });
  if (!item) {
    response.status(404).json({ error: { code: "WORK_ORDER_NOT_FOUND", message: "Work order not found" } });
    return;
  }
  if (!transitions[item.status].includes(parsed.data.status)) {
    response.status(409).json({ error: { code: "INVALID_STATUS_TRANSITION", message: `Cannot move work order from ${item.status} to ${parsed.data.status}` } });
    return;
  }
  item.status = parsed.data.status;
  item.updatedBy = new Types.ObjectId(request.auth!.userId);
  if (parsed.data.status === "completed") item.completedAt = new Date();
  await item.save();
  await recordAudit({
    organizationId: request.auth!.organizationId,
    actorId: request.auth!.userId,
    action: "work_order.status_changed",
    entityType: "WorkOrder",
    entityId: item._id,
    metadata: { status: item.status }
  });
  response.json({ item });
}));
