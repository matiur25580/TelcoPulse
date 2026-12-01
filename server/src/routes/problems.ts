import { Router } from "express";
import { Types } from "mongoose";
import { z } from "zod";
import { ProblemRecord } from "../models/ProblemRecord.js";
import { Incident } from "../models/Incident.js";
import { NetworkAsset } from "../models/NetworkAsset.js";
import { recordAudit } from "../services/audit.js";
import { canTransitionProblem, hasResolutionEvidence, type ProblemStatus } from "../services/problemManagement.js";
import { authenticate, allowRoles } from "../middleware/authenticate.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { createReference } from "../utils/identifiers.js";

export const problemsRouter = Router();
problemsRouter.use(authenticate);
const createSchema = z.object({
  title: z.string().trim().min(4).max(180),
  description: z.string().trim().max(4000).optional(),
  rootCauseCategory: z.enum(["configuration", "hardware", "software", "capacity", "power", "fiber", "third_party", "environmental", "unknown"]).default("unknown"),
  rootCauseSummary: z.string().trim().max(3000).optional(),
  workaround: z.string().trim().max(2000).optional(),
  correctiveActions: z.array(z.string().trim().min(5).max(500)).max(20).default([]),
  preventiveActions: z.array(z.string().trim().min(5).max(500)).max(20).default([]),
  incidentIds: z.array(z.string().refine(Types.ObjectId.isValid)).min(1).max(30),
  assetIds: z.array(z.string().refine(Types.ObjectId.isValid)).max(30).default([])
}).superRefine((value, context) => {
  if (new Set(value.incidentIds).size !== value.incidentIds.length) context.addIssue({ code: z.ZodIssueCode.custom, path: ["incidentIds"], message: "Incident list must not contain duplicates" });
  if (new Set(value.assetIds).size !== value.assetIds.length) context.addIssue({ code: z.ZodIssueCode.custom, path: ["assetIds"], message: "Asset list must not contain duplicates" });
});

problemsRouter.get("/", asyncHandler(async (request, response) => {
  const page = Math.max(1, Number(request.query.page) || 1);
  const pageSize = Math.min(100, Math.max(1, Number(request.query.pageSize) || 20));
  const filter: Record<string, unknown> = { organizationId: request.auth!.organizationId };
  if (typeof request.query.status === "string") filter.status = request.query.status;
  if (typeof request.query.rootCauseCategory === "string") filter.rootCauseCategory = request.query.rootCauseCategory;
  const [items, total] = await Promise.all([
    ProblemRecord.find(filter).sort({ updatedAt: -1 }).skip((page - 1) * pageSize).limit(pageSize)
      .populate("incidentIds", "incidentNumber title severity status createdAt")
      .populate("assetIds", "assetTag name criticality").populate("createdBy", "name").lean(),
    ProblemRecord.countDocuments(filter)
  ]);
  response.json({ items, pagination: { page, pageSize, total, pages: Math.ceil(total / pageSize) } });
}));

problemsRouter.post("/", allowRoles("owner", "admin", "operator"), asyncHandler(async (request, response) => {
  const parsed = createSchema.safeParse(request.body);
  if (!parsed.success) { response.status(400).json({ error: { code: "VALIDATION_ERROR", details: parsed.error.flatten() } }); return; }
  const organizationId = request.auth!.organizationId;
  const [incidents, assets] = await Promise.all([
    Incident.find({ _id: { $in: parsed.data.incidentIds }, organizationId }).select("_id").lean(),
    parsed.data.assetIds.length ? NetworkAsset.find({ _id: { $in: parsed.data.assetIds }, organizationId }).select("_id").lean() : Promise.resolve([])
  ]);
  if (incidents.length !== parsed.data.incidentIds.length || assets.length !== parsed.data.assetIds.length) {
    response.status(400).json({ error: { code: "INVALID_REFERENCE_SCOPE", message: "Every linked incident and asset must belong to your organization" } }); return;
  }
  const item = await ProblemRecord.create({ ...parsed.data, problemNumber: createReference("PRB"), organizationId, createdBy: request.auth!.userId, updatedBy: request.auth!.userId });
  await recordAudit({ organizationId, actorId: request.auth!.userId, action: "problem.created", entityType: "ProblemRecord", entityId: item._id, metadata: { problemNumber: item.problemNumber, linkedIncidents: incidents.length } });
  response.status(201).json({ item });
}));

problemsRouter.patch("/:id", allowRoles("owner", "admin", "operator"), asyncHandler(async (request, response) => {
  if (!Types.ObjectId.isValid(String(request.params.id))) { response.status(400).json({ error: { code: "INVALID_ID", message: "Problem id is invalid" } }); return; }
  const parsed = z.object({
    status: z.enum(["open", "investigating", "known_error", "resolved", "closed"]).optional(),
    rootCauseCategory: z.enum(["configuration", "hardware", "software", "capacity", "power", "fiber", "third_party", "environmental", "unknown"]).optional(),
    rootCauseSummary: z.string().trim().max(3000).optional(),
    workaround: z.string().trim().max(2000).optional(),
    correctiveActions: z.array(z.string().trim().min(5).max(500)).max(20).optional(),
    preventiveActions: z.array(z.string().trim().min(5).max(500)).max(20).optional()
  }).refine(value => Object.keys(value).length > 0).safeParse(request.body);
  if (!parsed.success) { response.status(400).json({ error: { code: "VALIDATION_ERROR", details: parsed.error.flatten() } }); return; }
  const item = await ProblemRecord.findOne({ _id: request.params.id, organizationId: request.auth!.organizationId });
  if (!item) { response.status(404).json({ error: { code: "PROBLEM_NOT_FOUND", message: "Problem record not found" } }); return; }
  const nextStatus = parsed.data.status;
  if (nextStatus && !canTransitionProblem(item.status as ProblemStatus, nextStatus)) {
    response.status(409).json({ error: { code: "INVALID_STATUS_TRANSITION", message: `Cannot move a problem from ${item.status} to ${nextStatus}` } }); return;
  }
  const rootCauseSummary = parsed.data.rootCauseSummary ?? item.rootCauseSummary;
  const correctiveActions = parsed.data.correctiveActions ?? item.correctiveActions;
  if (nextStatus === "resolved" && !hasResolutionEvidence({ rootCauseSummary, correctiveActions })) {
    response.status(409).json({ error: { code: "RESOLUTION_EVIDENCE_REQUIRED", message: "Document a root cause and at least one corrective action before resolving" } }); return;
  }
  Object.assign(item, parsed.data, { updatedBy: new Types.ObjectId(request.auth!.userId) });
  if (nextStatus === "resolved") item.resolvedAt = new Date();
  if (nextStatus === "closed") item.closedAt = new Date();
  await item.save();
  await recordAudit({ organizationId: request.auth!.organizationId, actorId: request.auth!.userId, action: "problem.updated", entityType: "ProblemRecord", entityId: item._id, metadata: { status: item.status, rootCauseCategory: item.rootCauseCategory } });
  response.json({ item });
}));
