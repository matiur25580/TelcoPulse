import { Schema, model } from "mongoose";

const auditEventSchema = new Schema({
  organizationId: { type: Schema.Types.ObjectId, ref: "Organization", required: true, index: true },
  actorId: { type: Schema.Types.ObjectId, ref: "User", required: true },
  action: { type: String, required: true, maxlength: 100 },
  entityType: { type: String, required: true, maxlength: 80 },
  entityId: { type: Schema.Types.ObjectId, required: true },
  metadata: { type: Schema.Types.Mixed, default: {} },
  occurredAt: { type: Date, default: Date.now, immutable: true }
}, { versionKey: false });

auditEventSchema.index({ organizationId: 1, occurredAt: -1 });
auditEventSchema.pre("findOneAndUpdate", function () {
  throw new Error("Audit events are append-only");
});
auditEventSchema.pre("updateOne", function () {
  throw new Error("Audit events are append-only");
});
auditEventSchema.pre("deleteOne", function () {
  throw new Error("Audit events are append-only");
});
export const AuditEvent = model("AuditEvent", auditEventSchema);
