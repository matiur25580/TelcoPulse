import mongoose from "mongoose";
import { app } from "./app.js";
import { env } from "./config/env.js";

async function bootstrap(): Promise<void> {
  await mongoose.connect(env.MONGODB_URI);
  const server = app.listen(env.PORT, () => {
    console.info(`TelcoPulse API listening on port ${env.PORT}`);
  });

  const shutdown = async (signal: string) => {
    console.info(`${signal} received; shutting down`);
    server.close(async () => {
      await mongoose.disconnect();
      process.exit(0);
    });
  };

  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
}

bootstrap().catch((error: unknown) => {
  console.error("API startup failed", error);
  process.exit(1);
});
