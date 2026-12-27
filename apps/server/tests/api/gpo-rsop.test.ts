import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { buildApp } from "../../src/app.js";

const DOMAIN_ID = "domain-novatide";
const DEFAULT_DDP = "gpo-default-domain-policy";

let app: FastifyInstance;
const createdObjectIds: string[] = [];
const createdGpoIds: string[] = [];

async function createOu(cn: string, parentId: string): Promise<string> {
  const res = await app.inject({
    method: "POST",
    url: "/api/domain/objects",
    payload: { objectClass: "ou", cn, parentId },
  });
  expect(res.statusCode, res.body).toBe(201);
  const id = res.json().id as string;
  createdObjectIds.push(id);
  return id;
}

async function createUser(cn: string, parentId: string, sam: string): Promise<string> {
  const res = await app.inject({
    method: "POST",
    url: "/api/domain/objects",
    payload: { objectClass: "user", cn, parentId, sAMAccountName: sam },
  });
  expect(res.statusCode, res.body).toBe(201);
  const id = res.json().id as string;
  createdObjectIds.push(id);
  return id;
}

async function createGpo(id: string, securityFilter = "[]"): Promise<string> {
  await app.prisma.gpo.create({
    data: {
      id,
      displayName: id,
      domainId: DOMAIN_ID,
      gpcPath: `CN={${id}},CN=Policies,CN=System,DC=novatide,DC=local`,
      securityFilter,
    },
  });
  createdGpoIds.push(id);
  return id;
}

async function link(gpoId: string, containerId: string, linkOrder?: number, enforced?: boolean) {
  const res = await app.inject({
    method: "POST",
    url: "/api/gpo/links",
    payload: {
      gpoId,
      containerId,
      ...(linkOrder !== undefined ? { linkOrder } : {}),
      ...(enforced !== undefined ? { enforced } : {}),
    },
  });
  expect(res.statusCode, res.body).toBe(201);
}

async function rsop(objectId: string) {
  const res = await app.inject({ method: "GET", url: `/api/gpo/rsop/${objectId}` });
  expect(res.statusCode, res.body).toBe(200);
  return res.json() as {
    appliedOrder: string[];
    winningGpoId: string | null;
    containerChain: string[];
    entries: { gpoId: string; skipReason: string | null }[];
  };
}

// Each scenario owns its OWN OU subtree so no test can pollute another.
let userLsdou = "";
let userBlock = "";
let userFilter = "";

beforeAll(async () => {
  app = await buildApp();
  await app.ready();

  // A: LSDOU + link order
  const parentA = await createOu("P2aRsopParentA", "ou-novatide");
  const childA = await createOu("P2aRsopChildA", parentA);
  userLsdou = await createUser("P2a Rsop Lsdou", childA, "p2a.rsop.lsdou");
  await createGpo("gpo-a1");
  await createGpo("gpo-a2");
  await createGpo("gpo-a3");
  await link("gpo-a1", parentA, 1);
  await link("gpo-a2", childA, 1);
  await link("gpo-a3", childA, 2);

  // B: Enforced beats Block Inheritance
  const parentB = await createOu("P2aRsopParentB", "ou-novatide");
  const childB = await createOu("P2aRsopChildB", parentB);
  userBlock = await createUser("P2a Rsop Block", childB, "p2a.rsop.block");
  await app.prisma.directoryObject.update({
    where: { id: childB },
    data: { gpoBlockInheritance: true },
  });
  await createGpo("gpo-b1");
  await createGpo("gpo-b2");
  await link("gpo-b1", parentB, 1, true); // Enforced
  await link("gpo-b2", childB, 1);

  // C: security-filtering exclusion
  const parentC = await createOu("P2aRsopParentC", "ou-novatide");
  const childC = await createOu("P2aRsopChildC", parentC);
  userFilter = await createUser("P2a Rsop Filter", childC, "p2a.rsop.filter");
  await createGpo("gpo-c1", JSON.stringify([{ principalId: "group-512", permission: "allow" }]));
  await createGpo("gpo-c2");
  await link("gpo-c1", childC, 1);
  await link("gpo-c2", childC, 2);
});

afterAll(async () => {
  if (app) {
    if (createdGpoIds.length > 0) {
      await app.prisma.gpoLink.deleteMany({ where: { gpoId: { in: createdGpoIds } } });
      await app.prisma.gpo.deleteMany({ where: { id: { in: createdGpoIds } } });
    }
    if (createdObjectIds.length > 0) {
      await app.prisma.auditEvent.deleteMany({ where: { targetId: { in: createdObjectIds } } });
      // children before parents
      for (const id of [...createdObjectIds].reverse()) {
        await app.prisma.directoryObject.deleteMany({ where: { id } });
      }
    }
    await app.close();
  }
});

describe("P2a RSoP endpoint", () => {
  it("applies LSDOU with link order 1 winning its container", async () => {
    const r = await rsop(userLsdou);
    expect(r.containerChain).toEqual([
      "obj-domain-root",
      "ou-novatide",
      expect.any(String),
      expect.any(String),
    ]);
    expect(r.appliedOrder).toEqual([DEFAULT_DDP, "gpo-a1", "gpo-a3", "gpo-a2"]);
    expect(r.winningGpoId).toBe("gpo-a2");
  });

  it("Block Inheritance blocks ancestors incl. Default Domain Policy; Enforced beats it", async () => {
    const r = await rsop(userBlock);
    const blocked = r.entries.filter((e) => e.skipReason === "blocked").map((e) => e.gpoId);
    expect(blocked).toContain(DEFAULT_DDP);
    expect(r.appliedOrder).toEqual(["gpo-b2", "gpo-b1"]); // enforced processed last
    expect(r.winningGpoId).toBe("gpo-b1");
  });

  it("excludes a GPO whose security filter misses the target's token", async () => {
    const r = await rsop(userFilter);
    const excluded = r.entries.find((e) => e.gpoId === "gpo-c1");
    expect(excluded?.skipReason).toBe("not-allowed");
    expect(r.appliedOrder).toEqual([DEFAULT_DDP, "gpo-c2"]);
  });

  it("rejects linking a GPO to CN=Users (a container, not an OU)", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/api/gpo/links",
      payload: { gpoId: "gpo-c2", containerId: "obj-cn-users" },
    });
    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe("CONTAINER_NOT_LINKABLE");
  });

  it("lists the seeded links for the domain root and the DC OU", async () => {
    const root = await app.inject({ method: "GET", url: "/api/gpo/links?containerId=obj-domain-root" });
    expect(root.statusCode).toBe(200);
    expect(root.json().map((l: { gpoId: string }) => l.gpoId)).toContain(DEFAULT_DDP);

    const dcOu = await app.inject({ method: "GET", url: "/api/gpo/links?containerId=ou-domain-controllers" });
    expect(dcOu.json().map((l: { gpoId: string }) => l.gpoId)).toContain("gpo-default-dc-policy");
  });
});