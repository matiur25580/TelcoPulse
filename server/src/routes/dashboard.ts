import { Router } from "express";
import { NetworkAsset } from "../models/NetworkAsset.js";
import { Incident } from "../models/Incident.js";
import { WorkOrder } from "../models/WorkOrder.js";
import { authenticate } from "../middleware/authenticate.js";
import { asyncHandler } from "../utils/asyncHandler.js";

export const dashboardRouter = Router();
dashboardRouter.use(authenticate);

dashboardRouter.get("/summary", asyncHandler(async (request, response) => {
  const organizationId = request.auth!.organizationId;
  const [assetCount, activeIncidents, criticalIncidents, openWorkOrders, assetsByStatus, incidentsBySeverity] = await Promise.all([
    NetworkAsset.countDocuments({ organizationId }),
    Incident.countDocuments({ organizationId, status: { $in: ["open", "investigating", "monitoring"] } }),
    Incident.countDocuments({ organizationId, severity: "P1", status: { $nin: ["resolved", "closed"] } }),
    WorkOrder.countDocuments({ organizationId, status: { $in: ["queued", "assigned", "in_progress"] } }),
    NetworkAsset.aggregate([{ $match: { organizationId: new (NetworkAsset.db.base.Types.ObjectId)(organizationId) } }, { $group: { _id: "$status", count: { $sum: 1 } } }]),
    Incident.aggregate([{ $match: { organizationId: new (Incident.db.base.Types.ObjectId)(organizationId), status: { $nin: ["resolved", "closed"] } } }, { $group: { _id: "$severity", count: { $sum: 1 } } }])
  ]);
  response.json({
    metrics: { assetCount, activeIncidents, criticalIncidents, openWorkOrders },
    assetsByStatus,
    incidentsBySeverity
  });
}));
