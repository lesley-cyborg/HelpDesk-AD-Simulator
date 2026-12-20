import fp from "fastify-plugin";
import { createClock, type Clock } from "@hds/core/clock";
import { createRng, type Rng } from "@hds/core/rng";
import { loadConfig } from "../config/index.js";

export const MAX_PERSISTED_CLOCK_OFFSET_MS = 2_147_483_647;

declare module "fastify" {
  interface FastifyInstance {
    clock: Clock;
    rng: Rng;
    /** Fast-forward the virtual clock and persist the offset (UI/tests, P1b). */
    fastForward(ms: number): Promise<void>;
  }
}

// Owns the ONE virtual clock + ONE seeded RNG. The clock offset is restored from
// SimState so fast-forward survives restarts. Uses the shared client from the db plugin.
export const clockPlugin = fp(
  async (app) => {
    const config = loadConfig();
    const prisma = app.prisma;
    const state = await prisma.simState.findUnique({ where: { id: 1 } });

    const clock = createClock({
      startUtc: config.simStartUtc,
      offsetMs: state?.clockOffsetMs ?? 0,
    });
    const rng = createRng({ seed: state?.rngSeed ?? config.simRngSeed });

    app.decorate("clock", clock);
    app.decorate("rng", rng);
    let fastForwardQueue: Promise<void> = Promise.resolve();
    app.decorate("fastForward", (ms: number) => {
      const operation = fastForwardQueue.then(async () => {
        const currentOffset = clock.offsetMs();
        if (
          !Number.isSafeInteger(ms) ||
          ms < 0 ||
          ms > MAX_PERSISTED_CLOCK_OFFSET_MS - currentOffset
        ) {
          throw Object.assign(
            new Error("Fast-forward exceeds the supported persisted clock offset"),
            { statusCode: 400, code: "INVALID_FAST_FORWARD" },
          );
        }
        const nextOffset = currentOffset + ms;
        await prisma.simState.upsert({
          where: { id: 1 },
          update: { clockOffsetMs: nextOffset },
          create: { id: 1, clockOffsetMs: nextOffset, rngSeed: config.simRngSeed },
        });
        clock.advance(ms);
      });
      fastForwardQueue = operation.then(
        () => undefined,
        () => undefined,
      );
      return operation;
    });
  },
  { name: "clock", dependencies: ["db"] },
);