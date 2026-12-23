import { describe, expect, it } from "vitest";
import {
  DEFAULT_DOMAIN_POLICY,
  containsAccountName,
  containsFullNameToken,
  countCategories,
  evaluatePasswordChange,
  isPasswordExpired,
  type ChangeContext,
} from "./password-policy";

const DAY = 24 * 60 * 60 * 1000;
const NOW = 1_000_000_000_000;

function ctx(overrides: Partial<ChangeContext> = {}): ChangeContext {
  return {
    candidate: "Abcdef1",
    samAccountName: "jblake",
    displayName: "Jordan Blake",
    policy: DEFAULT_DOMAIN_POLICY,
    pwdLastSetMs: NOW - 10 * DAY,
    nowMs: NOW,
    isAdminReset: false,
    matchesHistory: false,
    ...overrides,
  };
}

describe("password policy defaults", () => {
  it("matches the real Default Domain Policy values", () => {
    expect(DEFAULT_DOMAIN_POLICY.historyLength).toBe(24);
    expect(DEFAULT_DOMAIN_POLICY.maxAgeMs).toBe(42 * DAY);
    expect(DEFAULT_DOMAIN_POLICY.minAgeMs).toBe(DAY);
    expect(DEFAULT_DOMAIN_POLICY.minLength).toBe(7);
    expect(DEFAULT_DOMAIN_POLICY.complexityEnabled).toBe(true);
  });
});

describe("length and complexity", () => {
  it("rejects a password shorter than the minimum", () => {
    const result = evaluatePasswordChange(ctx({ candidate: "Ab1!" }));
    expect(result).toEqual({ ok: false, reason: "too-short", message: expect.any(String) });
  });

  it("accepts exactly the minimum length with three categories", () => {
    expect(evaluatePasswordChange(ctx({ candidate: "Abcdef1" })).ok).toBe(true);
  });

  it("rejects only two categories", () => {
    const result = evaluatePasswordChange(ctx({ candidate: "Abcdefg" }));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe("complexity");
  });

  it("counts upper + lower + special as three categories", () => {
    expect(countCategories("Abcdef!")).toBe(3);
    expect(evaluatePasswordChange(ctx({ candidate: "Abcdef!" })).ok).toBe(true);
  });

  it("counts an uncased Unicode letter as the fifth category", () => {
    expect(countCategories("Ab1中")).toBe(4);
  });
});

describe("name rules", () => {
  it("rejects the account name case-insensitively", () => {
    const result = evaluatePasswordChange(ctx({ candidate: "XjBLAKE9!" }));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe("contains-account-name");
  });

  it("skips the account-name check when shorter than three characters", () => {
    expect(containsAccountName("Abcdef1", "ab")).toBe(false);
    expect(evaluatePasswordChange(ctx({ samAccountName: "ab" })).ok).toBe(true);
  });

  it("rejects a full-name token and ignores tokens under three characters", () => {
    expect(containsFullNameToken("Hagens123!", "Erin M. Hagens")).toBe(true);
    expect(containsFullNameToken("M12345a!", "Erin M. Hagens")).toBe(false);
    const result = evaluatePasswordChange(ctx({ displayName: "Erin M. Hagens", candidate: "Hagens123!" }));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe("contains-full-name");
  });
});

describe("age and history", () => {
  it("rejects a change inside the minimum age and allows it exactly at the boundary", () => {
    const recent = evaluatePasswordChange(ctx({ pwdLastSetMs: NOW - 1000 }));
    expect(recent.ok).toBe(false);
    if (!recent.ok) expect(recent.reason).toBe("min-age");
    expect(evaluatePasswordChange(ctx({ pwdLastSetMs: NOW - DAY })).ok).toBe(true);
  });

  it("rejects a password found in history", () => {
    const result = evaluatePasswordChange(ctx({ matchesHistory: true }));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe("history");
  });

  it("admin reset bypasses min age and history but still enforces complexity", () => {
    expect(evaluatePasswordChange(ctx({ isAdminReset: true, pwdLastSetMs: NOW - 1000, matchesHistory: true })).ok).toBe(true);
    const weak = evaluatePasswordChange(ctx({ isAdminReset: true, candidate: "Abcdefg" }));
    expect(weak.ok).toBe(false);
    if (!weak.ok) expect(weak.reason).toBe("complexity");
  });
});

describe("expiry", () => {
  it("expires only past the maximum age", () => {
    expect(isPasswordExpired(NOW - 42 * DAY, NOW, DEFAULT_DOMAIN_POLICY, false)).toBe(false);
    expect(isPasswordExpired(NOW - 42 * DAY - 1, NOW, DEFAULT_DOMAIN_POLICY, false)).toBe(true);
  });

  it("never expires with DONT_EXPIRE_PASSWORD, zero max age, or unset pwdLastSet", () => {
    expect(isPasswordExpired(NOW - 400 * DAY, NOW, DEFAULT_DOMAIN_POLICY, true)).toBe(false);
    expect(isPasswordExpired(NOW - 400 * DAY, NOW, { ...DEFAULT_DOMAIN_POLICY, maxAgeMs: 0 }, false)).toBe(false);
    expect(isPasswordExpired(0, NOW, DEFAULT_DOMAIN_POLICY, false)).toBe(false);
    expect(isPasswordExpired(null, NOW, DEFAULT_DOMAIN_POLICY, false)).toBe(false);
  });
});