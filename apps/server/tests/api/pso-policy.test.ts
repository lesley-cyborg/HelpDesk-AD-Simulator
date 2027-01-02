import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { buildApp } from "../../src/app.js";
import { resolveEffectivePasswordPolicy } from "../../src/modules/directory/gpo-service.js";

const DOMAIN_ID = "domain-novatide";
const ADMIN = "user-administrator";
const NOTE = "Verified employee ID and manager callback";
const DAY_MS = 24 * 60 * 60 * 1000;
// Administrator is a persistent seeded account and change (4723) enforces
// history, so a fixed password would collide on the second run.
const COMPLIANT_PASSWORD = `Str0ng!${randomUUID().slice(0, 8)}Pass`;
// scrypt is deliberately expensive: a change hashes the candidate against the
// current hash plus up to 24 history rows. The 5s default is too tight when the
// machine is loaded (observed run: 95s total vs 22s baseline).
const CRYPTO_TIMEOUT_MS = 30_000;

let app: FastifyInstance;
const extraPsoIds: string[] = [];

beforeAll(async () => {
  app = await buildApp();
  await app.ready();
});

afterAll(async () => {
  if (app) {
    if (extraPsoIds.length > 0) {
      await app.prisma.passwordSettingsObject.deleteMany({ where: { id: { in: extraPsoIds } } });
    }
    await app.close();
  }
});

async function change(password: string) {
  return app.inject({
    method: "POST",
    url: `/api/identity/accounts/${ADMIN}/change-password`,
    payload: { credentialValid: true, newPassword: password },
  });
}

describe("P2a PSO precedence", () => {
  it("gives a Domain Admin the privileged PSO, not the domain policy", async () => {
    const r = await resolveEffectivePasswordPolicy(app.prisma, ADMIN);
    expect(r.source.kind).toBe("pso");
    expect(r.policy.minLength).toBe(14);
    expect(r.policy.maxAgeMs).toBe(30 * DAY_MS);
    if (r.source.kind === "pso") expect(r.source.appliedVia).toBe("group");
  });

  it("leaves an ordinary employee on the domain policy", async () => {
    const r = await resolveEffectivePasswordPolicy(app.prisma, "user-1000");
    expect(r.source.kind).toBe("domain-gpo");
    expect(r.policy.minLength).toBe(7);
  });

  it("rejects an 8-char password for Administrator with the PSO's minimum", async () => {
    const reset = await app.inject({
      method: "POST",
      url: `/api/identity/accounts/${ADMIN}/reset`,
      payload: { verificationNote: NOTE },
    });
    expect(reset.statusCode, reset.body).toBe(200);

    const res = await change("Short1!a");
    expect(res.statusCode).toBe(400);
    expect(res.json().error.message).toContain("at least 14");
  }, CRYPTO_TIMEOUT_MS);

  it("accepts a compliant password for Administrator", async () => {
    // PSO minPwdAge = 1 day; fast-forward past it.
    await app.inject({
      method: "POST",
      url: "/api/simulator/fast-forward",
      payload: { ms: 2 * 24 * 60 * 60 * 1000 },
    });

    const res = await change(COMPLIANT_PASSWORD);
    expect(res.statusCode, res.body).toBe(200);
  }, CRYPTO_TIMEOUT_MS);

  it("ranks a PSO linked directly to the user above a group PSO", async () => {
    const id = "pso-direct-test";
    await app.prisma.passwordSettingsObject.create({
      data: {
        id,
        displayName: "Direct PSO",
        domainId: DOMAIN_ID,
        precedence: 99, // worse number, but linked straight to the user
        minPwdLength: 20,
        pwdHistoryLength: 24,
        maxPwdAgeMs: BigInt(30 * DAY_MS),
        minPwdAgeMs: BigInt(DAY_MS),
        appliesTo: { connect: [{ id: ADMIN }] },
      },
    });
    extraPsoIds.push(id);

    const r = await resolveEffectivePasswordPolicy(app.prisma, ADMIN);
    expect(r.source.kind).toBe("pso");
    if (r.source.kind === "pso") {
      expect(r.source.id).toBe(id);
      expect(r.source.appliedVia).toBe("user");
    }
    expect(r.policy.minLength).toBe(20);
  });
});