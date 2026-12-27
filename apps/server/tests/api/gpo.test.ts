import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { buildApp } from "../../src/app.js";

let app: FastifyInstance;

beforeAll(async () => {
  app = await buildApp();
  await app.ready();
});

afterAll(async () => {
  await app.close();
});

describe("P2a seeded Group Policy fixtures", () => {
  it("seeds Default Domain Policy linked to the domain root at link order 1", async () => {
    const gpo = await app.prisma.gpo.findUnique({
      where: { id: "gpo-default-domain-policy" },
      include: { links: true },
    });
    expect(gpo?.displayName).toBe("Default Domain Policy");
    expect(gpo?.gpcPath).toContain("{31B2F340-016D-11D2-945F-00C04FB984F9}");
    expect(gpo?.links).toHaveLength(1);
    expect(gpo?.links[0]?.containerId).toBe("obj-domain-root");
    expect(gpo?.links[0]?.linkOrder).toBe(1);
    expect(gpo?.links[0]?.enforced).toBe(false);
  });

  it("carries the real domain password defaults in the GPO settings", async () => {
    const gpo = await app.prisma.gpo.findUnique({ where: { id: "gpo-default-domain-policy" } });
    const settings = JSON.parse(gpo?.settings ?? "{}") as {
      passwordPolicy: {
        historyLength: number;
        maxAgeMs: number;
        minAgeMs: number;
        minLength: number;
        complexityEnabled: boolean;
      };
      lockoutPolicy: { threshold: number };
    };
    expect(settings.passwordPolicy.historyLength).toBe(24);
    expect(settings.passwordPolicy.maxAgeMs).toBe(42 * 24 * 60 * 60 * 1000);
    expect(settings.passwordPolicy.minAgeMs).toBe(24 * 60 * 60 * 1000);
    expect(settings.passwordPolicy.minLength).toBe(7);
    expect(settings.passwordPolicy.complexityEnabled).toBe(true);
    expect(settings.lockoutPolicy.threshold).toBe(5); // configured lab choice
  });

  it("links Default Domain Controllers Policy to the Domain Controllers OU", async () => {
    const link = await app.prisma.gpoLink.findFirst({ where: { gpoId: "gpo-default-dc-policy" } });
    expect(link?.containerId).toBe("ou-domain-controllers");
    expect(link?.gpoId).toBe("gpo-default-dc-policy");
  });

  it("never links a GPO to a container (CN=Users / CN=Computers / CN=Builtin)", async () => {
    const bad = await app.prisma.gpoLink.findMany({
      where: { containerId: { in: ["obj-cn-users", "obj-cn-computers", "obj-cn-builtin"] } },
    });
    expect(bad).toHaveLength(0);
  });

  it("seeds a privileged PSO with precedence 1 applied to Domain Admins", async () => {
    const pso = await app.prisma.passwordSettingsObject.findUnique({
      where: { id: "pso-privileged" },
      include: { appliesTo: { select: { id: true } } },
    });
    expect(pso?.precedence).toBe(1);
    expect(pso?.minPwdLength).toBe(14);
    expect(pso?.maxPwdAgeMs).toBe(BigInt(30 * 24 * 60 * 60 * 1000));
    expect(pso?.appliesTo.map((o) => o.id)).toEqual(["group-512"]);
  });

  it("makes Administrator a member of Domain Admins so the PSO reaches it", async () => {
    const gm = await app.prisma.groupMember.findFirst({
      where: { groupId: "group-512", memberId: "user-administrator" },
    });
    expect(gm).not.toBeNull();
  });
});