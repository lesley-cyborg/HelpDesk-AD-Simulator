import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { buildApp } from "../../src/app.js";

const HOUR_MS = 60 * 60 * 1000;
let app: FastifyInstance;
let dcObjectId: string | null = null;

beforeAll(async () => {
  app = await buildApp();
  await app.ready();
  const res = await app.inject({
    method: "POST",
    url: "/api/domain/objects",
    payload: {
      objectClass: "computer",
      cn: "P2A-DC01",
      parentId: "ou-domain-controllers",
      sAMAccountName: "P2A-DC01$",
    },
  });
  expect(res.statusCode, res.body).toBe(201);
  dcObjectId = res.json().id as string;
});

afterAll(async () => {
  if (app) {
    if (dcObjectId) {
      await app.prisma.auditEvent.deleteMany({ where: { targetId: dcObjectId } });
      await app.prisma.directoryObject.deleteMany({ where: { id: dcObjectId } });
    }
    await app.close();
  }
});

describe("P2a effective password policy endpoint", () => {
  it("serves the domain policy for an ordinary employee", async () => {
    const res = await app.inject({ method: "GET", url: "/api/gpo/password-policy/user-1000" });
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json().source.kind).toBe("domain-gpo");
    expect(res.json().policy.minLength).toBe(7);
  });

  it("serves the privileged PSO for Administrator", async () => {
    const res = await app.inject({ method: "GET", url: "/api/gpo/password-policy/user-administrator" });
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json().source.kind).toBe("pso");
    expect(res.json().policy.minLength).toBe(14);
  });
});

describe("P2a gpupdate refresh timer", () => {
  it("reports a 60-120 minute client refresh and the applied GPOs", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/api/gpo/gpupdate/user-1000",
      payload: { force: false },
    });
    expect(res.statusCode, res.body).toBe(200);
    const body = res.json();
    expect(body.isDomainController).toBe(false);
    expect(body.nextRefreshMs).toBeGreaterThanOrEqual(HOUR_MS);
    expect(body.nextRefreshMs).toBeLessThanOrEqual(2 * HOUR_MS);
    expect(body.reappliedAll).toBe(false);
    expect(body.appliedOrder).toContain("gpo-default-domain-policy");
  });

  it("reports exactly 5 minutes for a DC in the Domain Controllers OU", async () => {
    const res = await app.inject({
      method: "POST",
      url: `/api/gpo/gpupdate/${dcObjectId}`,
      payload: {},
    });
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json().isDomainController).toBe(true);
    expect(res.json().nextRefreshMs).toBe(5 * 60 * 1000);
  });

  it("marks a full reapply for gpupdate /force", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/api/gpo/gpupdate/user-1000",
      payload: { force: true },
    });
    expect(res.json().force).toBe(true);
    expect(res.json().reappliedAll).toBe(true);
  });

  it("rejects gpupdate on an OU (policy applies to users and computers)", async () => {
    const res = await app.inject({ method: "POST", url: "/api/gpo/gpupdate/ou-finance", payload: {} });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe("RSOP_TARGET_INVALID");
  });
});