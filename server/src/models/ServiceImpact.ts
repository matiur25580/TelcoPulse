import { Schema, model } from "mongoose";
const serviceImpactSchema = new Schema({
  organizationId: { type: Schema.Types.ObjectId, ref: "Organization", required: true },
  incidentId: { type: Schema.Types.ObjectId, ref: "Incident", required: true },
  serviceName: { type: String, required: true, trim: true, maxlength: 120 },
  region: { type: String, required: true, trim: true, maxlength: 120 },
  affectedSubscribers: { type: Number, required: true, min: 0, max: 100000000 },
  assetIds: [{ type: Schema.Types.ObjectId, ref: "NetworkAsset" }],
  impactStartedAt: { type: Date, required: true },
  restoredAt: Date,
  status: { type: String, enum: ["active", "restored"], default: "active" },
  notes: { type: String, trim: true, maxlength: 2000, default: "" },
  createdBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
  updatedBy: { type: Schema.Types.ObjectId, ref: "User", required: true }
}, { timestamps: true });
serviceImpactSchema.index({ organizationId: 1, incidentId: 1 }, { unique: true });
serviceImpactSchema.index({ organizationId: 1, serviceName: 1, region: 1, impactStartedAt: -1 });
export const ServiceImpact = model("ServiceImpact", serviceImpactSchema);
