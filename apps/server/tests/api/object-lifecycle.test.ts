import { describe, it, expect, beforeAll, afterAll } from "vitest";
import type { FastifyInstance } from "fastify";
import { buildApp } from "../../src/app.js";

// Creates under Admin/Tier0 (OUTSIDE Employees) so the tree test's 150/IT=12
// assertions are unaffected; hard-deletes its object in afterAll (seed stays 191).
let app: FastifyInstance;
let createdId: string | null = null;

beforeAll(async () => {
  app = await buildApp();
  await app.ready();
});

afterAll(async () => {
  if (createdId) await app.prisma.directoryObject.deleteMany({ where: { id: createdId } });
  await app.close();
});

describe("object lifecycle", () => {
  it("creates a user with correct DN and SID", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/api/domain/objects",
      payload: {
        objectClass: "user",
        cn: "Test User",
        parentId: "ou-admin-tier0",
        sAMAccountName: "test.user",
        userPrincipalName: "test.user@novatide.local",
      },
    });
    expect(res.statusCode).toBe(201);
    const body = res.json();
    createdId = body.id;
    expect(body.dn).toBe("CN=Test User,OU=Tier0,OU=Admin,DC=novatide,DC=local");
    expect(Number(body.objectSid.split("-").pop())).toBeGreaterThanOrEqual(2003);
    expect(body.objectGUID).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-/);
  });

  it("rejects a duplicate sAMAccountName", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/api/domain/objects",
      payload: { objectClass: "user", cn: "Dup User", parentId: "ou-admin-tier0", sAMAccountName: "test.user" },
    });
    expect(res.statusCode).toBe(409);
  });

  it("move preserves GUID and SID, recomputes DN", async () => {
    const before = (await app.inject({ method: "GET", url: `/api/domain/objects/${createdId!}` })).json();
    const res = await app.inject({
      method: "PATCH",
      url: `/api/domain/objects/${createdId!}`,
      payload: { parentId: "ou-admin-tier1" },
    });
    expect(res.statusCode).toBe(200);
    const after = res.json();
    expect(after.objectGUID).toBe(before.objectGUID);
    expect(after.objectSid).toBe(before.objectSid);
    expect(after.dn).toBe("CN=Test User,OU=Tier1,OU=Admin,DC=novatide,DC=local");
  });

  it("refuses to delete a protected OU", async () => {
    const res = await app.inject({ method: "DELETE", url: "/api/domain/objects/ou-domain-controllers" });
    expect(res.statusCode).toBe(409);
  });
});