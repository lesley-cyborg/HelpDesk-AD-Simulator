// Idempotent P1a seed: forest / tree / domain + OU hierarchy + built-in
// containers/accounts/groups + 150 employees across 8 departments.
// Re-running upserts with no duplicates. Deterministic: GUIDs are derived from
// each object's id, SIDs from the fixed domain SID + RID, employee names from
// their index. No Date/random here.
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


// Seeded accounts are created WITH a password, so pwdLastSet must be a real
// FILETIME (0 is reserved for "must change at next logon"). Lab clock start from
// .env — deterministic, no wall-clock reads.
const SIM_START_UTC = process.env.SIM_START_UTC ?? "2026-01-05T08:00:00Z";
const FILETIME_EPOCH_OFFSET = 116_444_736_000_000_000n;
const SEED_PWD_LAST_SET = BigInt(Date.parse(SIM_START_UTC)) * 10_000n + FILETIME_EPOCH_OFFSET;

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


  // Credential state is set at creation only; re-seeding must not clobber a
  // pending "must change" flag or a rotated password time.
  delete update.pwdLastSet;

  await prisma.directoryObject.upsert({
    where: { id },
    update,
    create,
  });
}

// ---- Employee generation --------------------------------------------------
// 26 first names x 26 last names = 676 unique pairs. Index i (< 676) is scattered
// with a multiplier coprime to 676 (7919 is prime, not 2 or 13), which is a
// bijection on 0..675, then mapped to a (first, last) pair. Every employee gets a
// unique name, so sAMAccountName / UPN / CN-per-parent never collide, and the
// result is identical on every run. Random draws would collide: 150 picks from 676
// pairs repeats a name almost every time (birthday problem).
const FIRST_NAMES = ["Alice", "Bob", "Carol", "David", "Eve", "Frank", "Grace", "Henry", "Ivy", "Jack", "Karen", "Leo", "Mia", "Nathan", "Olivia", "Paul", "Quinn", "Rachel", "Sam", "Tina", "Uma", "Victor", "Wendy", "Xander", "Yara", "Zach"];
const LAST_NAMES = ["Adams", "Brown", "Clark", "Davis", "Evans", "Foster", "Garcia", "Harris", "Irwin", "Jones", "Kim", "Lee", "Miller", "Nelson", "Owen", "Patel", "Reed", "Smith", "Taylor", "Upton", "Vance", "Walsh", "Xu", "Young", "Zhang", "Zimmer"];

const NAME_SPACE = FIRST_NAMES.length * LAST_NAMES.length; // 676

function employeeName(i) {
  if (i >= NAME_SPACE) throw new Error(`Name pool exhausted at employee ${i}`);
  const n = (i * 7919) % NAME_SPACE;
  const f = n % FIRST_NAMES.length;
  const l = (Math.floor(n / FIRST_NAMES.length) + f) % LAST_NAMES.length;
  return { first: FIRST_NAMES[f], last: LAST_NAMES[l] };
}

// cn = OU name (and OU id suffix); display = value of the "department" attribute.
// Headcounts sum to 150.
const DEPARTMENTS = [
  { cn: "Finance", display: "Finance", count: 10 },
  { cn: "HumanResources", display: "Human Resources", count: 10 },
  { cn: "IT", display: "IT", count: 12 },
  { cn: "Sales", display: "Sales", count: 22 },
  { cn: "CustomerService", display: "Customer Service", count: 18 },
  { cn: "Warehouse", display: "Warehouse", count: 38 },
  { cn: "Fleet", display: "Fleet", count: 14 },
  { cn: "Operations", display: "Operations", count: 26 },
];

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
      functionalLevel: "Windows2016", // highest real level for Server 2016/2019/2022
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
  for (const dept of DEPARTMENTS) {
    await upsertObject({
      id: `ou-${dept.cn.toLowerCase()}`,
      objectClass: "ou",
      cn: dept.cn,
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
  // pwdLastSet = lab clock start (accounts exist with a password). 0 would mean
  // "must change at next logon" for every seeded user — see the bind gate.
  await upsertObject({
    id: "user-administrator",
    objectSid: makeSid(500),
    objectClass: "user",
    cn: "Administrator",
    sAMAccountName: "Administrator",
    userPrincipalName: "Administrator@novatide.local",
    displayName: "Administrator",
    userAccountControl: 66048, // NORMAL_ACCOUNT | DONT_EXPIRE_PASSWORD (512 | 65536)
    pwdLastSet: SEED_PWD_LAST_SET,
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
    pwdLastSet: SEED_PWD_LAST_SET,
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
    pwdLastSet: SEED_PWD_LAST_SET,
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

  // ---- 150 employees across 8 departments -------------------------------
  // RIDs start at 1000 (the first RID available to ordinary objects).
  // pwdLastSet stays 0 for now (see the built-in accounts note above).
  let index = 0;
  let rid = 1000;
  for (const dept of DEPARTMENTS) {
    for (let n = 0; n < dept.count; n++) {
      const { first, last } = employeeName(index++);
      const sam = `${first}.${last}`.toLowerCase();
      const cn = `${first} ${last}`;
      await upsertObject({
        id: `user-${rid}`,
        objectSid: makeSid(rid),
        objectClass: "user",
        cn,
        sAMAccountName: sam,
        userPrincipalName: `${sam}@novatide.local`,
        displayName: cn,
        givenName: first,
        sn: last,
        mail: `${sam}@novatide.local`,
        department: dept.display,
        userAccountControl: 512, // NORMAL_ACCOUNT
        pwdLastSet: SEED_PWD_LAST_SET,
        primaryGroupId: 513,
        domainId: DOMAIN_ID,
        parentId: `ou-${dept.cn.toLowerCase()}`,
      });
      rid++;
    }
  }

  // ---- Dormant account for P3b scripted incident ------------------------
  // [ASSUMPTION] Seeded with a lastLogonTimestamp ~90 days in the past.
  const dormantUserRid = 2000;
  const ninetyDaysTicks = BigInt(90 * 24 * 60 * 60 * 1000) * 10_000n;
  await upsertObject({
    id: "user-dormant",
    objectSid: makeSid(dormantUserRid),
    objectClass: "user",
    cn: "Dormant User",
    sAMAccountName: "dormant.user",
    userPrincipalName: "dormant.user@novatide.local",
    displayName: "Dormant User",
    givenName: "Dormant",
    sn: "User",
    mail: "dormant.user@novatide.local",
    department: "Operations",
    userAccountControl: 512,
    primaryGroupId: 513,
    domainId: DOMAIN_ID,
    parentId: "ou-operations",
    pwdLastSet: SEED_PWD_LAST_SET - ninetyDaysTicks,
    lastLogonTimestamp: SEED_PWD_LAST_SET - ninetyDaysTicks,
  });

  // ---- P2b: Tiered Admin Accounts ----------------------------------------
  // Tier 0: Enterprise/Domain Admins. Tier 1: Help Desk. Tier 2: Workstation admins.
  await upsertObject({
    id: "user-tier0-admin",
    objectSid: makeSid(2001),
    objectClass: "user",
    cn: "Tier0 Admin",
    sAMAccountName: "tier0.admin",
    userPrincipalName: "tier0.admin@novatide.local",
    displayName: "Tier0 Admin",
    userAccountControl: 66048, // NORMAL_ACCOUNT | DONT_EXPIRE_PASSWORD
    pwdLastSet: SEED_PWD_LAST_SET,
    primaryGroupId: 513,
    domainId: DOMAIN_ID,
    parentId: "ou-admin-tier0",
    tier: 0,
    adminCount: 1, // Protected by AdminSDHolder
  });

  await upsertObject({
    id: "user-hd-tier1",
    objectSid: makeSid(2002),
    objectClass: "user",
    cn: "Help Desk Tier1",
    sAMAccountName: "hd.tier1",
    userPrincipalName: "hd.tier1@novatide.local",
    displayName: "Help Desk Tier1",
    userAccountControl: 66048,
    pwdLastSet: SEED_PWD_LAST_SET,
    primaryGroupId: 513,
    domainId: DOMAIN_ID,
    parentId: "ou-admin-tier1",
    tier: 1,
  });

    // ---- P2b Part 5a: Tier 2 admin + tiered computer assets ------------------
  // The tier rule needs a credential AND a host. Until computers carry a tier
  // there is no "where", so tierViolation() could never fire.
  await upsertObject({
    id: "user-ws-tier2",
    objectSid: makeSid(2003),
    objectClass: "user",
    cn: "Workstation Admin Tier2",
    sAMAccountName: "ws.tier2",
    userPrincipalName: "ws.tier2@novatide.local",
    displayName: "Workstation Admin Tier2",
    userAccountControl: 66048, // NORMAL_ACCOUNT | DONT_EXPIRE_PASSWORD
    pwdLastSet: SEED_PWD_LAST_SET,
    primaryGroupId: 513,
    domainId: DOMAIN_ID,
    parentId: "ou-admin-tier2",
    tier: 2,
  });

  // [ASSUMPTION] DC lives in the Domain Controllers OU; server and workstation
  // live in ou-it. Real AD would use dedicated Servers / Workstations OUs.
  await upsertObject({
    id: "comp-nvt-dc01",
    objectSid: makeSid(3001),
    objectClass: "computer",
    cn: "NVT-DC01",
    sAMAccountName: "NVT-DC01$",
    displayName: "NVT-DC01",
    userAccountControl: 532480, // SERVER_TRUST_ACCOUNT | DOMAIN_CONTROLLER
    primaryGroupId: 516,        // Domain Controllers
    domainId: DOMAIN_ID,
    parentId: "ou-domain-controllers",
    tier: 0,
  });

  await upsertObject({
    id: "comp-nvt-srv01",
    objectSid: makeSid(3002),
    objectClass: "computer",
    cn: "NVT-SRV01",
    sAMAccountName: "NVT-SRV01$",
    displayName: "NVT-SRV01",
    userAccountControl: 8192, // SERVER_TRUST_ACCOUNT
    primaryGroupId: 515,      // Domain Computers
    domainId: DOMAIN_ID,
    parentId: "ou-it",
    tier: 1,
  });

  await upsertObject({
    id: "comp-nvt-ws01",
    objectSid: makeSid(3003),
    objectClass: "computer",
    cn: "NVT-WS01",
    sAMAccountName: "NVT-WS01$",
    displayName: "NVT-WS01",
    userAccountControl: 4096, // WORKSTATION_TRUST_ACCOUNT
    primaryGroupId: 515,
    domainId: DOMAIN_ID,
    parentId: "ou-it",
    tier: 2,
  });

  // P2b: Delegate reset/unlock to hd-tier1 on the Finance OU
  const financeOU = await prisma.directoryObject.findUnique({ where: { id: "ou-finance" } });
  if (financeOU) {
    await prisma.accessControlEntry.upsert({
      where: { id: "ace-hd-tier1-finance-reset" },
      update: {},
      create: {
        id: "ace-hd-tier1-finance-reset",
        principalId: "user-hd-tier1",
        right: "resetPassword",
        scopeObjectId: "ou-finance",
        inherits: true,
        deny: false,
      },
    });
    await prisma.accessControlEntry.upsert({
      where: { id: "ace-hd-tier1-finance-unlock" },
      update: {},
      create: {
        id: "ace-hd-tier1-finance-unlock",
        principalId: "user-hd-tier1",
        right: "unlockAccount",
        scopeObjectId: "ou-finance",
        inherits: true,
        deny: false,
      },
    });
  }


  // ---- Domain controllers + per-DC account state -----------------------
  const domainControllers = [
    { id: "dc-nvt-dc01", name: "NVT-DC01" },
    { id: "dc-nvt-dc02", name: "NVT-DC02" },
  ];
  for (const dc of domainControllers) {
    await prisma.domainController.upsert({
      where: { id: dc.id },
      update: { name: dc.name, domainId: DOMAIN_ID },
      create: { ...dc, domainId: DOMAIN_ID },
    });
  }

  const accountObjects = await prisma.directoryObject.findMany({
    where: {
      domainId: DOMAIN_ID,
      isDeleted: false,
      objectClass: { in: ["user", "computer", "serviceAccount"] },
    },
    select: { id: true },
  });
  for (const object of accountObjects) {
    for (const dc of domainControllers) {
      await prisma.dcObjectState.upsert({
        where: {
          directoryObjectId_domainControllerId: {
            directoryObjectId: object.id,
            domainControllerId: dc.id,
          },
        },
        update: {},
        create: {
          directoryObjectId: object.id,
          domainControllerId: dc.id,
        },
      });
    }
  }

  // ---- P2a Group Policy: the two default GPOs + their links -------------
  // Real AD identifies these by fixed GUIDs; gpcPath is the AD container DN
  // under CN=Policies,CN=System. Settings are JSON STRINGS (SQLite has no Json).
  const DAY_MS = 24 * 60 * 60 * 1000;
  const MIN_MS = 60 * 1000;

  const defaultDomainPolicySettings = {
    passwordPolicy: {
      historyLength: 24,            // real default
      maxAgeMs: 42 * DAY_MS,        // real default
      minAgeMs: 1 * DAY_MS,         // real default
      minLength: 7,                 // real default
      complexityEnabled: true,      // real default
      reversibleEncryption: false,  // real default
    },
    // [ASSUMPTION] Configured lab choice, NOT the Windows default (default
    // threshold is 0 = never lock). Matches the lockout math already enforced.
    lockoutPolicy: {
      threshold: 5,
      durationMs: 30 * MIN_MS,
      observationWindowMs: 30 * MIN_MS,
    },
  };

  await prisma.gpo.upsert({
    where: { id: "gpo-default-domain-policy" },
    update: {
      displayName: "Default Domain Policy",
      settings: JSON.stringify(defaultDomainPolicySettings),
    },
    create: {
      id: "gpo-default-domain-policy",
      displayName: "Default Domain Policy",
      description: "Domain-wide password and account lockout policy",
      domainId: DOMAIN_ID,
      gpcPath:
        "CN={31B2F340-016D-11D2-945F-00C04FB984F9},CN=Policies,CN=System,DC=novatide,DC=local",
      versionNumber: 1,
      enabled: true,
      securityFilter: "[]", // [] = Authenticated Users (Read  Apply)
      settings: JSON.stringify(defaultDomainPolicySettings),
    },
  });

  await prisma.gpo.upsert({
    where: { id: "gpo-default-dc-policy" },
    update: { displayName: "Default Domain Controllers Policy" },
    create: {
      id: "gpo-default-dc-policy",
      displayName: "Default Domain Controllers Policy",
      description: "Security policy for domain controllers",
      domainId: DOMAIN_ID,
      gpcPath:
        "CN={6AC1786C-016F-11D2-945F-00C04FB984F9},CN=Policies,CN=System,DC=novatide,DC=local",
      versionNumber: 1,
      enabled: true,
      securityFilter: "[]",
      // [SIMPLIFIED] The real GPO carries user-rights assignments and audit
      // policy, outside our small settings catalog. Empty on purpose.
      settings: "{}",
    },
  });

  // Links target containers in the tree: the domain root and the DC OU. Never
  // CN=Users / CN=Computers — those are containers, not OUs.
  const seededGpoLinks = [
    { id: "gpolink-ddp-domain", gpoId: "gpo-default-domain-policy", containerId: domainRootId },
    { id: "gpolink-ddcp-dcou", gpoId: "gpo-default-dc-policy", containerId: "ou-domain-controllers" },
  ];
  for (const link of seededGpoLinks) {
    await prisma.gpoLink.upsert({
      where: { gpoId_containerId: { gpoId: link.gpoId, containerId: link.containerId } },
      update: { linkOrder: 1, enforced: false, enabled: true },
      create: { ...link, linkOrder: 1, enforced: false, enabled: true },
    });
  }

  // ---- Administrator -> Domain Admins (real AD default; our seed lacked it).
  // Without this membership the privileged PSO below would reach nobody.
  await prisma.groupMember.upsert({
    where: { groupId_memberId: { groupId: "group-512", memberId: "user-administrator" } },
    update: {},
    create: {
      id: "gm-admin-domainadmins",
      groupId: "group-512",
      memberId: "user-administrator",
    },
  });

  // ---- PSO for privileged accounts: overrides the domain password policy.
  await prisma.passwordSettingsObject.upsert({
    where: { id: "pso-privileged" },
    update: {
      displayName: "Privileged Accounts PSO",
      minPwdLength: 14,
      maxPwdAgeMs: BigInt(30 * DAY_MS),
      appliesTo: { set: [{ id: "group-512" }] }, // set = idempotent replace
    },
    create: {
      id: "pso-privileged",
      displayName: "Privileged Accounts PSO",
      description: "Stricter password policy for Domain Admins",
      domainId: DOMAIN_ID,
      precedence: 1, // lowest number wins
      minPwdLength: 14,
      pwdHistoryLength: 24,
      maxPwdAgeMs: BigInt(30 * DAY_MS),
      minPwdAgeMs: BigInt(1 * DAY_MS),
      complexityEnabled: true,
      reversibleEncryption: false,
      // Kept identical to the domain lab policy until PSO enforcement is wired
      // (Part 4) so there is no silent divergence.
      lockoutThreshold: 5,
      lockoutDurationMs: BigInt(30 * MIN_MS),
      lockoutObservationWindowMs: BigInt(30 * MIN_MS),
      appliesTo: { connect: [{ id: "group-512" }] },
    },
  });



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
    users: await prisma.directoryObject.count({ where: { objectClass: "user" } }),
    domainControllers: await prisma.domainController.count(),
    dcObjectStates: await prisma.dcObjectState.count(),
    simState: await prisma.simState.count(),
    gpos: await prisma.gpo.count(),
    gpoLinks: await prisma.gpoLink.count(),
    psos: await prisma.passwordSettingsObject.count(),
    groupMembers: await prisma.groupMember.count(),
  };
  console.log("Seed complete (idempotent):", counts);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());