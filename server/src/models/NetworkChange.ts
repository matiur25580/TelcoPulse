import { Schema, model } from "mongoose";

const networkChangeSchema = new Schema({
  organizationId: { type: Schema.Types.ObjectId, ref: "Organization", required: true, index: true },
  changeNumber: { type: String, required: true, uppercase: true, trim: true },
  title: { type: String, required: true, trim: true, maxlength: 180 },
  description: { type: String, trim: true, maxlength: 3000, default: "" },
  changeType: { type: String, enum: ["planned", "emergency"], required: true },
  status: { type: String, enum: ["draft", "submitted", "approved", "rejected", "scheduled", "in_progress", "completed", "cancelled"], default: "draft" },
  assetIds: [{ type: Schema.Types.ObjectId, ref: "NetworkAsset", required: true }],
  windowStart: { type: Date, required: true },
  windowEnd: { type: Date, required: true },
  implementationPlan: { type: String, required: true, maxlength: 4000 },
  rollbackPlan: { type: String, required: true, maxlength: 4000 },
  riskScore: { type: Number, min: 0, max: 100, required: true },
  riskBand: { type: String, enum: ["low", "medium", "high", "critical"], required: true },
  impactAssetIds: [{ type: Schema.Types.ObjectId, ref: "NetworkAsset" }],
  submittedAt: Date,
  approvedAt: Date,
  approvedBy: { type: Schema.Types.ObjectId, ref: "User" },
  startedAt: Date,
  completedAt: Date,
  decisionNotes: { type: String, maxlength: 1000, default: "" },
  createdBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
  updatedBy: { type: Schema.Types.ObjectId, ref: "User", required: true }
}, { timestamps: true });
networkChangeSchema.index({ organizationId: 1, changeNumber: 1 }, { unique: true });
networkChangeSchema.index({ organizationId: 1, status: 1, windowStart: 1 });
networkChangeSchema.index({ organizationId: 1, assetIds: 1, windowStart: 1, windowEnd: 1 });
export const NetworkChange = model("NetworkChange", networkChangeSchema);
