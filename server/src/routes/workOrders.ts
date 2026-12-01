import { Router } from "express";
import { Types } from "mongoose";
import { z } from "zod";
import { WorkOrder } from "../models/WorkOrder.js";
import { NetworkAsset } from "../models/NetworkAsset.js";
import { Incident } from "../models/Incident.js";
import { User } from "../models/User.js";
import { recordAudit } from "../services/audit.js";
import { findTechnicianScheduleConflict, getScheduleEnd } from "../services/dispatchScheduling.js";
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
  scheduledFor: z.coerce.date().optional(),
  durationMinutes: z.coerce.number().int().min(15).max(480).default(60)
}).superRefine((value, context) => {
  if (value.scheduledFor && !value.assignedTo) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ["assignedTo"], message: "A technician is required when scheduling a work order" });
  }
});

const scheduleSchema = z.object({
  assignedTo: z.string().refine(Types.ObjectId.isValid),
  scheduledFor: z.coerce.date(),
  durationMinutes: z.coerce.number().int().min(15).max(480).default(60)
});

const transitions: Record<string, string[]> = {
  queued: ["assigned", "cancelled"],
  assigned: ["in_progress", "queued", "cancelled"],
  in_progress: ["completed", "assigned", "cancelled"],
  completed: [],
  cancelled: []
};

async function findScheduleConflict(input: {
  organizationId: string;
  assignedTo: string;
  scheduledFor: Date;
  durationMinutes: number;
  excludeId?: string;
}) {
  const scheduledEndAt = getScheduleEnd(input.scheduledFor, input.durationMinutes);
  const earliestCandidate = new Date(input.scheduledFor.getTime() - 8 * 60 * 60_000);
  const existing = await WorkOrder.find({
    organizationId: input.organizationId,
    assignedTo: input.assignedTo,
    status: { $in: ["assigned", "in_progress"] },
    scheduledFor: { $gte: earliestCandidate, $lt: scheduledEndAt },
    ...(input.excludeId ? { _id: { $ne: input.excludeId } } : {})
  }).select("_id workOrderNumber title assignedTo scheduledFor scheduledEndAt durationMinutes").lean();
  return findTechnicianScheduleConflict({
    id: input.excludeId ?? "new-work-order",
    assignedTo: input.assignedTo,
    scheduledFor: input.scheduledFor,
    scheduledEndAt,
    durationMinutes: input.durationMinutes
  }, existing.map((item) => ({
    id: String(item._id),
    assignedTo: String(item.assignedTo),
    scheduledFor: item.scheduledFor!,
    scheduledEndAt: item.scheduledEndAt,
    durationMinutes: item.durationMinutes,
    workOrderNumber: item.workOrderNumber,
    title: item.title
  })));
}

workOrdersRouter.get("/technicians", asyncHandler(async (request, response) => {
  const items = await User.find({
    organizationId: request.auth!.organizationId,
    active: true,
    role: { $in: ["owner", "admin", "operator"] }
  }).select("name email role").sort({ name: 1 }).lean();
  response.json({ items });
}));

workOrdersRouter.get("/dispatch-board", asyncHandler(async (request, response) => {
  const parsed = z.object({ from: z.coerce.date(), to: z.coerce.date(), assignedTo: z.string().refine(Types.ObjectId.isValid).optional() }).safeParse(request.query);
  if (!parsed.success) {
    response.status(400).json({ error: { code: "VALIDATION_ERROR", message: "Provide valid from and to dates and an optional technician id" } });
    return;
  }
  const { from, to, assignedTo } = parsed.data;
  if (to <= from || to.getTime() - from.getTime() > 14 * 24 * 60 * 60_000) {
    response.status(400).json({ error: { code: "INVALID_DATE_RANGE", message: "Dispatch range must be positive and no longer than 14 days" } });
    return;
  }
  const items = await WorkOrder.find({
    organizationId: request.auth!.organizationId,
    status: { $in: ["assigned", "in_progress"] },
    scheduledFor: { $gte: from, $lt: to },
    ...(assignedTo ? { assignedTo } : {})
  }).sort({ scheduledFor: 1 }).populate("assetId", "assetTag name site")
    .populate("incidentId", "incidentNumber title severity")
    .populate("assignedTo", "name email").lean();
  response.json({ items, range: { from: from.toISOString(), to: to.toISOString() } });
}));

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
  if (parsed.data.scheduledFor && parsed.data.assignedTo) {
    const conflict = await findScheduleConflict({
      organizationId: request.auth!.organizationId,
      assignedTo: parsed.data.assignedTo,
      scheduledFor: parsed.data.scheduledFor,
      durationMinutes: parsed.data.durationMinutes
    });
    if (conflict) {
      response.status(409).json({ error: { code: "TECHNICIAN_SCHEDULE_CONFLICT", message: `Technician already has overlapping work order ${conflict.workOrderNumber}` } });
      return;
    }
  }
  const workOrder = await WorkOrder.create({
    ...parsed.data,
    scheduledEndAt: parsed.data.scheduledFor ? getScheduleEnd(parsed.data.scheduledFor, parsed.data.durationMinutes) : undefined,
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
    metadata: { workOrderNumber: workOrder.workOrderNumber, scheduledFor: workOrder.scheduledFor?.toISOString() }
  });
  response.status(201).json({ item: workOrder });
}));

workOrdersRouter.patch("/:id/schedule", allowRoles("owner", "admin", "operator"), asyncHandler(async (request, response) => {
  if (!Types.ObjectId.isValid(String(request.params.id))) {
    response.status(400).json({ error: { code: "INVALID_ID", message: "Work order id is invalid" } });
    return;
  }
  const parsed = scheduleSchema.safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({ error: { code: "VALIDATION_ERROR", details: parsed.error.flatten() } });
    return;
  }
  const item = await WorkOrder.findOne({ _id: String(request.params.id), organizationId: request.auth!.organizationId });
  if (!item) {
    response.status(404).json({ error: { code: "WORK_ORDER_NOT_FOUND", message: "Work order not found" } });
    return;
  }
  if (item.status === "completed" || item.status === "cancelled") {
    response.status(409).json({ error: { code: "WORK_ORDER_TERMINAL", message: "Completed or cancelled work orders cannot be rescheduled" } });
    return;
  }
  const assignee = await User.findOne({
    _id: parsed.data.assignedTo,
    organizationId: request.auth!.organizationId,
    active: true,
    role: { $in: ["owner", "admin", "operator"] }
  }).select("_id");
  if (!assignee) {
    response.status(400).json({ error: { code: "INVALID_ASSIGNEE", message: "Technician must be an active member of your organization" } });
    return;
  }
  const conflict = await findScheduleConflict({
    organizationId: request.auth!.organizationId,
    assignedTo: parsed.data.assignedTo,
    scheduledFor: parsed.data.scheduledFor,
    durationMinutes: parsed.data.durationMinutes,
    excludeId: String(item._id)
  });
  if (conflict) {
    response.status(409).json({ error: { code: "TECHNICIAN_SCHEDULE_CONFLICT", message: `Technician already has overlapping work order ${conflict.workOrderNumber}` } });
    return;
  }
  item.assignedTo = new Types.ObjectId(parsed.data.assignedTo);
  item.scheduledFor = parsed.data.scheduledFor;
  item.durationMinutes = parsed.data.durationMinutes;
  item.scheduledEndAt = getScheduleEnd(parsed.data.scheduledFor, parsed.data.durationMinutes);
  if (item.status === "queued") item.status = "assigned";
  item.updatedBy = new Types.ObjectId(request.auth!.userId);
  await item.save();
  await recordAudit({
    organizationId: request.auth!.organizationId,
    actorId: request.auth!.userId,
    action: "work_order.rescheduled",
    entityType: "WorkOrder",
    entityId: item._id,
    metadata: { assignedTo: parsed.data.assignedTo, scheduledFor: item.scheduledFor.toISOString(), durationMinutes: item.durationMinutes }
  });
  response.json({ item });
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
