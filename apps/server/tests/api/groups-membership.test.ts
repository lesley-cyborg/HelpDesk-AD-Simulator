import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { buildApp } from "../../src/app.js";

const DOMAIN_ID = "domain-novatide";
const DOMAIN_SID = "S-1-5-21-3623811015-3361044348-30300820";
const GLOBAL_SEC = -2147483646;
const LOCAL_SEC = -2147483644;

let app: FastifyInstance;
const objectIds: string[] = [];
const memberIds: string[] = [];

async function makeGroup(id: string, cn: string, groupType: number, rid: number) {
  await app.prisma.directoryObject.create({
    data: {
      id,
      objectGUID: randomUUID(),
      objectSid: `${DOMAIN_SID}-${rid}`,
      objectClass: "group",
      cn,
      domainId: DOMAIN_ID,
      parentId: "ou-groups-security",
      groupType,
    },
  });
  objectIds.push(id);
}

async function makeUser(id: string, cn: string, rid: number) {
  await app.prisma.directoryObject.create({
    data: {
      id,
      objectGUID: randomUUID(),
      objectSid: `${DOMAIN_SID}-${rid}`,
      objectClass: "user",
      cn,
      sAMAccountName: cn.toLowerCase().replace(/\s+/g, "."),
      domainId: DOMAIN_ID,
      parentId: "ou-finance",
      userAccountControl: 512,
      primaryGroupId: 513,
    },
  });
  objectIds.push(id);
}

async function add(groupId: string, memberId: string) {
  const res = await app.inject({
    method: "POST",
    url: `/api/groups/${groupId}/members`,
    payload: { memberId },
  });
  if (res.statusCode === 201) memberIds.push(res.json().id as string);
  return res;
}

beforeAll(async () => {
  app = await buildApp();
  await app.ready();
  await makeGroup("p2b-glob-a", "P2b Global A", GLOBAL_SEC, 9201);
  await makeGroup("p2b-glob-b", "P2b Global B", GLOBAL_SEC, 9202);
  await makeGroup("p2b-local", "P2b Local", LOCAL_SEC, 9203);
  await makeUser("p2b-user", "P2b Member User", 9204);
});

afterAll(async () => {
  if (app) {
    if (memberIds.length > 0) {
      await app.prisma.groupMember.deleteMany({ where: { id: { in: memberIds } } });
    }
    if (objectIds.length > 0) {
      await app.prisma.groupMember.deleteMany({
        where: { OR: [{ groupId: { in: objectIds } }, { memberId: { in: objectIds } }] },
      });
      await app.prisma.auditEvent.deleteMany({ where: { targetId: { in: objectIds } } });
      await app.prisma.directoryObject.deleteMany({ where: { id: { in: objectIds } } });
    }
    await app.close();
  }
});

describe("P2a group membership", () => {
  it("resolves nested effective membership", async () => {
    expect((await add("p2b-glob-a", "p2b-user")).statusCode).toBe(201);
    expect((await add("p2b-glob-b", "p2b-glob-a")).statusCode).toBe(201);

    const res = await app.inject({ method: "GET", url: "/api/groups/p2b-glob-b/members" });
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json().members.map((m: { id: string }) => m.id)).toContain("p2b-user");
  });

  it("rejects Domain Local inside Global (AGDLP direction)", async () => {
    const res = await add("p2b-glob-a", "p2b-local");
    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe("NESTING_NOT_ALLOWED");
  });

  it("allows Global inside Domain Local", async () => {
    expect((await add("p2b-local", "p2b-glob-b")).statusCode).toBe(201);
    const res = await app.inject({ method: "GET", url: "/api/groups/p2b-local/members" });
    expect(res.json().members.map((m: { id: string }) => m.id)).toContain("p2b-user");
  });

  it("rejects self-membership", async () => {
    const res = await add("p2b-glob-a", "p2b-glob-a");
    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe("SELF_MEMBERSHIP");
  });

  it("audits the add with the scope-specific event id", async () => {
    const res = await app.inject({ method: "GET", url: "/api/audit/events?limit=500" });
    const events = res.json() as { eventId: number; targetId: string }[];
    expect(events.some((e) => e.eventId === 4728 && e.targetId === "p2b-glob-a")).toBe(true);
    expect(events.some((e) => e.eventId === 4732 && e.targetId === "p2b-local")).toBe(true);
  });

  it("Member Of includes nested groups and the implicit primary group", async () => {
    const res = await app.inject({ method: "GET", url: "/api/groups/member-of/p2b-user" });
    expect(res.statusCode, res.body).toBe(200);
    const groups = res.json().groups as { id: string; primary: boolean }[];
    const ids = groups.map((g) => g.id);
    expect(ids).toContain("p2b-glob-a");
    expect(ids).toContain("p2b-glob-b");
    expect(ids).toContain("p2b-local");
    expect(ids).toContain("group-513"); // Domain Users, via primaryGroupId
    expect(groups.find((g) => g.id === "group-513")?.primary).toBe(true);
  });
});