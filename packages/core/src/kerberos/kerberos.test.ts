import { describe, expect, it } from "vitest";
import {
  KERBEROS_POLICY,
  canRenew,
  clockSkewExceeded,
  clockSkewMs,
  isTicketExpired,
  issueServiceTicket,
  issueTgt,
  renewTgt,
  ticketExpiresAt,
  type AsRequest,
  type Ticket,
} from "./kerberos.js";

const T0 = 1_800_000_000_000;
const MIN = 60 * 1000;
const HOUR = 60 * MIN;

function asRequest(overrides: Partial<AsRequest> = {}): AsRequest {
  return {
    nowMs: T0,
    clientTimeMs: T0,
    serverTimeMs: T0,
    preAuthValid: true,
    accountDisabled: false,
    accountLocked: false,
    accountExpiresAtMs: null,
    ...overrides,
  };
}

function tgtAt(issuedAtMs: number): Ticket {
  return {
    issuedAtMs,
    lifetimeMs: KERBEROS_POLICY.tgtLifetimeMs,
    renewUntilMs: issuedAtMs + KERBEROS_POLICY.tgtRenewWindowMs,
  };
}

describe("Kerberos policy constants", () => {
  it("uses the canonical lifetimes and skew tolerance", () => {
    expect(KERBEROS_POLICY.clockSkewToleranceMs).toBe(5 * MIN);
    expect(KERBEROS_POLICY.tgtLifetimeMs).toBe(10 * HOUR);
    expect(KERBEROS_POLICY.tgtRenewWindowMs).toBe(7 * 24 * HOUR);
    expect(KERBEROS_POLICY.serviceTicketLifetimeMs).toBe(10 * HOUR);
  });
});

describe("ticket lifetime", () => {
  it("is still valid one millisecond before expiry", () => {
    const t = tgtAt(T0);
    expect(isTicketExpired(t, ticketExpiresAt(t) - 1)).toBe(false);
  });

  it("is expired at exactly the expiry instant", () => {
    const t = tgtAt(T0);
    expect(isTicketExpired(t, ticketExpiresAt(t))).toBe(true);
  });
});

describe("clock skew", () => {
  it("tolerates exactly five minutes in either direction", () => {
    expect(clockSkewExceeded(T0 + 5 * MIN, T0)).toBe(false);
    expect(clockSkewExceeded(T0 - 5 * MIN, T0)).toBe(false);
    expect(clockSkewMs(T0 - 5 * MIN, T0)).toBe(5 * MIN);
  });

  it("rejects one millisecond beyond five minutes", () => {
    expect(clockSkewExceeded(T0 + 5 * MIN + 1, T0)).toBe(true);
  });
});

describe("AS-REQ -> TGT", () => {
  it("issues a ten-hour TGT with a seven-day renewal window", () => {
    const r = issueTgt(asRequest());
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.lifetimeMs).toBe(10 * HOUR);
    expect(r.value.renewUntilMs).toBe(T0 + 7 * 24 * HOUR);
  });

  it("fails on clock skew", () => {
    const r = issueTgt(asRequest({ clientTimeMs: T0 + 6 * MIN }));
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.reason).toBe("clock-skew");
  });

  it("fails on bad pre-authentication", () => {
    const r = issueTgt(asRequest({ preAuthValid: false }));
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.reason).toBe("preauth-failed");
    expect(r.message).toContain("0x18");
  });

  it("checks skew before pre-authentication", () => {
    const r = issueTgt(asRequest({ clientTimeMs: T0 + 6 * MIN, preAuthValid: false }));
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.reason).toBe("clock-skew");
  });

  it("checks pre-authentication before account state", () => {
    const r = issueTgt(asRequest({ preAuthValid: false, accountDisabled: true }));
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.reason).toBe("preauth-failed");
  });

  it("rejects disabled, locked and expired accounts distinctly", () => {
    const disabled = issueTgt(asRequest({ accountDisabled: true }));
    const locked = issueTgt(asRequest({ accountLocked: true }));
    const expired = issueTgt(asRequest({ accountExpiresAtMs: T0 - 1 }));
    expect(disabled.ok === false && disabled.reason).toBe("account-disabled");
    expect(locked.ok === false && locked.reason).toBe("account-locked");
    expect(expired.ok === false && expired.reason).toBe("account-expired");
  });

  it("treats a null expiry as never expires", () => {
    expect(issueTgt(asRequest({ accountExpiresAtMs: null })).ok).toBe(true);
  });
});

describe("TGT renewal", () => {
  it("renews inside the window without sliding the window", () => {
    const original = tgtAt(T0);
    const later = T0 + 6 * 24 * HOUR;
    const r = renewTgt(original, later);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.issuedAtMs).toBe(later);
    expect(r.value.renewUntilMs).toBe(original.renewUntilMs);
  });

  it("refuses renewal once the seven-day window has passed", () => {
    const original = tgtAt(T0);
    const r = renewTgt(original, T0 + 7 * 24 * HOUR);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.reason).toBe("renew-window-passed");
  });

  it("refuses to renew a non-renewable ticket", () => {
    const r = renewTgt({ issuedAtMs: T0, lifetimeMs: HOUR, renewUntilMs: null }, T0);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.reason).toBe("renew-window-passed");
  });

  it("reports renewability against the absolute window", () => {
    const t = tgtAt(T0);
    expect(canRenew(t, T0 + 6 * 24 * HOUR)).toBe(true);
    expect(canRenew(t, T0 + 7 * 24 * HOUR)).toBe(false);
  });
});

describe("TGS-REQ -> service ticket", () => {
  const base = { nowMs: T0, clientTimeMs: T0, serverTimeMs: T0, spnKnown: true };

  it("issues a ten-hour service ticket from a fresh TGT", () => {
    const r = issueServiceTicket({ ...base, tgt: tgtAt(T0) });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.lifetimeMs).toBe(10 * HOUR);
  });

  it("caps the service ticket at the TGT's remaining lifetime", () => {
    const tgt = tgtAt(T0);
    const r = issueServiceTicket({ ...base, nowMs: T0 + 9 * HOUR, tgt });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.lifetimeMs).toBe(1 * HOUR);
    expect(ticketExpiresAt(r.value)).toBe(ticketExpiresAt(tgt));
  });

  it("forces re-authentication when the TGT has expired", () => {
    const r = issueServiceTicket({ ...base, nowMs: T0 + 11 * HOUR, tgt: tgtAt(T0) });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.reason).toBe("tgt-expired");
  });

  it("fails when the SPN is unknown", () => {
    const r = issueServiceTicket({ ...base, tgt: tgtAt(T0), spnKnown: false });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.reason).toBe("spn-not-found");
  });

  it("checks TGT expiry before the SPN lookup", () => {
    const r = issueServiceTicket({
      ...base,
      nowMs: T0 + 11 * HOUR,
      tgt: tgtAt(T0),
      spnKnown: false,
    });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.reason).toBe("tgt-expired");
  });

  it("fails on clock skew before anything else", () => {
    const r = issueServiceTicket({
      ...base,
      clientTimeMs: T0 + 6 * MIN,
      nowMs: T0 + 11 * HOUR,
      tgt: tgtAt(T0),
    });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.reason).toBe("clock-skew");
  });
});