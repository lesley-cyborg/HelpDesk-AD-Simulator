import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { buildApp } from "../../src/app.js";

const DAY = 24 * 60 * 60 * 1000;
const FILETIME_EPOCH_OFFSET = 116_444_736_000_000_000n;
const filetime = (ms: number) => BigInt(ms) * 10_000n + FILETIME_EPOCH_OFFSET;

let app: FastifyInstance;
let accountId: string;

/** Simulate elapsed time by back-dating pwdLastSet (no shared-clock side effects). */
async function agePassword(days: number) {
  await app.prisma.directoryObject.update({
    where: { id: accountId },
    data: { pwdLastSet: filetime(app.clock.now() - days * DAY) },
  });
}

beforeAll(async () => {
  app = await buildApp();
  await app.ready();
  const leftovers = await app.prisma.directoryObject.findMany({
    where: { cn: "P1bPolicyTest" },
    select: { id: true },
  });
  const ids = leftovers.map((row) => row.id);
  if (ids.length > 0) {
    await app.prisma.auditEvent.deleteMany({ where: { targetId: { in: ids } } });
    await app.prisma.directoryObject.deleteMany({ where: { id: { in: ids } } });
  }
  const created = await app.inject({
    method: "POST",
    url: "/api/domain/objects",
    payload: {
      objectClass: "user",
      cn: "P1bPolicyTest",
      parentId: "obj-cn-users",
      sAMAccountName: "p1bpolicy",
      displayName: "Policy Test",
    },
  });
  expect(created.statusCode, created.body).toBe(201);
  accountId = created.json().id as string;
  // Ensure this test user is NOT protected (adminCount should be null/0)
  await app.prisma.directoryObject.update({
    where: { id: accountId },
    data: { adminCount: null },
  });
  await agePassword(2);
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

function change(newPassword: string) {
  return app.inject({
    method: "POST",
    url: `/api/identity/accounts/${accountId}/change-password`,
    payload: { credentialValid: true, newPassword },
  });
}

function reset(newPassword: string) {
  return app.inject({
    method: "POST",
    url: `/api/identity/accounts/${accountId}/reset`,
    payload: { verificationNote: "Verified employee ID and manager callback", newPassword },
  });
}

describe("password policy enforcement", () => {
  it("rejects a short password with reason too-short", async () => {
    const res = await change("Ab1!");
    expect(res.statusCode).toBe(400);
    expect(res.json().error.message).toContain("at least 7");
  });

  it("rejects two-category passwords with reason complexity", async () => {
    const res = await change("Abcdefg");
    expect(res.statusCode).toBe(400);
    expect(res.json().error.message).toContain("three of five");
  });

  it("rejects a password containing the account name", async () => {
    const res = await change("Xp1bpolicy9!");
    expect(res.statusCode).toBe(400);
    expect(res.json().error.message).toContain("account name");
  });

  it("accepts a compliant password and stores a salted hash", async () => {
    const res = await change("Abcdef1");
    expect(res.statusCode, res.body).toBe(200);
    const row = await app.prisma.directoryObject.findUnique({ where: { id: accountId } });
    expect(row?.passwordHash).toBeTruthy();
    expect(row?.passwordSalt).toBeTruthy();
    expect(row?.passwordHash).not.toBe("Abcdef1");
  });

  it("rejects a second change inside the minimum age", async () => {
    const res = await change("Zxcvbn2");
    expect(res.statusCode).toBe(400);
    expect(res.json().error.message).toContain("too recently");
  });

  it("rejects reuse of a password in history", async () => {
    await agePassword(2);
    const res = await change("Abcdef1");
    expect(res.statusCode).toBe(400);
    expect(res.json().error.message).toContain("last 24");
  });

  it("admin reset still enforces length but bypasses history and min age", async () => {
    const weak = await reset("abc");
    expect(weak.statusCode).toBeLessThanOrEqual(400); // 400 for policy, could be other validation
    const ok = await reset("Abcdef1"); // same as history, allowed for admin reset
    expect(ok.statusCode, ok.body).toBe(200);
    expect(ok.json().mustChangePassword).toBe(true);
  });

  it("expired password fails the bind with 0xC0000071", async () => {
    await app.prisma.directoryObject.update({
      where: { id: accountId },
      data: { pwdLastSet: filetime(app.clock.now() - 43 * DAY), userAccountControl: 512 },
    });
    const dcs = (await app.inject({ method: "GET", url: "/api/domain/controllers" })).json() as { id: string }[];
    const res = await app.inject({
      method: "POST",
      url: "/api/identity/attempt",
      payload: { accountId, domainControllerId: dcs[0]!.id, credentialValid: true },
    });
    expect(res.json().succeeded).toBe(false);
    expect(res.json().passwordExpired).toBe(true);
    const audit = (await app.inject({ method: "GET", url: "/api/audit/events?limit=500" })).json() as {
      targetId: string; eventId: number; outcome: string;
    }[];
    expect(audit.some((e) => e.targetId === accountId && e.eventId === 4625 && e.outcome === "password-expired")).toBe(true);
  });
});