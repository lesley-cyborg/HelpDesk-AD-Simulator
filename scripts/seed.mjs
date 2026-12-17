// Idempotent P1a seed: OU hierarchy + built-in containers + built-in accounts +
// built-in groups. Re-running upserts with no duplicates. Deterministic: GUIDs
// are derived from each object's id, SIDs from the fixed domain SID + RID.
// No Date/random here.
import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { dirname, join, isAbsolute, resolve } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const serverDir = join(here, "..", "apps", "server");
const serverRequire = createRequire(join(serverDir, "package.json"));

// Load apps/server/.env (DATABASE_URL) and resolve deps from the server package.
serverRequire("dotenv").config({ path: join(serverDir, ".env") });
const { PrismaClient } = serverRequire("@prisma/client");

// Same rule as apps/server/src/config/index.ts (resolveSqliteUrl) and
// scripts/reset-db.mjs: relative file: URLs in .env are relative to apps/server/.
// Keep these three in sync.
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

// Stable GUID per object: same id -> same GUID, regardless of seed order.
// (UUIDv5-style layout, derived with SHA-1 from the domain + object id.)
function makeGuid(id = "") {
  const hex = createHash("sha1").update(`${DOMAIN_ID}:${id}`).digest("hex").slice(0, 32);
  const variant = ((parseInt(hex[16], 16) & 0x3) | 0x8).toString(16);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-${variant}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

function makeSid(rid) {
  return `${DOMAIN_SID}-${rid}`;
}

// objectGUID is immutable in AD. Set it on create only; never overwrite identity
// fields (id, GUID, SID) on re-runs.
async function upsertObject(data) {
  const id = data.id;
  const create = { ...data, objectGUID: makeGuid(id) };

  const update = { ...data };
  delete update.id;
  delete update.objectGUID;
  delete update.objectSid;

  await prisma.directoryObject.upsert({
    where: { id },
    update,
    create,
  });
}

async function main() {
  // ---- Forest / Tree / Domain -------------------------------------------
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
      functionalLevel: "Windows2016",
    },
  });

  // ---- Domain root (the domain itself as the top container) -------------
  const domainRootId = "obj-domain-root";
  await upsertObject({
    id: domainRootId,
    objectClass: "domain",
    cn: "novatide.local",
    domainId: DOMAIN_ID,
    parentId: null,
  });

  // ---- Default containers (CN=Users, CN=Computers, CN=Builtin) ----------
  // These are containers, not OUs: GPOs cannot link to them (enforced in P2a).
  const containers = [
    { id: "obj-cn-users", cn: "Users" },
    { id: "obj-cn-computers", cn: "Computers" },
    { id: "obj-cn-builtin", cn: "Builtin" },
  ];
  for (const c of containers) {
    await upsertObject({
      ...c,
      objectClass: "container",
      domainId: DOMAIN_ID,
      parentId: domainRootId,
    });
  }

  // ---- Top-level OUs ----------------------------------------------------
  const topOUs = [
    { id: "ou-admin", cn: "Admin" },
    { id: "ou-novatide", cn: "Novatide" },
    { id: "ou-workstations", cn: "Workstations" },
    { id: "ou-service-accounts", cn: "ServiceAccounts" },
    { id: "ou-shared-accounts", cn: "SharedAccounts" },
    { id: "ou-groups", cn: "Groups" },
  ];
  for (const ou of topOUs) {
    await upsertObject({
      ...ou,
      objectClass: "ou",
      domainId: DOMAIN_ID,
      parentId: domainRootId,
    });
  }

  // Domain Controllers OU (special: holds DC computer accounts).
  await upsertObject({
    id: "ou-domain-controllers",
    objectClass: "ou",
    cn: "Domain Controllers",
    domainId: DOMAIN_ID,
    parentId: domainRootId,
    protectFromDeletion: true,
  });

  // ---- Admin OU sub-OUs (tiered administration model) -------------------
  const adminTiers = [
    { id: "ou-admin-tier0", cn: "Tier0" },
    { id: "ou-admin-tier1", cn: "Tier1" },
    { id: "ou-admin-tier2", cn: "Tier2" },
  ];
  for (const ou of adminTiers) {
    await upsertObject({
      ...ou,
      objectClass: "ou",
      domainId: DOMAIN_ID,
      parentId: "ou-admin",
    });
  }

  // ---- Novatide OU: Employees (department OUs) + Servers ----------------
  await upsertObject({
    id: "ou-employees",
    objectClass: "ou",
    cn: "Employees",
    domainId: DOMAIN_ID,
    parentId: "ou-novatide",
  });
  const departments = [
    "Finance",
    "HumanResources",
    "IT",
    "Sales",
    "CustomerService",
    "Warehouse",
    "Fleet",
    "Operations",
  ];
  for (const dept of departments) {
    await upsertObject({
      id: `ou-${dept.toLowerCase()}`,
      objectClass: "ou",
      cn: dept,
      domainId: DOMAIN_ID,
      parentId: "ou-employees",
    });
  }
  await upsertObject({
    id: "ou-servers",
    objectClass: "ou",
    cn: "Servers",
    domainId: DOMAIN_ID,
    parentId: "ou-novatide",
  });

  // ---- Groups OU sub-OUs (security vs distribution) ---------------------
  await upsertObject({
    id: "ou-groups-security",
    objectClass: "ou",
    cn: "Security",
    domainId: DOMAIN_ID,
    parentId: "ou-groups",
  });
  await upsertObject({
    id: "ou-groups-distribution",
    objectClass: "ou",
    cn: "Distribution",
    domainId: DOMAIN_ID,
    parentId: "ou-groups",
  });

  // ---- Built-in accounts (Administrator, Guest, krbtgt) -----------------
  // pwdLastSet stays at the schema default (0 = "must change at next logon") until
  // P1b adds password hashes; P1b then sets it from the virtual clock start time.
  await upsertObject({
    id: "user-administrator",
    objectSid: makeSid(500),
    objectClass: "user",
    cn: "Administrator",
    sAMAccountName: "Administrator",
    userPrincipalName: "Administrator@novatide.local",
    displayName: "Administrator",
    userAccountControl: 66048, // NORMAL_ACCOUNT | DONT_EXPIRE_PASSWORD (512 | 65536)
    primaryGroupId: 513,
    domainId: DOMAIN_ID,
    parentId: "obj-cn-users",
    protectFromDeletion: true,
  });

  await upsertObject({
    id: "user-guest",
    objectSid: makeSid(501),
    objectClass: "user",
    cn: "Guest",
    sAMAccountName: "Guest",
    userPrincipalName: "Guest@novatide.local",
    displayName: "Guest",
    // NORMAL_ACCOUNT | PASSWD_NOTREQD | DONT_EXPIRE_PASSWORD | ACCOUNTDISABLE
    // (512 | 32 | 65536 | 2 = 66082) [VERIFY against a real DC]
    userAccountControl: 66082,
    primaryGroupId: 514,
    domainId: DOMAIN_ID,
    parentId: "obj-cn-users",
  });

  await upsertObject({
    id: "user-krbtgt",
    objectSid: makeSid(502),
    objectClass: "user",
    cn: "krbtgt",
    sAMAccountName: "krbtgt",
    userPrincipalName: "krbtgt@novatide.local",
    displayName: "krbtgt",
    userAccountControl: 66050, // NORMAL_ACCOUNT | DONT_EXPIRE_PASSWORD | ACCOUNTDISABLE (512 | 65536 | 2)
    primaryGroupId: 513,
    domainId: DOMAIN_ID,
    parentId: "obj-cn-users",
    description: "Key Distribution Center service account",
  });

  // ---- Built-in groups --------------------------------------------------
  // groupType bit values: 0x80000000 security | 2 global | 4 domain local | 8 universal
  //   global security        = -2147483646
  //   domain local security  = -2147483644
  //   universal security     = -2147483640
  // The domain controller groups live in CN=Users in real AD, not in the
  // Domain Controllers OU [VERIFY]. Builtin-domain groups (Administrators,
  // Account/Backup/Server/Print Operators) use fixed S-1-5-32-* SIDs and are
  // seeded in a later part, not here.
  const GLOBAL_SEC = -2147483646;
  const LOCAL_SEC = -2147483644;
  const UNIVERSAL_SEC = -2147483640;
  const groups = [
    { rid: 512, cn: "Domain Admins", description: "Designated administrators of the domain", groupType: GLOBAL_SEC },
    { rid: 513, cn: "Domain Users", description: "All domain users", groupType: GLOBAL_SEC },
    { rid: 514, cn: "Domain Guests", description: "All domain guests", groupType: GLOBAL_SEC },
    { rid: 515, cn: "Domain Computers", description: "All workstations and servers joined to the domain", groupType: GLOBAL_SEC },
    { rid: 516, cn: "Domain Controllers", description: "All domain controllers in the domain", groupType: GLOBAL_SEC },
    { rid: 517, cn: "Cert Publishers", description: "Members of this group are permitted to publish certificates to the directory", groupType: LOCAL_SEC },
    { rid: 518, cn: "Schema Admins", description: "Designated administrators of the schema", groupType: UNIVERSAL_SEC },
    { rid: 519, cn: "Enterprise Admins", description: "Designated administrators of the enterprise", groupType: UNIVERSAL_SEC },
    { rid: 520, cn: "Group Policy Creator Owners", description: "Members in this group can modify group policy for the domain", groupType: GLOBAL_SEC },
    { rid: 521, cn: "Read-only Domain Controllers", description: "Members of this group are Read-Only Domain Controllers in the domain", groupType: GLOBAL_SEC },
    { rid: 522, cn: "Cloneable Domain Controllers", description: "Members of this group that are domain controllers may be cloned", groupType: GLOBAL_SEC },
    { rid: 525, cn: "Protected Users", description: "Members of this group are afforded additional protections against authentication security threats", groupType: GLOBAL_SEC },
  ];
  for (const g of groups) {
    await upsertObject({
      id: `group-${g.rid}`,
      objectSid: makeSid(g.rid),
      objectClass: "group",
      cn: g.cn,
      sAMAccountName: g.cn,
      displayName: g.cn,
      description: g.description,
      groupType: g.groupType,
      domainId: DOMAIN_ID,
      parentId: "obj-cn-users",
    });
  }

  // ---- SimState ---------------------------------------------------------
  await prisma.simState.upsert({
    where: { id: 1 },
    update: {},
    create: { id: 1, clockOffsetMs: 0, rngSeed: 42 },
  });

  const counts = {
    forests: await prisma.forest.count(),
    trees: await prisma.tree.count(),
    domains: await prisma.domain.count(),
    objects: await prisma.directoryObject.count(),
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