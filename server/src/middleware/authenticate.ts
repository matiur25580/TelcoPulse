import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { env } from "../config/env.js";
import { User } from "../models/User.js";
import type { AuthContext, UserRole } from "../types/auth.js";
import { asyncHandler } from "../utils/asyncHandler.js";

interface TokenPayload {
  organizationId: string;
  role: UserRole;
}

export const authenticate = asyncHandler(async (request: Request, response: Response, next: NextFunction) => {
  const header = request.header("authorization");
  const token = header?.startsWith("Bearer ") ? header.slice(7) : undefined;
  if (!token) {
    response.status(401).json({ error: { code: "UNAUTHENTICATED", message: "A bearer access token is required" } });
    return;
  }

  let decoded: jwt.JwtPayload & TokenPayload;
  try {
    decoded = jwt.verify(token, env.JWT_SECRET, { issuer: "telcopulse-api", audience: "telcopulse-web" }) as jwt.JwtPayload & TokenPayload;
    if (!decoded.sub || !decoded.organizationId) throw new Error("Invalid token claims");
  } catch {
    response.status(401).json({ error: { code: "INVALID_TOKEN", message: "The access token is invalid or expired" } });
    return;
  }

  try {
    const user = await User.findOne({
      _id: decoded.sub,
      organizationId: decoded.organizationId,
      active: true
    }).select("_id organizationId role");
    if (!user) {
      response.status(401).json({ error: { code: "SESSION_INVALID", message: "The account is unavailable" } });
      return;
    }

    request.auth = {
      userId: user._id.toString(),
      organizationId: user.organizationId.toString(),
      role: user.role as UserRole
    } satisfies AuthContext;
    next();
  } catch (error) {
    next(error);
  }
});

export function allowRoles(...roles: UserRole[]) {
  return (request: Request, response: Response, next: NextFunction): void => {
    if (!request.auth || !roles.includes(request.auth.role)) {
      response.status(403).json({ error: { code: "FORBIDDEN", message: "You do not have permission to perform this action" } });
      return;
    }
    next();
  };
}
