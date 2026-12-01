import { Router } from "express";
import bcrypt from "bcryptjs";
import { Types } from "mongoose";
import { z } from "zod";
import { User } from "../models/User.js";
import { recordAudit } from "../services/audit.js";
import { authenticate, allowRoles } from "../middleware/authenticate.js";
import { asyncHandler } from "../utils/asyncHandler.js";

export const usersRouter = Router();
usersRouter.use(authenticate);

usersRouter.get("/", allowRoles("owner", "admin"), asyncHandler(async (request, response) => {
  const members = await User.find({ organizationId: request.auth!.organizationId })
    .select("name email role active lastLoginAt createdAt").sort({ createdAt: 1 }).lean();
  response.json({ items: members });
}));

usersRouter.post("/", allowRoles("owner", "admin"), asyncHandler(async (request, response) => {
  const parsed = z.object({
    name: z.string().trim().min(2).max(120),
    email: z.string().trim().email().max(254),
    password: z.string().min(12).max(128),
    role: z.enum(["admin", "operator", "viewer"]).default("operator")
  }).safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({ error: { code: "VALIDATION_ERROR", details: parsed.error.flatten() } });
    return;
  }
  const email = parsed.data.email.toLowerCase();
  if (await User.exists({ email })) {
    response.status(409).json({ error: { code: "EMAIL_IN_USE", message: "An account already uses this email" } });
    return;
  }
  const passwordHash = await bcrypt.hash(parsed.data.password, 12);
  const member = await User.create({
    organizationId: request.auth!.organizationId,
    name: parsed.data.name,
    email,
    passwordHash,
    role: parsed.data.role
  });
  await recordAudit({
    organizationId: request.auth!.organizationId,
    actorId: request.auth!.userId,
    action: "organization.member_added",
    entityType: "User",
    entityId: member._id,
    metadata: { role: member.role }
  });
  response.status(201).json({ item: { id: member._id, name: member.name, email: member.email, role: member.role } });
}));

usersRouter.patch("/:id/role", allowRoles("owner", "admin"), asyncHandler(async (request, response) => {
  if (!Types.ObjectId.isValid(String(request.params.id))) {
    response.status(400).json({ error: { code: "INVALID_ID", message: "Member id is invalid" } });
    return;
  }
  const parsed = z.object({ role: z.enum(["admin", "operator", "viewer"]), active: z.boolean().optional() }).safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({ error: { code: "VALIDATION_ERROR", details: parsed.error.flatten() } });
    return;
  }
  const member = await User.findOne({ _id: String(request.params.id), organizationId: request.auth!.organizationId });
  if (!member || member.role === "owner") {
    response.status(404).json({ error: { code: "MEMBER_NOT_FOUND", message: "Member not found" } });
    return;
  }
  if (request.auth!.role !== "owner" && parsed.data.role === "admin") {
    response.status(403).json({ error: { code: "ROLE_ESCALATION_DENIED", message: "Only an owner can assign the admin role" } });
    return;
  }
  member.role = parsed.data.role;
  if (parsed.data.active !== undefined) member.active = parsed.data.active;
  await member.save();
  await recordAudit({
    organizationId: request.auth!.organizationId,
    actorId: request.auth!.userId,
    action: "organization.member_updated",
    entityType: "User",
    entityId: member._id,
    metadata: { role: member.role, active: member.active }
  });
  response.json({ item: { id: member._id, name: member.name, email: member.email, role: member.role, active: member.active } });
}));
