import { Schema, model } from "mongoose";

const incidentSchema = new Schema({
  organizationId: { type: Schema.Types.ObjectId, ref: "Organization", required: true },
  incidentNumber: { type: String, required: true, trim: true, uppercase: true },
  title: { type: String, required: true, trim: true, maxlength: 180 },
  description: { type: String, required: true, trim: true, maxlength: 5000 },
  severity: { type: String, enum: ["P1", "P2", "P3", "P4"], default: "P3" },
  status: { type: String, enum: ["open", "investigating", "monitoring", "resolved", "closed"], default: "open" },
  affectedAssetIds: [{ type: Schema.Types.ObjectId, ref: "NetworkAsset" }],
  assignedTo: { type: Schema.Types.ObjectId, ref: "User" },
  responseDueAt: { type: Date, required: true },
  resolutionDueAt: { type: Date, required: true },
  acknowledgedAt: { type: Date },
  resolvedAt: { type: Date },
  createdBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
  updatedBy: { type: Schema.Types.ObjectId, ref: "User", required: true }
}, { timestamps: true });

incidentSchema.index({ organizationId: 1, incidentNumber: 1 }, { unique: true });
incidentSchema.index({ organizationId: 1, status: 1, severity: 1, createdAt: -1 });
export const Incident = model("Incident", incidentSchema);
