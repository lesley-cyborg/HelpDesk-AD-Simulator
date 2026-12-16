// Drop everything, re-apply migrations, leave an EMPTY schema (seed separately).
// Uses the server's Prisma CLI + apps/server/.env. Deterministic, no Date/random.
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const serverDir = join(here, "..", "apps", "server");
const serverRequire = createRequire(join(serverDir, "package.json"));
serverRequire("dotenv").config({ path: join(serverDir, ".env") });

// Resolve the Prisma CLI from its declared bin. require.resolve("prisma") points
// at the types entry (build/types.js), NOT the CLI — read package.json#bin instead.
const prismaPkgPath = join(serverDir, "node_modules", "prisma", "package.json");
const prismaPkg = JSON.parse(readFileSync(prismaPkgPath, "utf8"));
const binRel = typeof prismaPkg.bin === "string" ? prismaPkg.bin : prismaPkg.bin.prisma;
const prismaCli = join(dirname(prismaPkgPath), binRel);

const r = spawnSync(
  process.execPath,
  [prismaCli, "migrate", "reset", "--force", "--skip-seed"],
  { cwd: serverDir, stdio: "inherit", env: process.env },
);
process.exit(r.status ?? 1);