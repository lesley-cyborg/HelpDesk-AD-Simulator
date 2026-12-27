import { describe, expect, it } from "vitest";
import {
  applySdProp,
  evaluateDelegation,
  ridOf,
  sdPropDue,
  SDPROP_INTERVAL_MS,
  tierViolation,
  type Ace,
  type DelegationContext,
} from "./delegation";

const FINANCE_CHAIN = ["obj-domain-root", "ou-novatide", "ou-employees", "ou-finance"];
const FINANCE_SUB_CHAIN = [...FINANCE_CHAIN, "ou-finance-sub"];
const SALES_CHAIN = ["obj-domain-root", "ou-novatide", "ou-employees", "ou-sales"];

function ctx(aces: readonly Ace[], protectedIds: readonly string[] = []): DelegationContext {
  return {
    aces,
    principalGroups: new Map([["hd.tier1", ["group-helpdesk"]]]),
    ancestorChain: new Map([
      ["user-fin", FINANCE_CHAIN],
      ["user-fin-sub", FINANCE_SUB_CHAIN],
      ["user-sales", SALES_CHAIN],
      ["user-admin", FINANCE_CHAIN],
    ]),
    protectedObjectIds: new Set(protectedIds),
  };
}

const allowReset: Ace = {
  id: "ace-1",
  principalId: "group-helpdesk",
  right: "resetPassword",
  scopeObjectId: "ou-finance",
  inherits: true,
};

describe("evaluateDelegation", () => {
  it("allows via an inherited ACE on an ancestor OU", () => {
    const d = evaluateDelegation(ctx([allowReset]), "hd.tier1", "resetPassword", "user-fin");
    expect(d.allowed).toBe(true);
    expect(d.aceId).toBe("ace-1");
  });

  it("inherits down to grandchild OUs", () => {
    expect(evaluateDelegation(ctx([allowReset]), "hd.tier1", "resetPassword", "user-fin-sub").allowed).toBe(true);
  });

  it("denies outside the delegated OU (no-ace)", () => {
    const d = evaluateDelegation(ctx([allowReset]), "hd.tier1", "resetPassword", "user-sales");
    expect(d.allowed).toBe(false);
    expect(d.reason).toBe("no-ace");
  });

  it("a non-inherited ACE stops at direct children", () => {
    const flat: Ace = { ...allowReset, id: "ace-flat", inherits: false };
    expect(evaluateDelegation(ctx([flat]), "hd.tier1", "resetPassword", "user-fin").allowed).toBe(true);
    expect(evaluateDelegation(ctx([flat]), "hd.tier1", "resetPassword", "user-fin-sub").reason).toBe("no-ace");
  });

  it("denies a protected account even with a matching ACE (SDProp)", () => {
    const d = evaluateDelegation(ctx([allowReset], ["user-admin"]), "hd.tier1", "resetPassword", "user-admin");
    expect(d.allowed).toBe(false);
    expect(d.reason).toBe("protected-account");
  });

  it("explicit deny beats allow", () => {
    const deny: Ace = { id: "ace-deny", principalId: "hd.tier1", right: "resetPassword", scopeObjectId: "ou-finance", inherits: false, deny: true };
    const d = evaluateDelegation(ctx([allowReset, deny]), "hd.tier1", "resetPassword", "user-fin");
    expect(d.allowed).toBe(false);
    expect(d.reason).toBe("explicit-deny");
  });

  it("rights are separate: reset ACE does not grant unlock", () => {
    expect(evaluateDelegation(ctx([allowReset]), "hd.tier1", "unlockAccount", "user-fin").reason).toBe("no-ace");
  });
});

describe("SDProp cadence and stamping", () => {
  it("runs at 60 minutes, not before", () => {
    expect(sdPropDue(SDPROP_INTERVAL_MS - 1, 0)).toBe(false);
    expect(sdPropDue(SDPROP_INTERVAL_MS, 0)).toBe(true);
  });

  it("stamps adminCount to 1", () => {
    expect(applySdProp(null)).toBe(1);
    expect(applySdProp(0)).toBe(1);
  });

  it("parses RIDs from SIDs", () => {
    expect(ridOf("S-1-5-21-1-2-3-512")).toBe(512);
  });
});

describe("tier model", () => {
  it("flags a Tier-0 credential on a lower-tier host", () => {
    expect(tierViolation({ credentialTier: 0, hostTier: 1 })).toBe(true);
    expect(tierViolation({ credentialTier: 0, hostTier: 2 })).toBe(true);
  });

  it("allows same-tier use", () => {
    expect(tierViolation({ credentialTier: 1, hostTier: 1 })).toBe(false);
  });
});