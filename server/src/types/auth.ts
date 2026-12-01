import type { Request } from "express";

export type UserRole = "owner" | "admin" | "operator" | "viewer";

export interface AuthContext {
  userId: string;
  organizationId: string;
  role: UserRole;
}

declare global {
  namespace Express {
    interface Request {
      auth?: AuthContext;
    }
  }
}

export type AuthenticatedRequest = Request & { auth: AuthContext };
