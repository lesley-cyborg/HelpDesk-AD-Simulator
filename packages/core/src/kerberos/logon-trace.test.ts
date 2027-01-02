import { describe, expect, it } from "vitest";
import { dcLocatorName, type DnsServerView, type ServiceLookup } from "../dns/dns.js";
import { KERBEROS_POLICY, type Ticket } from "./kerberos.js";
import { buildLogonTrace, type LogonTraceInput, type TracePorts } from "./logon-trace.js";

const T0 = 1_800_000_000_000;
const MIN = 60 * 1000;
const HOUR = 60 * MIN;
const DOMAIN = "novatide.local";
const DC01 = "nvt-dc01.novatide.local";
const DC02 = "nvt-dc02.novatide.local";
const LOCATOR = dcLocatorName(DOMAIN);

// Values confirmed from packages/shared/src/constants/ports.ts (AD_PORT).
const PORTS: TracePorts = { dns: 53, kerberos: 88, ldap: 389 };

function server(overrides: Partial<DnsServerView> = {}): DnsServerView {
  return {
    id: "dns-correct",
    reachable: true,
    zone: {
      domain: DOMAIN,
      a: [
        { name: DC01, address: "10.20.0.10" },
        { name: DC02, address: "10.20.0.11" },
      ],
      srv: [
        { name: LOCATOR, priority: 0, weight: 10, port: 389, target: DC01 },
        { name: LOCATOR, priority: 0, weight: 10, port: 389, target: DC02 },
      ],
    },
    ...overrides,
  };
}

function dns(overrides: Partial<ServiceLookup> = {}): ServiceLookup {
  return {
    server: server(),
    serviceName: LOCATOR,
    availableTargets: new Set([DC01, DC02]),
    randomInt: () => 0,
    ...overrides,
  };
}

function input(overrides: Partial<LogonTraceInput> = {}): LogonTraceInput {
  return {
    nowMs: T0,
    clientTimeMs: T0,
    serverTimeMs: T0,
    dns: dns(),
    preAuthValid: true,
    accountDisabled: false,
    accountLocked: false,
    accountExpiresAtMs: null,
    spnKnown: true,
    existingTgt: null,
    ports: PORTS,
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

describe("logon trace — happy path", () => {
  it("walks DNS, AS-REQ, TGS-REQ and LDAP bind in order", () => {
    const trace = buildLogonTrace(input());
    expect(trace.succeeded).toBe(true);
    expect(trace.failedStepId).toBeNull();
    expect(trace.steps.map((s) => s.id)).toEqual([
      "dns-srv",
      "as-req",
      "tgs-req",
      "ldap-bind",
    ]);
    expect(trace.steps.every((s) => s.outcome === "ok")).toBe(true);
    expect(trace.target).toBe(DC01);
    expect(trace.address).toBe("10.20.0.10");
  });

  it("labels each step with its standard port", () => {
    const trace = buildLogonTrace(input());
    expect(trace.steps.map((s) => s.port)).toEqual([53, 88, 88, 389]);
  });
});

describe("logon trace — DNS failures stop before Kerberos", () => {
  it("fails at the SRV step when pointed at a wrong DNS server", () => {
    const trace = buildLogonTrace(
      input({ dns: dns({ server: server({ id: "dns-wrong", zone: null }) }) }),
    );
    expect(trace.succeeded).toBe(false);
    expect(trace.failedStepId).toBe("dns-srv");
    expect(trace.reason).toBe("not-authoritative");
    expect(trace.steps).toHaveLength(1);
    expect(trace.target).toBeNull();
  });

  it("fails at the SRV step when the DNS server is unreachable", () => {
    const trace = buildLogonTrace(
      input({ dns: dns({ server: server({ reachable: false }) }) }),
    );
    expect(trace.failedStepId).toBe("dns-srv");
    expect(trace.reason).toBe("dns-unreachable");
  });

  it("fails at the SRV step when both DCs are down", () => {
    const trace = buildLogonTrace(
      input({ dns: dns({ availableTargets: new Set<string>() }) }),
    );
    expect(trace.failedStepId).toBe("dns-srv");
    expect(trace.reason).toBe("no-available-target");
  });

  it("still completes via the surviving DC when one is down", () => {
    const trace = buildLogonTrace(
      input({ dns: dns({ availableTargets: new Set([DC02]) }) }),
    );
    expect(trace.succeeded).toBe(true);
    expect(trace.target).toBe(DC02);
    expect(trace.address).toBe("10.20.0.11");
  });
});

describe("logon trace — Kerberos failures keep the located DC", () => {
  it("fails at AS-REQ when clock skew exceeds five minutes", () => {
    const trace = buildLogonTrace(input({ clientTimeMs: T0 + 6 * MIN }));
    expect(trace.failedStepId).toBe("as-req");
    expect(trace.reason).toBe("clock-skew");
    expect(trace.steps[0]!.outcome).toBe("ok");
    expect(trace.steps).toHaveLength(2);
    // We found the DC; authentication is what broke.
    expect(trace.target).toBe(DC01);
  });

  it("tolerates skew of exactly five minutes", () => {
    expect(buildLogonTrace(input({ clientTimeMs: T0 + 5 * MIN })).succeeded).toBe(true);
  });

  it("fails at AS-REQ on bad pre-authentication", () => {
    const trace = buildLogonTrace(input({ preAuthValid: false }));
    expect(trace.failedStepId).toBe("as-req");
    expect(trace.reason).toBe("preauth-failed");
  });

  it("fails at AS-REQ for a locked account", () => {
    const trace = buildLogonTrace(input({ accountLocked: true }));
    expect(trace.reason).toBe("account-locked");
  });

  it("fails at TGS-REQ when the SPN is unknown", () => {
    const trace = buildLogonTrace(input({ spnKnown: false }));
    expect(trace.failedStepId).toBe("tgs-req");
    expect(trace.reason).toBe("spn-not-found");
    expect(trace.steps).toHaveLength(3);
  });
});

describe("logon trace — cached TGT behaviour", () => {
  it("skips AS-REQ while the cached TGT is still valid", () => {
    const trace = buildLogonTrace(
      input({ nowMs: T0 + HOUR, existingTgt: tgtAt(T0) }),
    );
    expect(trace.succeeded).toBe(true);
    const asReq = trace.steps.find((s) => s.id === "as-req");
    expect(asReq!.outcome).toBe("skipped");
    expect(asReq!.detail).toContain("no re-authentication");
  });

  it("forces re-authentication once the cached TGT has expired", () => {
    const trace = buildLogonTrace(
      input({ nowMs: T0 + 11 * HOUR, existingTgt: tgtAt(T0) }),
    );
    expect(trace.succeeded).toBe(true);
    const asReq = trace.steps.find((s) => s.id === "as-req");
    expect(asReq!.outcome).toBe("ok");
    expect(asReq!.detail).toContain("re-authentication required");
  });

  it("fails the forced re-authentication when the password is now wrong", () => {
    const trace = buildLogonTrace(
      input({
        nowMs: T0 + 11 * HOUR,
        existingTgt: tgtAt(T0),
        preAuthValid: false,
      }),
    );
    expect(trace.failedStepId).toBe("as-req");
    expect(trace.reason).toBe("preauth-failed");
    expect(trace.steps[1]!.detail).toContain("re-authentication required");
  });
});