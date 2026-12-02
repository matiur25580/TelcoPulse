import { Router } from "express";
import { Types } from "mongoose";
import { z } from "zod";
import { Incident } from "../models/Incident.js";
import { IncidentCommunication } from "../models/IncidentCommunication.js";
import { recordAudit } from "../services/audit.js";
import { authenticate, allowRoles } from "../middleware/authenticate.js";
import { asyncHandler } from "../utils/asyncHandler.js";

export const communicationsRouter = Router();
communicationsRouter.use(authenticate);

const createSchema = z.object({
  incidentId: z.string().refine(Types.ObjectId.isValid),
  audience: z.enum(["internal", "field", "enterprise_customer", "public"]),
  channel: z.enum(["internal_log", "email_draft", "sms_draft", "status_page_draft"]),
  updateType: z.enum(["initial", "progress", "restoration"]),
  message: z.string().trim().min(10).max(2000),
  occurredAt: z.coerce.date().optional()
});

communicationsRouter.get("/", asyncHandler(async (request, response) => {
  const page = Math.max(1, Number(request.query.page) || 1);
  const pageSize = Math.min(100, Math.max(1, Number(request.query.pageSize) || 25));
  const filter: Record<string, unknown> = { organizationId: request.auth!.organizationId };
  if (typeof request.query.incidentId === "string") {
    if (!Types.ObjectId.isValid(request.query.incidentId)) {
      response.status(400).json({ error: { code: "INVALID_INCIDENT_ID", message: "Incident id is invalid" } });
      return;
    }
    filter.incidentId = request.query.incidentId;
  }
  const [items, total] = await Promise.all([
    IncidentCommunication.find(filter).sort({ occurredAt: -1, sequence: -1 })
      .skip((page - 1) * pageSize).limit(pageSize)
      .populate("incidentId", "incidentNumber title severity status")
      .populate("createdBy", "name").lean(),
    IncidentCommunication.countDocuments(filter)
  ]);
  response.json({ items, pagination: { page, pageSize, total, pages: Math.ceil(total / pageSize) } });
}));

communicationsRouter.post("/", allowRoles("owner", "admin", "operator"), asyncHandler(async (request, response) => {
  const parsed = createSchema.safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({ error: { code: "VALIDATION_ERROR", details: parsed.error.flatten() } });
    return;
  }
  const incident = await Incident.findOne({
    _id: parsed.data.incidentId,
    organizationId: request.auth!.organizationId
  }).select("_id incidentNumber");
  if (!incident) {
    response.status(404).json({ error: { code: "INCIDENT_NOT_FOUND", message: "Incident not found in this organization" } });
    return;
  }
  const sequence = await IncidentCommunication.countDocuments({
    organizationId: request.auth!.organizationId,
    incidentId: incident._id
  }) + 1;
  const item = await IncidentCommunication.create({
    ...parsed.data,
    occurredAt: parsed.data.occurredAt ?? new Date(),
    sequence,
    organizationId: request.auth!.organizationId,
    createdBy: request.auth!.userId
  });
  await recordAudit({
    organizationId: request.auth!.organizationId,
    actorId: request.auth!.userId,
    action: "incident.communication_recorded",
    entityType: "IncidentCommunication",
    entityId: item._id,
    metadata: { incidentNumber: incident.incidentNumber, sequence, audience: item.audience, channel: item.channel, updateType: item.updateType }
  });
  response.status(201).json({ item });
}));
