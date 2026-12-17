import fp from "fastify-plugin";
import { PrismaClient } from "@prisma/client";
import { loadConfig } from "../config/index.js";

declare module "fastify" {
  interface FastifyInstance {
    prisma: PrismaClient;
  }
}

// Owns the ONE PrismaClient for the whole server. Every other plugin and module
// uses app.prisma and never calls `new PrismaClient()` itself.
export const dbPlugin = fp(
  async (app) => {
    const config = loadConfig();
    const prisma = new PrismaClient({ datasources: { db: { url: config.databaseUrl } } });

    await prisma.$connect(); // fail fast at startup, not on the first request

    app.decorate("prisma", prisma);

    app.addHook("onClose", async () => {
      await prisma.$disconnect();
    });
  },
  { name: "db" },
);