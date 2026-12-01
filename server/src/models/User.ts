import { Schema, model } from "mongoose";

const userSchema = new Schema({
  organizationId: { type: Schema.Types.ObjectId, ref: "Organization", required: true, index: true },
  name: { type: String, required: true, trim: true, maxlength: 120 },
  email: { type: String, required: true, lowercase: true, trim: true, unique: true },
  passwordHash: { type: String, required: true, select: false },
  role: { type: String, enum: ["owner", "admin", "operator", "viewer"], default: "operator" },
  active: { type: Boolean, default: true },
  lastLoginAt: { type: Date }
}, { timestamps: true });

userSchema.index({ organizationId: 1, role: 1 });
export const User = model("User", userSchema);
