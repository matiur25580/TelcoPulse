import { Schema, model } from "mongoose";

const evidenceReferenceSchema = new Schema({
  label: { type: String, required: true, trim: true, maxlength: 120 },
  referenceId: { type: String, required: true, trim: true, maxlength: 180, match: /^[A-Za-z0-9._:-]+$/ }
}, { _id: false });

const affectedServiceSchema = new Schema({
  serviceImpactId: { type: Schema.Types.ObjectId, ref: "ServiceImpact", required: true },
  serviceName: { type: String, required: true, trim: true, maxlength: 120 },
  region: { type: String, required: true, trim: true, maxlength: 120 },
  affectedSubscribers: { type: Number, required: true, min: 0 }
}, { _id: false });

const restorationReviewSchema = new Schema({
  organizationId: { type: Schema.Types.ObjectId, ref: "Organization", required: true, immutable: true, index: true },
  incidentId: { type: Schema.Types.ObjectId, ref: "Incident", required: true, immutable: true },
  affectedServices: { type: [affectedServiceSchema], required: true, immutable: true, validate: (items: unknown[]) => items.length > 0 },
  proposedRestorationAt: { type: Date, required: true, immutable: true },
  operatorObservations: { type: String, required: true, immutable: true, trim: true, minlength: 8, maxlength: 3000 },
  evidenceReferences: { type: [evidenceReferenceSchema], default: [], immutable: true, validate: (items: unknown[]) => items.length <= 20 },
  status: { type: String, enum: ["pending", "approved", "rejected", "rework_required"], default: "pending", required: true },
  decisionRationale: { type: String, trim: true, maxlength: 2000 },
  proposedBy: { type: Schema.Types.ObjectId, ref: "User", required: true, immutable: true },
  reviewedBy: { type: Schema.Types.ObjectId, ref: "User" },
  reviewedAt: Date
}, { timestamps: true, optimisticConcurrency: true });

restorationReviewSchema.index({ organizationId: 1, incidentId: 1, createdAt: -1 });
restorationReviewSchema.index(
  { organizationId: 1, incidentId: 1, status: 1 },
  { unique: true, partialFilterExpression: { status: "pending" } }
);

export const RestorationReview = model("RestorationReview", restorationReviewSchema);
