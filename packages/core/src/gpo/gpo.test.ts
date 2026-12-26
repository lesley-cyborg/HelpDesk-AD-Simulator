import { describe, expect, it } from "vitest";
import {
  DC_REFRESH_MS,
  REFRESH_BASE_MS,
  REFRESH_OFFSET_MS,
  evaluateRsop,
  nextRefreshDelayMs,
  type GpoInput,
  type GpoLinkInput,
} from "./gpo";

const gpo = (id: string, over: Partial<GpoInput> = {}): GpoInput => ({
  id, name: id, enabled: true, versionNumber: 1, securityFilter: [], ...over,
});
const link = (id: string, gpoId: string, containerId: string, linkOrder = 1, over: Partial<GpoLinkInput> = {}): GpoLinkInput => ({
  id, gpoId, containerId, linkOrder, enforced: false, enabled: true, ...over,
});

const CHAIN = { containerIds: ["domain", "ou-parent", "ou-child"] as const };
const TOKEN = { principalIds: ["user1", "group-everyone"] as const };

describe("LSDOU precedence", () => {
  it("applies Domain -> parent OU -> child OU, deepest wins", () => {
    const r = evaluateRsop(
      [gpo("g-domain"), gpo("g-parent"), gpo("g-child")],
      [link("l1", "g-domain", "domain"), link("l2", "g-parent", "ou-parent"), link("l3", "g-child", "ou-child")],
      CHAIN, TOKEN,
    );
    expect(r.appliedOrder).toEqual(["g-domain", "g-parent", "g-child"]);
    expect(r.winningGpoId).toBe("g-child");
  });

  it("link order 1 is processed last within a container", () => {
    const r = evaluateRsop(
      [gpo("g-a"), gpo("g-b")],
      [link("l1", "g-a", "ou-child", 1), link("l2", "g-b", "ou-child", 2)],
      CHAIN, TOKEN,
    );
    expect(r.appliedOrder).toEqual(["g-b", "g-a"]);
    expect(r.winningGpoId).toBe("g-a");
  });

  it("ignores links on containers outside the target chain", () => {
    const r = evaluateRsop(
      [gpo("g-other")],
      [link("l1", "g-other", "ou-unrelated")],
      CHAIN, TOKEN,
    );
    expect(r.appliedOrder).toEqual([]);
    expect(r.entries).toHaveLength(0);
  });
});

describe("Block Inheritance vs Enforced", () => {
  const blockedChain = { containerIds: CHAIN.containerIds, blockInheritance: { "ou-child": true } };

  it("blocks ancestor links when the object's OU blocks inheritance", () => {
    const r = evaluateRsop(
      [gpo("g-domain"), gpo("g-parent"), gpo("g-child")],
      [link("l1", "g-domain", "domain"), link("l2", "g-parent", "ou-parent"), link("l3", "g-child", "ou-child")],
      blockedChain, TOKEN,
    );
    expect(r.entries.filter((e) => e.skipReason === "blocked").map((e) => e.gpoId)).toEqual(["g-domain", "g-parent"]);
    expect(r.appliedOrder).toEqual(["g-child"]);
  });

  it("Enforced beats Block Inheritance", () => {
    const r = evaluateRsop(
      [gpo("g-domain"), gpo("g-child")],
      [link("l1", "g-domain", "domain", 1, { enforced: true }), link("l3", "g-child", "ou-child")],
      blockedChain, TOKEN,
    );
    expect(r.appliedOrder).toEqual(["g-child", "g-domain"]); // enforced processed last
    expect(r.winningGpoId).toBe("g-domain");
  });

  it("enforced-vs-enforced: deeper link wins [ASSUMPTION, VERIFY on lab DC]", () => {
    const r = evaluateRsop(
      [gpo("g-domain"), gpo("g-child")],
      [link("l1", "g-domain", "domain", 1, { enforced: true }), link("l3", "g-child", "ou-child", 1, { enforced: true })],
      CHAIN, TOKEN,
    );
    expect(r.appliedOrder).toEqual(["g-domain", "g-child"]);
    expect(r.winningGpoId).toBe("g-child");
  });
});

describe("security filtering", () => {
  it("excludes a GPO whose allow-list misses the token", () => {
    const r = evaluateRsop(
      [gpo("g-fin", { securityFilter: [{ principalId: "group-finance", permission: "allow" }] })],
      [link("l1", "g-fin", "domain")],
      CHAIN, TOKEN,
    );
    expect(r.entries[0]?.skipReason).toBe("not-allowed");
    expect(r.appliedOrder).toEqual([]);
  });

  it("deny beats allow", () => {
    const r = evaluateRsop(
      [gpo("g-x", { securityFilter: [
        { principalId: "group-everyone", permission: "allow" },
        { principalId: "user1", permission: "deny" },
      ] })],
      [link("l1", "g-x", "domain")],
      CHAIN, TOKEN,
    );
    expect(r.entries[0]?.skipReason).toBe("denied");
  });

  it("empty filter means Authenticated Users", () => {
    const r = evaluateRsop([gpo("g-open")], [link("l1", "g-open", "domain")], CHAIN, TOKEN);
    expect(r.appliedOrder).toEqual(["g-open"]);
  });
});

describe("enablement + version", () => {
  it("skips disabled GPOs and disabled links with distinct reasons", () => {
    const r = evaluateRsop(
      [gpo("g-off", { enabled: false }), gpo("g-on")],
      [link("l1", "g-off", "domain"), link("l2", "g-on", "domain", 2, { enabled: false })],
      CHAIN, TOKEN,
    );
    // linkOrder 2 is processed before linkOrder 1 within the same container
    expect(r.entries.map((e) => e.skipReason)).toEqual(["disabled-link", "disabled-gpo"]);

  });

  it("carries versionNumber into the RSoP entry", () => {
    const r = evaluateRsop([gpo("g-v", { versionNumber: 7 })], [link("l1", "g-v", "domain")], CHAIN, TOKEN);
    expect(r.entries[0]?.versionNumber).toBe(7);
  });
});

describe("refresh cadence", () => {
  it("DCs refresh every 5 minutes exactly", () => {
    expect(nextRefreshDelayMs(true, () => 0.5)).toBe(DC_REFRESH_MS);
  });

  it("workstations get 90 min +/- 30 min", () => {
    expect(nextRefreshDelayMs(false, () => 0)).toBe(REFRESH_BASE_MS - REFRESH_OFFSET_MS);
    expect(nextRefreshDelayMs(false, () => 1)).toBe(REFRESH_BASE_MS + REFRESH_OFFSET_MS);
    const mid = nextRefreshDelayMs(false, () => 0.5);
    expect(mid).toBeGreaterThanOrEqual(REFRESH_BASE_MS - REFRESH_OFFSET_MS);
    expect(mid).toBeLessThanOrEqual(REFRESH_BASE_MS + REFRESH_OFFSET_MS);
  });
});