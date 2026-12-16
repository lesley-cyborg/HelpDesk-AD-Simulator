import dotenv from "dotenv";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

// Load apps/server/.env once, relative to this file (works under tsx + vitest).
const here = dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: join(here, "..", "..", ".env") });

export interface ServerConfig {
  host: string;
  port: number;
  databaseUrl: string;
  simStartUtc: string;
  simRngSeed: number;
}

export function loadConfig(): ServerConfig {
  return {
    host: process.env.HOST ?? "127.0.0.1",
    port: Number(process.env.PORT ?? 3001),
    databaseUrl: process.env.DATABASE_URL ?? "file:./dev.db",
    simStartUtc: process.env.SIM_START_UTC ?? "2026-01-05T08:00:00Z",
    simRngSeed: Number(process.env.SIM_RNG_SEED ?? 42),
  };
}