import { Schema, model } from "mongoose";

const workOrderSchema = new Schema({
  organizationId: { type: Schema.Types.ObjectId, ref: "Organization", required: true },
  workOrderNumber: { type: String, required: true, uppercase: true, trim: true },
  title: { type: String, required: true, trim: true, maxlength: 180 },
  description: { type: String, trim: true, maxlength: 3000 },
  status: { type: String, enum: ["queued", "assigned", "in_progress", "completed", "cancelled"], default: "queued" },
  priority: { type: String, enum: ["low", "normal", "high", "urgent"], default: "normal" },
  assetId: { type: Schema.Types.ObjectId, ref: "NetworkAsset", required: true },
  incidentId: { type: Schema.Types.ObjectId, ref: "Incident" },
  assignedTo: { type: Schema.Types.ObjectId, ref: "User" },
  scheduledFor: { type: Date },
  scheduledEndAt: { type: Date },
  durationMinutes: { type: Number, min: 15, max: 480, default: 60 },
  completedAt: { type: Date },
  createdBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
  updatedBy: { type: Schema.Types.ObjectId, ref: "User", required: true }
}, { timestamps: true });

workOrderSchema.index({ organizationId: 1, workOrderNumber: 1 }, { unique: true });
workOrderSchema.index({ organizationId: 1, status: 1, priority: 1 });
workOrderSchema.index({ organizationId: 1, assignedTo: 1, scheduledFor: 1, scheduledEndAt: 1 });
export const WorkOrder = model("WorkOrder", workOrderSchema);
