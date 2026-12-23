import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { buildApp } from "../../src/app.js";

let app: FastifyInstance;
let accountId: string;
let dcIds: string[];

beforeAll(async () => {
  app = await buildApp();
  await app.ready();

  const leftovers = await app.prisma.directoryObject.findMany({
    where: { cn: "P1bResetTest" },
    select: { id: true },
  });
  const ids = leftovers.map((row) => row.id);
  if (ids.length > 0) {
    await app.prisma.auditEvent.deleteMany({ where: { targetId: { in: ids } } });
    await app.prisma.directoryObject.deleteMany({ where: { id: { in: ids } } });
  }

  const createRes = await app.inject({
    method: "POST",
    url: "/api/domain/objects",
    payload: {
      objectClass: "user",
      cn: "P1bResetTest",
      parentId: "obj-cn-users",
      sAMAccountName: "p1breset",
      userPrincipalName: "p1breset@novatide.local",
      displayName: "P1b Reset Test",
    },
  });
  expect(createRes.statusCode, createRes.body).toBe(201);
  accountId = createRes.json().id as string;

  const dcRes = await app.inject({ method: "GET", url: "/api/domain/controllers" });
  dcIds = (dcRes.json() as { id: string }[]).map((dc) => dc.id);
});

afterAll(async () => {
  if (app) {
    if (accountId) {
      await app.prisma.auditEvent.deleteMany({ where: { targetId: accountId } });
      await app.prisma.directoryObject.deleteMany({ where: { id: accountId } });
    }
    await app.close();
  }
});

async function auditEvents() {
  const res = await app.inject({ method: "GET", url: "/api/audit/events?limit=500" });
  return res.json() as { eventId: number; targetId: string; outcome: string }[];
}

describe("P1b reset / unlock / change", () => {
  it("unlock clears lockout, logs 4767, and allows a valid bind", async () => {
    for (let i = 0; i < 5; i++) {
      await app.inject({
        method: "POST",
        url: "/api/identity/attempt",
        payload: { accountId, domainControllerId: dcIds[0], credentialValid: false },
      });
    }
    const unlock = await app.inject({ method: "POST", url: `/api/identity/accounts/${accountId}/unlock` });
    expect(unlock.statusCode, unlock.body).toBe(200);
    expect(unlock.json().unlocked).toBe(true);

    const events = await auditEvents();
    expect(events.some((e) => e.targetId === accountId && e.eventId === 4767)).toBe(true);

    const bind = await app.inject({
      method: "POST",
      url: "/api/identity/attempt",
      payload: { accountId, domainControllerId: dcIds[1], credentialValid: true },
    });
    expect(bind.json().succeeded).toBe(true);
  });

  it("reset requires verification, sets pwdLastSet=0, and logs 4724", async () => {
    const noNote = await app.inject({
      method: "POST",
      url: `/api/identity/accounts/${accountId}/reset`,
      payload: {},
    });
    expect(noNote.statusCode).toBe(400);

    const shortNote = await app.inject({
      method: "POST",
      url: `/api/identity/accounts/${accountId}/reset`,
      payload: { verificationNote: "hi" },
    });
    expect(shortNote.statusCode).toBe(400);
    expect(shortNote.json().error.code).toBe("VERIFICATION_REQUIRED");

    const reset = await app.inject({
      method: "POST",
      url: `/api/identity/accounts/${accountId}/reset`,
      payload: { verificationNote: "Verified employee ID and callback to manager" },
    });
    expect(reset.statusCode, reset.body).toBe(200);
    expect(reset.json().mustChangePassword).toBe(true);

    const row = await app.prisma.directoryObject.findUnique({ where: { id: accountId } });
    expect(row?.pwdLastSet).toBe(0n);

    // Correct credential while pwdLastSet=0 must fail with must-change (0xC0000224).
    const gated = await app.inject({
      method: "POST",
      url: "/api/identity/attempt",
      payload: { accountId, domainControllerId: dcIds[0], credentialValid: true },
    });
    expect(gated.json().succeeded).toBe(false);
    expect(gated.json().mustChangePassword).toBe(true);

    const events = await auditEvents();
    expect(events.some((e) => e.targetId === accountId && e.eventId === 4724 && e.outcome === "success")).toBe(true);
    expect(events.some((e) => e.targetId === accountId && e.eventId === 4625 && e.outcome === "must-change-password")).toBe(true);
  });

  it("change rejects a wrong old credential (4723 failure) and clears must-change on success", async () => {
    const bad = await app.inject({
      method: "POST",
      url: `/api/identity/accounts/${accountId}/change-password`,
      payload: { credentialValid: false },
    });
    expect(bad.statusCode).toBe(400);
    expect(bad.json().error.code).toBe("OLD_PASSWORD_INVALID");

    const good = await app.inject({
      method: "POST",
      url: `/api/identity/accounts/${accountId}/change-password`,
      payload: { credentialValid: true },
    });
    expect(good.statusCode, good.body).toBe(200);
    expect(good.json().mustChangePassword).toBe(false);

    // After the change, the same correct credential now succeeds.
    const bind = await app.inject({
      method: "POST",
      url: "/api/identity/attempt",
      payload: { accountId, domainControllerId: dcIds[0], credentialValid: true },
    });
    expect(bind.json().succeeded).toBe(true);    

    const row = await app.prisma.directoryObject.findUnique({ where: { id: accountId } });
    expect(row!.pwdLastSet > 0n).toBe(true);

    const events = await auditEvents();
    expect(events.some((e) => e.targetId === accountId && e.eventId === 4723 && e.outcome === "failure")).toBe(true);
    expect(events.some((e) => e.targetId === accountId && e.eventId === 4723 && e.outcome === "success")).toBe(true);
  });
});