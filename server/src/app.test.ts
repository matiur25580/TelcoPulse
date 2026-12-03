import { afterAll, describe, expect, it } from "vitest";
import { app } from "./app.js";
import { createServer } from "node:http";

describe("API foundation and access boundaries", () => {
  const server = createServer(app);
  const address = "http://127.0.0.1:4179";

  afterAll(() => server.close());

  it("exposes a versioned health endpoint", async () => {
    await new Promise<void>((resolve) => server.listen(4179, resolve));
    const response = await fetch(`${address}/api/v1/health`);
    expect(response.status).toBe(200);
    const body = await response.json() as { status: string; service: string };
    expect(body.status).toBe("ok");
    expect(body.service).toBe("telcopulse-api");
  });

  it("rejects access to tenant data without authentication", async () => {
    const response = await fetch(`${address}/api/v1/assets`);
    expect(response.status).toBe(401);
    const body = await response.json() as { error: { code: string } };
    expect(body.error.code).toBe("UNAUTHENTICATED");
  });
  it("rejects restoration review access without authentication", async () => {
    const response = await fetch(`${address}/api/v1/restoration-reviews`);
    expect(response.status).toBe(401);
    const body = await response.json() as { error: { code: string } };
    expect(body.error.code).toBe("UNAUTHENTICATED");
  });

});
