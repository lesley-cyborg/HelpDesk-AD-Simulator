// Idempotent P0 seed: forest / tree / domain root + SimState. Re-running upserts
// with no duplicates. (The ~150 employees + built-ins are seeded in P1a.)
// Deterministic: fixed IDs + fixed lab domain SID; no Date/random here.
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { dirname, join, isAbsolute, resolve } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const serverDir = join(here, "..", "apps", "server");
const serverRequire = createRequire(join(serverDir, "package.json"));

// Load apps/server/.env (DATABASE_URL) and resolve deps from the server package.
serverRequire("dotenv").config({ path: join(serverDir, ".env") });
const { PrismaClient } = serverRequire("@prisma/client");

// Same rule as apps/server/src/config/index.ts (resolveSqliteUrl): relative
// file: URLs in .env are relative to apps/server/. Keep these two in sync.
function resolveSqliteUrl(url) {
  if (!url.startsWith("file:")) return url;
  const p = url.slice("file:".length);
  if (isAbsolute(p)) return url;
  return "file:" + resolve(serverDir, p).replace(/\\/g, "/");
}

const databaseUrl = resolveSqliteUrl(process.env.DATABASE_URL ?? "file:./prisma/dev.db");
console.log("Seeding:", databaseUrl);
const prisma = new PrismaClient({ datasources: { db: { url: databaseUrl } } });

const FOREST_ID = "forest-novatide";
const TREE_ID = "tree-novatide";
const DOMAIN_ID = "domain-novatide";
// Fixed lab domain SID [ASSUMPTION]. Real AD uses random subauthorities; ours is
// stable so object SIDs (domain SID + RID) reproduce. See docs/FIDELITY.md.
const DOMAIN_SID = "S-1-5-21-3623811015-3361044348-30300820";

async function main() {
  await prisma.forest.upsert({
    where: { id: FOREST_ID },
    update: {},
    create: { id: FOREST_ID, name: "novatide.local" },
  });
  await prisma.tree.upsert({
    where: { id: TREE_ID },
    update: {},
    create: { id: TREE_ID, forestId: FOREST_ID, name: "novatide.local" },
  });
  await prisma.domain.upsert({
    where: { id: DOMAIN_ID },
    update: {},
    create: {
      id: DOMAIN_ID,
      treeId: TREE_ID,
      dnsName: "novatide.local",
      netbiosName: "NOVATIDE",
      domainSid: DOMAIN_SID,
      functionalLevel: "Windows2022",
    },
  });
  await prisma.simState.upsert({
    where: { id: 1 },
    update: {},
    create: { id: 1, clockOffsetMs: 0, rngSeed: 42 },
  });

  const counts = {
    forests: await prisma.forest.count(),
    trees: await prisma.tree.count(),
    domains: await prisma.domain.count(),
    simState: await prisma.simState.count(),
  };
  console.log("Seed complete (idempotent):", counts);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());