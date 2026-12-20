import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { buildApp } from "../../src/app.js";

let app: FastifyInstance;
let accountId: string;
let dcIds: string[];
let initialClockOffsetMs: number | undefined;

beforeAll(async () => {
  app = await buildApp();
  await app.ready();
  initialClockOffsetMs = app.clock.offsetMs();

  const leftovers = await app.prisma.directoryObject.findMany({
    where: { cn: "P1bTestAccount" },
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
      cn: "P1bTestAccount",
      parentId: "obj-cn-users",
      sAMAccountName: "p1btest",
      userPrincipalName: "p1btest@novatide.local",
      displayName: "P1b Test Account",
    },
  });
  expect(createRes.statusCode, createRes.body).toBe(201);
  accountId = createRes.json().id as string;
  const dcRes = await app.inject({ method: "GET", url: "/api/domain/controllers" });
  expect(dcRes.statusCode).toBe(200);
  const dcs = dcRes.json() as { id: string; name: string }[];
  expect(dcs.map((dc) => dc.name)).toEqual(["NVT-DC01", "NVT-DC02"]);
  dcIds = dcs.map((dc) => dc.id);
});

afterAll(async () => {
  if (accountId) {
    await app.prisma.auditEvent.deleteMany({ where: { targetId: accountId } });
    await app.prisma.replicationMetadata.deleteMany({ where: { directoryObjectId: accountId } });
    await app.prisma.directoryObject.deleteMany({ where: { id: accountId } });
  }
  if (initialClockOffsetMs !== undefined) {
    await app.prisma.simState.updateMany({
      where: { id: 1 },
      data: { clockOffsetMs: initialClockOffsetMs },
    });
  }
  await app.close();
});

describe("P1b identity and lockout", () => {
  it("tracks bad-password counts per DC, locks globally, and records audit/replication", async () => {
    for (let attempt = 0; attempt < 4; attempt++) {
      const res = await app.inject({
        method: "POST",
        url: "/api/identity/attempt",
        payload: { accountId, domainControllerId: dcIds[0], credentialValid: false },
      });
      expect(res.statusCode).toBe(200);
      expect(res.json().lockedOut).toBe(false);
    }

    const fifthAttempt = await app.inject({
      method: "POST",
      url: "/api/identity/attempt",
      payload: { accountId, domainControllerId: dcIds[0], credentialValid: false },
    });
    expect(fifthAttempt.statusCode).toBe(200);
    expect(fifthAttempt.json().lockedOut).toBe(true);

    const blockedOnOtherDc = await app.inject({
      method: "POST",
      url: "/api/identity/attempt",
      payload: { accountId, domainControllerId: dcIds[1], credentialValid: true },
    });
    expect(blockedOnOtherDc.json().lockedOut).toBe(true);

    const stateRes = await app.inject({
      method: "GET",
      url: `/api/identity/accounts/${accountId}/state`,
    });
    const state = stateRes.json();
    expect(state.lockedOut).toBe(true);
    expect(state.controllers.map((dc: { badPwdCount: number }) => dc.badPwdCount)).toEqual([5, 0]);

    const auditRes = await app.inject({ method: "GET", url: "/api/audit/events?limit=500" });
    const audit = auditRes.json() as { eventId: number; targetId: string }[];
    expect(audit.some((event) => event.targetId === accountId && event.eventId === 4625)).toBe(true);
    expect(audit.some((event) => event.targetId === accountId && event.eventId === 4740)).toBe(true);

    app.clock.advance(30 * 60 * 1000);
    const success = await app.inject({
      method: "POST",
      url: "/api/identity/attempt",
      payload: { accountId, domainControllerId: dcIds[1], credentialValid: true },
    });
    expect(success.json().succeeded).toBe(true);
    expect(success.json().lockedOut).toBe(false);

    const metadataRes = await app.inject({
      method: "GET",
      url: `/api/replication/metadata?accountId=${accountId}`,
    });
    const metadata = metadataRes.json() as { attributeName: string; originatingDcId: string }[];
    expect(metadata.some((entry) => entry.attributeName === "lastLogonTimestamp")).toBe(true);
    expect(metadata.some((entry) => entry.originatingDcId === dcIds[1])).toBe(true);
  });

  it("counts concurrent failures without losing increments", async () => {
    await app.prisma.directoryObject.update({
      where: { id: accountId },
      data: { lockoutTime: 0n },
    });
    await app.prisma.dcObjectState.updateMany({
      where: { directoryObjectId: accountId },
      data: { badPwdCount: 0, badPasswordTime: 0n },
    });

    const attempts = await Promise.all(
      Array.from({ length: 5 }, () =>
        app.inject({
          method: "POST",
          url: "/api/identity/attempt",
          payload: { accountId, domainControllerId: dcIds[0], credentialValid: false },
        }),
      ),
    );
    expect(attempts.every((res) => res.statusCode === 200)).toBe(true);

    const stateRes = await app.inject({
      method: "GET",
      url: `/api/identity/accounts/${accountId}/state`,
    });
    const state = stateRes.json();
    expect(state.lockedOut).toBe(true);
    expect(state.controllers[0].badPwdCount).toBe(5);
  });

  it("rejects malformed logon attempts", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/api/identity/attempt",
      payload: { accountId, domainControllerId: dcIds[0], credentialValid: "false" },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe("INVALID_LOGON_ATTEMPT");
  });

  it("validates virtual clock fast-forward input", async () => {
    const invalid = await app.inject({
      method: "POST",
      url: "/api/simulator/fast-forward",
      payload: { ms: -1 },
    });
    expect(invalid.statusCode).toBe(400);
    expect(invalid.json().error.code).toBe("INVALID_FAST_FORWARD");

    const zero = await app.inject({
      method: "POST",
      url: "/api/simulator/fast-forward",
      payload: { ms: 0 },
    });
    expect(zero.statusCode).toBe(200);
  });

  it("serializes concurrent fast-forwards and persists the combined offset", async () => {
    const initialOffset = app.clock.offsetMs();
    const responses = await Promise.all(
      [1, 2].map((ms) =>
        app.inject({
          method: "POST",
          url: "/api/simulator/fast-forward",
          payload: { ms },
        }),
      ),
    );
    expect(responses.map((response) => response.statusCode)).toEqual([200, 200]);
    expect(app.clock.offsetMs()).toBe(initialOffset + 3);

    const persisted = await app.prisma.simState.findUnique({ where: { id: 1 } });
    expect(persisted?.clockOffsetMs).toBe(initialOffset + 3);
  });

  it("rejects fast-forward beyond the persisted clock range without advancing", async () => {
    const maxOffset = 2_147_483_647;
    app.clock.advance(maxOffset - app.clock.offsetMs());
    const before = app.clock.offsetMs();

    const overflow = await app.inject({
      method: "POST",
      url: "/api/simulator/fast-forward",
      payload: { ms: 1 },
    });
    expect(overflow.statusCode).toBe(400);
    expect(overflow.json().error.code).toBe("INVALID_FAST_FORWARD");
    expect(app.clock.offsetMs()).toBe(before);
  });
});
