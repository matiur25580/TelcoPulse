import { Router } from "express";
import { Types } from "mongoose";
import { z } from "zod";
import { NetworkAsset } from "../models/NetworkAsset.js";
import { TopologyLink } from "../models/TopologyLink.js";
import { recordAudit } from "../services/audit.js";
import { hasDependencyPath, findImpactedAssets } from "../services/topologyImpact.js";
import { authenticate, allowRoles } from "../middleware/authenticate.js";
import { asyncHandler } from "../utils/asyncHandler.js";

export const topologyRouter = Router();
topologyRouter.use(authenticate);
const linkSchema = z.object({
  sourceAssetId: z.string().refine(Types.ObjectId.isValid),
  targetAssetId: z.string().refine(Types.ObjectId.isValid),
  relationship: z.enum(["depends_on", "connects_to", "backs_up", "feeds"]),
  capacityMbps: z.number().nonnegative().max(10000000).optional(),
  status: z.enum(["active", "planned", "decommissioned"]).optional(),
  notes: z.string().max(1000).optional()
}).refine(value => value.sourceAssetId !== value.targetAssetId, { message: "An asset cannot link to itself" });

topologyRouter.get("/graph", asyncHandler(async (request, response) => {
  const organizationId = request.auth!.organizationId;
  const [nodes, edges] = await Promise.all([
    NetworkAsset.find({ organizationId }).select("assetTag name type status criticality site").sort({ assetTag: 1 }).lean(),
    TopologyLink.find({ organizationId, status: { $ne: "decommissioned" } }).sort({ createdAt: 1 }).lean()
  ]);
  response.json({ nodes, edges, counts: { nodes: nodes.length, edges: edges.length } });
}));

topologyRouter.get("/impact/:assetId", asyncHandler(async (request, response) => {
  if (!Types.ObjectId.isValid(String(request.params.assetId))) {
    response.status(400).json({ error: { code: "INVALID_ID", message: "Asset id is invalid" } }); return;
  }
  const organizationId = request.auth!.organizationId;
  const root = await NetworkAsset.findOne({ _id: request.params.assetId, organizationId }).select("assetTag name criticality status").lean();
  if (!root) { response.status(404).json({ error: { code: "ASSET_NOT_FOUND", message: "Asset not found" } }); return; }
  const links = await TopologyLink.find({ organizationId, relationship: "depends_on", status: { $ne: "decommissioned" } }).select("sourceAssetId targetAssetId relationship").lean();
  const impactedIds = findImpactedAssets([String(root._id)], links.map(link => ({ sourceAssetId: String(link.sourceAssetId), targetAssetId: String(link.targetAssetId), relationship: link.relationship })));
  const impacted = impactedIds.length ? await NetworkAsset.find({ _id: { $in: impactedIds }, organizationId }).select("assetTag name type criticality status").lean() : [];
  response.json({ root, impacted, impactedCount: impacted.length, evaluatedAt: new Date().toISOString(), note: "Deterministic dependency traversal; this is a potential impact estimate, not live telemetry." });
}));

topologyRouter.post("/links", allowRoles("owner", "admin", "operator"), asyncHandler(async (request, response) => {
  const parsed = linkSchema.safeParse(request.body);
  if (!parsed.success) { response.status(400).json({ error: { code: "VALIDATION_ERROR", details: parsed.error.flatten() } }); return; }
  const organizationId = request.auth!.organizationId;
  const assets = await NetworkAsset.find({ _id: { $in: [parsed.data.sourceAssetId, parsed.data.targetAssetId] }, organizationId }).select("_id").lean();
  if (assets.length !== 2) { response.status(400).json({ error: { code: "INVALID_ASSET_SCOPE", message: "Both linked assets must belong to your organization" } }); return; }
  if (parsed.data.relationship === "depends_on") {
    const existing = await TopologyLink.find({ organizationId, relationship: "depends_on", status: { $ne: "decommissioned" } }).select("sourceAssetId targetAssetId relationship").lean();
    const links = existing.map(item => ({ sourceAssetId: String(item.sourceAssetId), targetAssetId: String(item.targetAssetId), relationship: item.relationship }));
    if (hasDependencyPath(parsed.data.targetAssetId, parsed.data.sourceAssetId, links)) {
      response.status(409).json({ error: { code: "DEPENDENCY_CYCLE", message: "This dependency would create a cycle" } }); return;
    }
  }
  const link = await TopologyLink.create({ ...parsed.data, organizationId, createdBy: request.auth!.userId });
  await recordAudit({ organizationId, actorId: request.auth!.userId, action: "topology.link_created", entityType: "TopologyLink", entityId: link._id, metadata: { sourceAssetId: parsed.data.sourceAssetId, targetAssetId: parsed.data.targetAssetId, relationship: parsed.data.relationship } });
  response.status(201).json({ item: link });
}));

topologyRouter.delete("/links/:id", allowRoles("owner", "admin", "operator"), asyncHandler(async (request, response) => {
  if (!Types.ObjectId.isValid(String(request.params.id))) { response.status(400).json({ error: { code: "INVALID_ID", message: "Link id is invalid" } }); return; }
  const item = await TopologyLink.findOneAndUpdate({ _id: request.params.id, organizationId: request.auth!.organizationId, status: { $ne: "decommissioned" } }, { $set: { status: "decommissioned" } }, { new: true });
  if (!item) { response.status(404).json({ error: { code: "LINK_NOT_FOUND", message: "Topology link not found" } }); return; }
  await recordAudit({ organizationId: request.auth!.organizationId, actorId: request.auth!.userId, action: "topology.link_decommissioned", entityType: "TopologyLink", entityId: item._id });
  response.json({ item });
}));
