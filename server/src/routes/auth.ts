import { Router } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { z } from "zod";
import { env } from "../config/env.js";
import { Organization } from "../models/Organization.js";
import { User } from "../models/User.js";
import { recordAudit } from "../services/audit.js";
import { authenticate } from "../middleware/authenticate.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { slugify } from "../utils/identifiers.js";

export const authRouter = Router();

const registerSchema = z.object({
  organizationName: z.string().trim().min(2).max(120),
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(254),
  password: z.string().min(12).max(128)
});

const loginSchema = z.object({
  email: z.string().trim().email().max(254),
  password: z.string().min(1).max(128)
});

function issueAccessToken(user: { _id: { toString(): string }; organizationId: { toString(): string }; role: string }): string {
  return jwt.sign(
    { organizationId: user.organizationId.toString(), role: user.role },
    env.JWT_SECRET,
    { subject: user._id.toString(), expiresIn: "8h", issuer: "telcopulse-api", audience: "telcopulse-web" }
  );
}

authRouter.post("/register", asyncHandler(async (request, response) => {
  const parsed = registerSchema.safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({ error: { code: "VALIDATION_ERROR", details: parsed.error.flatten() } });
    return;
  }

  const email = parsed.data.email.toLowerCase();
  if (await User.exists({ email })) {
    response.status(409).json({ error: { code: "EMAIL_IN_USE", message: "An account already uses this email" } });
    return;
  }

  const baseSlug = slugify(parsed.data.organizationName) || "organization";
  const slug = `${baseSlug}-${Date.now().toString(36)}`;
  const organization = await Organization.create({ name: parsed.data.organizationName, slug });
  try {
    const passwordHash = await bcrypt.hash(parsed.data.password, 12);
    const user = await User.create({
      organizationId: organization._id,
      name: parsed.data.name,
      email,
      passwordHash,
      role: "owner"
    });
    await recordAudit({
      organizationId: organization._id.toString(),
      actorId: user._id.toString(),
      action: "organization.created",
      entityType: "Organization",
      entityId: organization._id
    });
    response.status(201).json({
      accessToken: issueAccessToken(user),
      tokenType: "Bearer",
      expiresIn: 28800,
      user: { id: user._id, name: user.name, email: user.email, role: user.role },
      organization: { id: organization._id, name: organization.name, slug: organization.slug }
    });
  } catch (error) {
    await Organization.deleteOne({ _id: organization._id });
    throw error;
  }
}));

authRouter.post("/login", asyncHandler(async (request, response) => {
  const parsed = loginSchema.safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({ error: { code: "VALIDATION_ERROR", details: parsed.error.flatten() } });
    return;
  }
  const user = await User.findOne({ email: parsed.data.email.toLowerCase(), active: true }).select("+passwordHash");
  if (!user || !(await bcrypt.compare(parsed.data.password, user.passwordHash))) {
    response.status(401).json({ error: { code: "INVALID_CREDENTIALS", message: "Email or password is incorrect" } });
    return;
  }
  user.lastLoginAt = new Date();
  await user.save();
  const organization = await Organization.findById(user.organizationId).select("name slug");
  response.json({
    accessToken: issueAccessToken(user),
    tokenType: "Bearer",
    expiresIn: 28800,
    user: { id: user._id, name: user.name, email: user.email, role: user.role },
    organization: { id: user.organizationId, name: organization?.name, slug: organization?.slug }
  });
}));

authRouter.get("/me", authenticate, asyncHandler(async (request, response) => {
  const user = await User.findById(request.auth!.userId).select("name email role organizationId");
  if (!user) {
    response.status(404).json({ error: { code: "USER_NOT_FOUND", message: "User not found" } });
    return;
  }
  const organization = await Organization.findById(request.auth!.organizationId).select("name slug");
  response.json({ user, organization });
}));
