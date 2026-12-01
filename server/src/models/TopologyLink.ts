import { Schema, model } from "mongoose";

const topologyLinkSchema = new Schema({
  organizationId: { type: Schema.Types.ObjectId, ref: "Organization", required: true, index: true },
  sourceAssetId: { type: Schema.Types.ObjectId, ref: "NetworkAsset", required: true },
  targetAssetId: { type: Schema.Types.ObjectId, ref: "NetworkAsset", required: true },
  relationship: { type: String, enum: ["depends_on", "connects_to", "backs_up", "feeds"], required: true },
  capacityMbps: { type: Number, min: 0, default: null },
  status: { type: String, enum: ["active", "planned", "decommissioned"], default: "active" },
  notes: { type: String, maxlength: 1000, default: "" },
  createdBy: { type: Schema.Types.ObjectId, ref: "User", required: true }
}, { timestamps: true });
topologyLinkSchema.index({ organizationId: 1, sourceAssetId: 1, targetAssetId: 1, relationship: 1 }, { unique: true });
topologyLinkSchema.index({ organizationId: 1, targetAssetId: 1, relationship: 1 });
export const TopologyLink = model("TopologyLink", topologyLinkSchema);
