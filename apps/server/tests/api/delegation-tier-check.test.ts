import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { buildApp } from "../../src/app.js";

let app: FastifyInstance;

beforeAll(async () => {
  app = await buildApp();
  await app.ready();
});

afterAll(async () => {
  if (app) await app.close();
});

function check(credentialId: string, hostId: string) {
  return app.inject({
    method: "POST",
    url: "/api/delegation/tier-check",
    payload: { credentialId, hostId },
  });
}

describe("P2b tier-crossing rule", () => {
  it("flags a Tier-0 credential on a Tier-2 workstation", async () => {
    const res = await check("user-tier0-admin", "comp-nvt-ws01");
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json().violation).toBe(true);
    expect(res.json().credentialTier).toBe(0);
    expect(res.json().hostTier).toBe(2);
    expect(res.json().reason).toContain("credential exposure risk");
  });

  it("permits a Tier-2 credential on a Tier-2 workstation", async () => {
    const res = await check("user-ws-tier2", "comp-nvt-ws01");
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json().violation).toBe(false);
  });

  it("permits a Tier-1 credential on a Tier-1 server", async () => {
    const res = await check("user-hd-tier1", "comp-nvt-srv01");
    expect(res.json().violation).toBe(false);
  });

  it("permits a Tier-0 credential on a Tier-0 DC", async () => {
    const res = await check("user-tier0-admin", "comp-nvt-dc01");
    expect(res.json().violation).toBe(false);
  });

  it("rejects a host that is not a computer", async () => {
    const res = await check("user-tier0-admin", "ou-it");
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe("HOST_NOT_A_COMPUTER");
  });

  it("rejects a credential with no tier assigned", async () => {
    const res = await check("user-1000", "comp-nvt-ws01");
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe("TIER_NOT_ASSIGNED");
  });
});