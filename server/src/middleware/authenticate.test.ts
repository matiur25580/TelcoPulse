import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Request, Response, NextFunction } from "express";

const mocks = vi.hoisted(() => ({ verify: vi.fn(), findOne: vi.fn() }));
vi.mock("jsonwebtoken", () => ({ default: { verify: mocks.verify } }));
vi.mock("../src/config/env.js", () => ({ env: { JWT_SECRET: "test-secret" } }));
vi.mock("../src/models/User.js", () => ({ User: { findOne: mocks.findOne } }));

import { authenticate } from "../src/middleware/authenticate.js";

function context() {
  return {
    request: {
      header: vi.fn().mockReturnValue("Bearer valid-token"),
    } as unknown as Request,
    response: {
      status: vi.fn().mockReturnThis(),
      json: vi.fn(),
    } as unknown as Response,
    next: vi.fn() as unknown as NextFunction,
  };
}

describe("authenticate infrastructure error handling", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verify.mockReturnValue({
      sub: "507f1f77bcf86cd799439011",
      organizationId: "507f1f77bcf86cd799439012",
      role: "owner",
    });
    mocks.findOne.mockReturnValue({
      select: vi.fn().mockResolvedValue({
        _id: { toString: () => "507f1f77bcf86cd799439011" },
        organizationId: { toString: () => "507f1f77bcf86cd799439012" },
        role: "owner",
      }),
    });
  });

  afterEach(() => vi.restoreAllMocks());

  it("returns 401 for invalid token verification", async () => {
    mocks.verify.mockImplementation(() => { throw new Error("invalid signature"); });
    const { request, response, next } = context();

    authenticate(request, response, next);
    await new Promise(resolve => setImmediate(resolve));

    expect(response.status).toHaveBeenCalledWith(401);
    expect(next).not.toHaveBeenCalled();
  });

  it("forwards database failures instead of misreporting an invalid token", async () => {
    const databaseError = new Error("MongoDB unavailable");
    mocks.findOne.mockReturnValue({ select: vi.fn().mockRejectedValue(databaseError) });
    const { request, response, next } = context();

    authenticate(request, response, next);
    await new Promise(resolve => setImmediate(resolve));

    expect(next).toHaveBeenCalledWith(databaseError);
    expect(response.status).not.toHaveBeenCalled();
    expect(response.json).not.toHaveBeenCalled();
  });
});
