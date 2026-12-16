import fp from "fastify-plugin";
import { PrismaClient } from "@prisma/client";
import { createClock, type Clock } from "@hds/core/clock";
import { createRng, type Rng } from "@hds/core/rng";
import { loadConfig } from "../config/index.js";

declare module "fastify" {
  interface FastifyInstance {
    prisma: PrismaClient;
    clock: Clock;
    rng: Rng;
    /** Fast-forward the virtual clock and persist the offset (UI/tests, P1b). */
    fastForward(ms: number): Promise<void>;
  }
}

// Owns the Prisma handle + the ONE virtual clock + ONE seeded RNG. The clock
// offset is restored from SimState so fast-forward survives restarts.
export const clockPlugin = fp(async (app) => {
  const config = loadConfig();
  const prisma = new PrismaClient({ datasources: { db: { url: config.databaseUrl } } });
  const state = await prisma.simState.findUnique({ where: { id: 1 } });

  const clock = createClock({
    startUtc: config.simStartUtc,
    offsetMs: state?.clockOffsetMs ?? 0,
  });
  const rng = createRng({ seed: state?.rngSeed ?? config.simRngSeed });

  app.decorate("prisma", prisma);
  app.decorate("clock", clock);
  app.decorate("rng", rng);
  app.decorate("fastForward", async (ms: number) => {
    clock.advance(ms);
    await prisma.simState.upsert({
      where: { id: 1 },
      update: { clockOffsetMs: clock.offsetMs() },
      create: { id: 1, clockOffsetMs: clock.offsetMs(), rngSeed: config.simRngSeed },
    });
  });

  app.addHook("onClose", async () => {
    await prisma.$disconnect();
  });
});