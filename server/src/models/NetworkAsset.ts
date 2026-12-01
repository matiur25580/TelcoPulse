import { Schema, model } from "mongoose";

const networkAssetSchema = new Schema({
  organizationId: { type: Schema.Types.ObjectId, ref: "Organization", required: true },
  assetTag: { type: String, required: true, trim: true, uppercase: true },
  name: { type: String, required: true, trim: true, maxlength: 160 },
  type: { type: String, enum: ["tower", "router", "switch", "fiber", "radio", "core", "power", "other"], required: true },
  status: { type: String, enum: ["active", "maintenance", "degraded", "retired"], default: "active" },
  criticality: { type: String, enum: ["low", "medium", "high", "critical"], default: "medium" },
  manufacturer: { type: String, trim: true, maxlength: 120 },
  model: { type: String, trim: true, maxlength: 120 },
  serialNumber: { type: String, trim: true, maxlength: 120 },
  site: { type: String, trim: true, maxlength: 160 },
  location: { type: String, trim: true, maxlength: 240 },
  ipAddress: { type: String, trim: true, maxlength: 45 },
  notes: { type: String, trim: true, maxlength: 2000 },
  createdBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
  updatedBy: { type: Schema.Types.ObjectId, ref: "User", required: true }
}, { timestamps: true });

networkAssetSchema.index({ organizationId: 1, assetTag: 1 }, { unique: true });
networkAssetSchema.index({ organizationId: 1, status: 1, type: 1 });
networkAssetSchema.index({ organizationId: 1, name: "text", assetTag: "text", site: "text" });
export const NetworkAsset = model("NetworkAsset", networkAssetSchema);
