import { Router } from "express";
import { AuditEvent } from "../models/AuditEvent.js";
import { authenticate, allowRoles } from "../middleware/authenticate.js";
import { asyncHandler } from "../utils/asyncHandler.js";

export const auditRouter = Router();
auditRouter.use(authenticate, allowRoles("owner", "admin"));

auditRouter.get("/", asyncHandler(async (request, response) => {
  const page = Math.max(1, Number(request.query.page) || 1);
  const pageSize = Math.min(100, Math.max(1, Number(request.query.pageSize) || 25));
  const filter: Record<string, unknown> = { organizationId: request.auth!.organizationId };
  if (typeof request.query.entityType === "string") filter.entityType = request.query.entityType;
  const [items, total] = await Promise.all([
    AuditEvent.find(filter).sort({ occurredAt: -1 }).skip((page - 1) * pageSize).limit(pageSize)
      .populate("actorId", "name email").lean(),
    AuditEvent.countDocuments(filter)
  ]);
  response.json({ items, pagination: { page, pageSize, total, pages: Math.ceil(total / pageSize) } });
}));
