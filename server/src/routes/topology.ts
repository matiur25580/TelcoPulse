import { Router } from "express";
import mongoose, { Schema } from "mongoose";
import { Types } from "mongoose";
import { z } from "zod";
import { NetworkAsset } from "../models/NetworkAsset.js";
import { TopologyLink } from "../models/TopologyLink.js";
import { recordAudit } from "../services/audit.js";
import { hasDependencyPath, findImpactedAssets } from "../services/topologyImpact.js";
import { authenticate, allowRoles } from "../middleware/authenticate.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { evaluateCapacityUtilization } from "../services/capacity-assurance.js";


const CapacityObservation = (mongoose.models.NetworkCapacityObservation as mongoose.Model<any> | undefined) ?? mongoose.model<any>("NetworkCapacityObservation",new Schema({organizationId:{type:Schema.Types.ObjectId,required:true,index:true,immutable:true},linkId:{type:Schema.Types.ObjectId,ref:"TopologyLink",required:true,index:true,immutable:true},sourceAssetId:{type:Schema.Types.ObjectId,ref:"NetworkAsset",required:true},targetAssetId:{type:Schema.Types.ObjectId,ref:"NetworkAsset",required:true},capacityMbps:{type:Number,required:true,min:0.1},observedMbps:{type:Number,required:true,min:0},utilizationPercent:{type:Number,required:true,min:0},band:{type:String,enum:["normal","elevated","high","critical"],required:true},headroomMbps:{type:Number,required:true,min:0},measurementWindowMinutes:{type:Number,required:true,min:1,max:1440},source:{type:String,enum:["network_monitor","operator","vendor_export"],required:true},sourceReference:{type:String,default:""},measuredAt:{type:Date,required:true},recordedBy:{type:Schema.Types.ObjectId,required:true,immutable:true}},{timestamps:true}).index({organizationId:1,linkId:1,measuredAt:-1}));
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


topologyRouter.get("/capacity-intelligence",asyncHandler(async(request,response)=>{
 const organizationId=request.auth!.organizationId;
 const observations=await CapacityObservation.find({organizationId}).sort({measuredAt:-1}).limit(2000).populate("sourceAssetId","assetTag name criticality").populate("targetAssetId","assetTag name criticality").lean();
 const seen=new Set<string>();const latest=observations.filter((item:any)=>{const key=String(item.linkId);if(seen.has(key))return false;seen.add(key);return true;});
 const summary={linksMeasured:latest.length,normal:latest.filter((x:any)=>x.band==="normal").length,elevated:latest.filter((x:any)=>x.band==="elevated").length,high:latest.filter((x:any)=>x.band==="high").length,critical:latest.filter((x:any)=>x.band==="critical").length};
 response.json({items:latest,summary,generatedAt:new Date()});
}));
topologyRouter.post("/links/:id/capacity-observations",allowRoles("owner","admin","operator"),asyncHandler(async(request,response)=>{
 if(!Types.ObjectId.isValid(String(request.params.id))){response.status(400).json({error:{code:"INVALID_ID",message:"Topology link id is invalid"}});return;}
 const parsed=z.object({observedMbps:z.number().nonnegative().max(10000000),measurementWindowMinutes:z.number().int().min(1).max(1440),source:z.enum(["network_monitor","operator","vendor_export"]),sourceReference:z.string().trim().max(160).optional(),measuredAt:z.coerce.date()}).safeParse(request.body);
 if(!parsed.success){response.status(400).json({error:{code:"VALIDATION_ERROR",details:parsed.error.flatten()}});return;}
 const organizationId=request.auth!.organizationId;
 const link=await TopologyLink.findOne({_id:request.params.id,organizationId,status:"active"}).select("sourceAssetId targetAssetId capacityMbps");
 if(!link){response.status(404).json({error:{code:"ACTIVE_LINK_NOT_FOUND",message:"Active topology link not found"}});return;}
 if(!link.capacityMbps||link.capacityMbps<=0){response.status(409).json({error:{code:"CAPACITY_NOT_CONFIGURED",message:"Configure link capacity before recording utilization"}});return;}
 const utilization=evaluateCapacityUtilization(link.capacityMbps,parsed.data.observedMbps);
 const item=await CapacityObservation.create({organizationId,linkId:link._id,sourceAssetId:link.sourceAssetId,targetAssetId:link.targetAssetId,capacityMbps:utilization.capacityMbps,observedMbps:utilization.observedMbps,utilizationPercent:utilization.utilizationPercent,band:utilization.band,headroomMbps:utilization.headroomMbps,measurementWindowMinutes:parsed.data.measurementWindowMinutes,source:parsed.data.source,sourceReference:parsed.data.sourceReference??"",measuredAt:parsed.data.measuredAt,recordedBy:request.auth!.userId});
 await recordAudit({organizationId,actorId:request.auth!.userId,action:"topology.capacity_observation_recorded",entityType:"NetworkCapacityObservation",entityId:item._id,metadata:{linkId:String(link._id),utilizationPercent:item.utilizationPercent,band:item.band}});
 response.status(201).json({item});
}));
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
