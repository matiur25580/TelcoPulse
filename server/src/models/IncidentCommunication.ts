import { Schema, model } from "mongoose";

const incidentCommunicationSchema = new Schema({
  organizationId: { type: Schema.Types.ObjectId, ref: "Organization", required: true },
  incidentId: { type: Schema.Types.ObjectId, ref: "Incident", required: true },
  sequence: { type: Number, required: true, min: 1 },
  audience: { type: String, enum: ["internal", "field", "enterprise_customer", "public"], required: true },
  channel: { type: String, enum: ["internal_log", "email_draft", "sms_draft", "status_page_draft"], required: true },
  updateType: { type: String, enum: ["initial", "progress", "restoration"], required: true },
  message: { type: String, required: true, trim: true, maxlength: 2000 },
  occurredAt: { type: Date, required: true },
  createdBy: { type: Schema.Types.ObjectId, ref: "User", required: true }
}, { timestamps: true, versionKey: false });

incidentCommunicationSchema.index({ organizationId: 1, incidentId: 1, sequence: 1 }, { unique: true });
incidentCommunicationSchema.index({ organizationId: 1, occurredAt: -1 });
incidentCommunicationSchema.pre("findOneAndUpdate", function () { throw new Error("Incident communications are append-only"); });
incidentCommunicationSchema.pre("updateOne", function () { throw new Error("Incident communications are append-only"); });
incidentCommunicationSchema.pre("deleteOne", function () { throw new Error("Incident communications are append-only"); });

export const IncidentCommunication = model("IncidentCommunication", incidentCommunicationSchema);
