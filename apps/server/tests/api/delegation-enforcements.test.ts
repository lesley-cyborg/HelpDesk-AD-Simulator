import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { buildApp } from "../../src/app.js";
import {randomUUID} from "node:crypto";

const FINANCE_USER = "user-1000";
const DOMAIN_ADMIN = "user-administrator";
const HELP_DESK = "user-hd-tier1";

let app: FastifyInstance;
let createdTestUserId: string | null = null;

beforeAll(async () => {
  app = await buildApp();
  await app.ready();
  
  // Ensure Domain Admin has adminCount=1 (protected account)
  await app.prisma.directoryObject.update({
    where: { id: DOMAIN_ADMIN },
    data: { adminCount: 1 },
  });
  
  // Clean up any leftover test users
  const leftovers = await app.prisma.directoryObject.findMany({
    where: { sAMAccountName: { startsWith: "sdp." } },
    select: { id: true },
  });
  const ids = leftovers.map((row) => row.id);
  if (ids.length > 0) {
    await app.prisma.groupMember.deleteMany({ where: { memberId: { in: ids } } });
    await app.prisma.auditEvent.deleteMany({ where: { targetId: { in: ids } } });
    await app.prisma.directoryObject.deleteMany({ where: { id: { in: ids } } });
  }
});

afterAll(async () => {
  if (app) {
    // Fix at source: this suite resets FINANCE_USER, which sets pwdLastSet=0.
    // e2e shares dev.db, so leaving it cleared breaks the logon-success test.
    await app.prisma.directoryObject.update({
      where: { id: FINANCE_USER },
      data: {
        pwdLastSet: BigInt(app.clock.now()) * 10_000n + 116_444_736_000_000_000n,
      },
    });
    if (createdTestUserId) {
      await app.prisma.groupMember.deleteMany({ where: { memberId: createdTestUserId } });
      await app.prisma.auditEvent.deleteMany({ where: { targetId: createdTestUserId } });
      await app.prisma.directoryObject.deleteMany({ where: { id: createdTestUserId } });
    }
    // Belt -and-suspenders: clean up any reamining test users 
    const remaining = await app.prisma.directoryObject.findMany({
        where: { sAMAccountName: { startsWith: "sdp." } },
        select: { id: true },
    });
    for (const r of remaining) {
        await app.prisma.groupMember.deleteMany({ where: { memberId: r.id } });
        await app.prisma.directoryObject.deleteMany({ where: { id: r.id } });
    }
    await app.close();
  }
});

describe("P2b Delegation enforcement", () => {
  it("help desk can reset a Finance user (delegated)", async () => {
    const reset = await app.inject({
      method: "POST",
      url: `/api/identity/accounts/${FINANCE_USER}/reset`,
      payload: { verificationNote: "Test reset for delegation check", actorId: HELP_DESK },
    });
    expect(reset.statusCode).not.toBe(403);
  });

  it("help desk cannot reset a Domain Admin (protected account)", async () => {
    const reset = await app.inject({
      method: "POST",
      url: `/api/identity/accounts/${DOMAIN_ADMIN}/reset`,
      payload: { 
        verificationNote: "Testing delegation enforcement on protected account", 
        actorId: HELP_DESK 
      },
    });
    expect(reset.statusCode).toBe(403);
    expect(reset.json().error.code).toBe("DELEGATION_DENIED");
    expect(reset.json().error.reason).toBe("protected-account");
  });
});

describe("P2b SDProp sweep", () => {
  it("stamps adminCount=1 on protected group members", async () => {
    const uniqueSuffix = randomUUID().slice(0, 4); // 4-char suffix, always valid
    const createUser = await app.inject({
      method: "POST",
      url: "/api/domain/objects",
      payload: {
        objectClass: "user",
        cn: `SDProp Test ${uniqueSuffix}`,
        parentId: "ou-it",
        sAMAccountName: `sdp.${uniqueSuffix}`,
      },
    });
    expect(createUser.statusCode, createUser.body).toBe(201);
    const userId = createUser.json().id as string;
    createdTestUserId = userId;

    const addMember = await app.inject({
      method: "POST",
      url: "/api/groups/group-512/members",
      payload: { memberId: userId },
    });
    expect(addMember.statusCode).toBe(201);

    const sdprop = await app.inject({
      method: "POST",
      url: "/api/simulator/sdprop",
      payload: {},
    });
    expect(sdprop.statusCode).toBe(200);
    expect(sdprop.json().ran).toBe(true);
    expect(sdprop.json().stampedIds).toContain(userId);

    const user = await app.inject({
      method: "GET",
      url: `/api/domain/objects/${userId}`,
    });
    expect(user.json().adminCount).toBe(1);
  });
});