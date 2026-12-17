// Drop everything, re-apply migrations, leave an EMPTY schema (seed separately).
// Uses the server's Prisma CLI + apps/server/.env. Deterministic, no Date/random.
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join, isAbsolute, resolve } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const serverDir = join(here, "..", "apps", "server");
const serverRequire = createRequire(join(serverDir, "package.json"));
serverRequire("dotenv").config({ path: join(serverDir, ".env") });

// Same rule as apps/server/src/config/index.ts (resolveSqliteUrl) and
// scripts/seed.mjs: relative file: URLs in .env are relative to apps/server/.
// Keep these three in sync.
function resolveSqliteUrl(url) {
  if (!url.startsWith("file:")) return url;
  const p = url.slice("file:".length);
  if (isAbsolute(p)) return url;
  return "file:" + resolve(serverDir, p).replace(/\\/g, "/");
}

const databaseUrl = resolveSqliteUrl(process.env.DATABASE_URL ?? "file:./prisma/dev.db");
console.log("Resetting:", databaseUrl);

// Resolve the Prisma CLI from its declared bin. require.resolve("prisma") points
// at the types entry (build/types.js), NOT the CLI — read package.json#bin instead.
const prismaPkgPath = join(serverDir, "node_modules", "prisma", "package.json");
const prismaPkg = JSON.parse(readFileSync(prismaPkgPath, "utf8"));
const binRel = typeof prismaPkg.bin === "string" ? prismaPkg.bin : prismaPkg.bin.prisma;
const prismaCli = join(dirname(prismaPkgPath), binRel);

const r = spawnSync(
  process.execPath,
  [prismaCli, "migrate", "reset", "--force", "--skip-seed"],
  // An env var that is already set wins over .env, so the CLI uses our absolute URL.
  { cwd: serverDir, stdio: "inherit", env: { ...process.env, DATABASE_URL: databaseUrl } },
);
process.exit(r.status ?? 1);