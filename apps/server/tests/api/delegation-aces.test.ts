import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { buildApp } from "../../src/app.js";

let app: FastifyInstance;
const createdAceIds: string[] = [];

beforeAll(async () => {
  app = await buildApp();
  await app.ready();
});

afterAll(async () => {
  if (app) {
    if (createdAceIds.length > 0) {
      await app.prisma.accessControlEntry.deleteMany({ where: { id: { in: createdAceIds } } });
    }
    await app.close();
  }
});

describe("P2b Delegation ACE API", () => {
  it("lists the seeded ACEs for the Finance OU", async () => {
    const res = await app.inject({ method: "GET", url: "/api/delegation/aces/ou-finance" });
    expect(res.statusCode, res.body).toBe(200);
    const aces = res.json() as { principalId: string; right: string }[];
    expect(aces.some((a) => a.principalId === "user-hd-tier1" && a.right === "resetPassword")).toBe(true);
  });

  it("creates a new ACE on an OU", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/api/delegation/aces",
      payload: {
        principalId: "user-hd-tier1",
        right: "manageGroupMembership",
        scopeObjectId: "ou-sales",
        inherits: true,
      },
    });
    expect(res.statusCode, res.body).toBe(201);
    createdAceIds.push(res.json().id as string);
  });

  it("rejects an ACE on a container (CN=Users)", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/api/delegation/aces",
      payload: {
        principalId: "user-hd-tier1",
        right: "resetPassword",
        scopeObjectId: "obj-cn-users",
      },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe("INVALID_SCOPE_TYPE");
  });

  it("deletes an ACE", async () => {
    const createRes = await app.inject({
      method: "POST",
      url: "/api/delegation/aces",
      payload: {
        principalId: "user-hd-tier1",
        right: "readProperties",
        scopeObjectId: "ou-it",
      },
    });
    const aceId = createRes.json().id as string;

    const delRes = await app.inject({ method: "DELETE", url: `/api/delegation/aces/${aceId}` });
    expect(delRes.statusCode).toBe(200);
    expect(delRes.json().deleted).toBe(true);
  });
});