import dotenv from "dotenv";
import { fileURLToPath } from "node:url";
import { dirname, isAbsolute, join, resolve } from "node:path";

// Load apps/server/.env once, relative to this file (works under tsx + vitest).
const here = dirname(fileURLToPath(import.meta.url)); // apps/server/src/config
const serverRoot = join(here, "..", "..");            // apps/server
dotenv.config({ path: join(serverRoot, ".env") });

/**
 * Turn a relative SQLite URL (file:./prisma/dev.db) into an absolute one.
 * Relative paths in .env are relative to apps/server/. Without this, the Prisma
 * client resolves them from inside node_modules and can't find the database
 * (SQLite error code 14), while the CLI resolves them differently.
 */
export function resolveSqliteUrl(url: string): string {
  if (!url.startsWith("file:")) return url;
  const p = url.slice("file:".length);
  if (isAbsolute(p)) return url;
  return "file:" + resolve(serverRoot, p).replace(/\\/g, "/");
}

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
    databaseUrl: resolveSqliteUrl(process.env.DATABASE_URL ?? "file:./prisma/dev.db"),
    simStartUtc: process.env.SIM_START_UTC ?? "2026-01-05T08:00:00Z",
    simRngSeed: Number(process.env.SIM_RNG_SEED ?? 42),
  };
}