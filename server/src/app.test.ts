import { afterAll, describe, expect, it } from "vitest";
import { app } from "./app.js";
import { createServer } from "node:http";

describe("API foundation", () => {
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
});
