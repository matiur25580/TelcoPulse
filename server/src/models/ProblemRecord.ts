import { Schema, model } from "mongoose";

const problemRecordSchema = new Schema({
  organizationId: { type: Schema.Types.ObjectId, ref: "Organization", required: true },
  problemNumber: { type: String, required: true, uppercase: true, trim: true },
  title: { type: String, required: true, trim: true, maxlength: 180 },
  description: { type: String, trim: true, maxlength: 4000, default: "" },
  status: { type: String, enum: ["open", "investigating", "known_error", "resolved", "closed"], default: "open" },
  rootCauseCategory: { type: String, enum: ["configuration", "hardware", "software", "capacity", "power", "fiber", "third_party", "environmental", "unknown"], default: "unknown" },
  rootCauseSummary: { type: String, trim: true, maxlength: 3000, default: "" },
  workaround: { type: String, trim: true, maxlength: 2000, default: "" },
  correctiveActions: [{ type: String, trim: true, maxlength: 500 }],
  preventiveActions: [{ type: String, trim: true, maxlength: 500 }],
  incidentIds: [{ type: Schema.Types.ObjectId, ref: "Incident", required: true }],
  assetIds: [{ type: Schema.Types.ObjectId, ref: "NetworkAsset" }],
  resolvedAt: Date,
  closedAt: Date,
  createdBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
  updatedBy: { type: Schema.Types.ObjectId, ref: "User", required: true }
}, { timestamps: true });
problemRecordSchema.index({ organizationId: 1, problemNumber: 1 }, { unique: true });
problemRecordSchema.index({ organizationId: 1, status: 1, updatedAt: -1 });
problemRecordSchema.index({ organizationId: 1, incidentIds: 1 });
export const ProblemRecord = model("ProblemRecord", problemRecordSchema);
