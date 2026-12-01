import { Schema, model } from "mongoose";

const organizationSchema = new Schema({
  name: { type: String, required: true, trim: true, maxlength: 120 },
  slug: { type: String, required: true, lowercase: true, trim: true, unique: true },
  plan: { type: String, enum: ["starter", "growth", "enterprise"], default: "starter" },
  active: { type: Boolean, default: true }
}, { timestamps: true });

export const Organization = model("Organization", organizationSchema);
