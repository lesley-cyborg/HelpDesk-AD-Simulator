import { describe, expect, it } from "vitest";
import {
  dcLocatorName,
  globalCatalogServiceName,
  kerberosServiceName,
  orderSrvRecords,
  resolveService,
  type DnsServerView,
  type RandomInt,
  type ServiceLookup,
  type SrvRecord,
} from "./dns.js";

const DOMAIN = "novatide.local";
const DC01 = "nvt-dc01.novatide.local";
const DC02 = "nvt-dc02.novatide.local";
const LOCATOR = dcLocatorName(DOMAIN);

/** Always take the first entry in the pool — pins the weighted choice. */
const pickFirst: RandomInt = () => 0;

function srv(overrides: Partial<SrvRecord> = {}): SrvRecord {
  return {
    name: LOCATOR,
    priority: 0,
    weight: 10,
    port: 389,
    target: DC01,
    ...overrides,
  };
}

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
      srv: [srv(), srv({ target: DC02, weight: 10 })],
    },
    ...overrides,
  };
}

function lookup(overrides: Partial<ServiceLookup> = {}): ServiceLookup {
  return {
    server: server(),
    serviceName: LOCATOR,
    availableTargets: new Set([DC01, DC02]),
    randomInt: pickFirst,
    ...overrides,
  };
}

describe("AD service lookup names", () => {
  it("builds the DC locator, Kerberos and Global Catalog names", () => {
    expect(dcLocatorName(DOMAIN)).toBe("_ldap._tcp.dc._msdcs.novatide.local");
    expect(kerberosServiceName(DOMAIN)).toBe("_kerberos._tcp.novatide.local");
    expect(globalCatalogServiceName(DOMAIN)).toBe("_gc._tcp.novatide.local");
  });
});

describe("SRV ordering (RFC 2782)", () => {
  it("puts lower priority numbers first", () => {
    const ordered = orderSrvRecords(
      [srv({ target: DC02, priority: 20 }), srv({ target: DC01, priority: 10 })],
      pickFirst,
    );
    expect(ordered.map((r) => r.target)).toEqual([DC01, DC02]);
  });

  it("prefers the heavier weight inside one priority", () => {
    const records = [
      srv({ target: DC01, weight: 1 }),
      srv({ target: DC02, weight: 9 }),
    ];
    // total 10, roll 5 lands inside DC02's range.
    const ordered = orderSrvRecords(records, () => 5);
    expect(ordered[0]!.target).toBe(DC02);
  });

  it("selects a weight-zero record only on the boundary roll", () => {
    const records = [
      srv({ target: DC01, weight: 0 }),
      srv({ target: DC02, weight: 10 }),
    ];
    expect(orderSrvRecords(records, () => 0)[0]!.target).toBe(DC01);
    expect(orderSrvRecords(records, () => 1)[0]!.target).toBe(DC02);
  });

  it("keeps input order when every weight is zero", () => {
    const ordered = orderSrvRecords(
      [srv({ target: DC01, weight: 0 }), srv({ target: DC02, weight: 0 })],
      pickFirst,
    );
    expect(ordered.map((r) => r.target)).toEqual([DC01, DC02]);
  });
});

describe("service resolution", () => {
  it("returns the address and SRV port of the chosen target", () => {
    const r = resolveService(lookup());
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.target).toBe(DC01);
    expect(r.value.address).toBe("10.20.0.10");
    expect(r.value.port).toBe(389);
  });

  it("exposes every ordered candidate for the trace view", () => {
    const r = resolveService(lookup());
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.candidates.map((c) => c.target)).toEqual([DC01, DC02]);
    expect(r.value.candidates[0]!.port).toBe(389);
  });

  it("fails when the configured DNS server is unreachable", () => {
    const r = resolveService(lookup({ server: server({ reachable: false }) }));
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.reason).toBe("dns-unreachable");
  });

  it("fails at the SRV step when pointed at a wrong DNS server", () => {
    const r = resolveService(lookup({ server: server({ id: "dns-wrong", zone: null }) }));
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.reason).toBe("not-authoritative");
  });

  it("fails when the zone has no such SRV name", () => {
    const r = resolveService(lookup({ serviceName: kerberosServiceName(DOMAIN) }));
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.reason).toBe("srv-not-found");
  });

  it("fails when every target is down", () => {
    const r = resolveService(lookup({ availableTargets: new Set<string>() }));
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.reason).toBe("no-available-target");
  });

  it("still resolves via the surviving DC when one is down", () => {
    const r = resolveService(lookup({ availableTargets: new Set([DC02]) }));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.target).toBe(DC02);
    expect(r.value.address).toBe("10.20.0.11");
  });

  it("skips an available target that has no A record", () => {
    const zone = {
      domain: DOMAIN,
      a: [{ name: DC02, address: "10.20.0.11" }],
      srv: [srv(), srv({ target: DC02 })],
    };
    const r = resolveService(lookup({ server: server({ zone }) }));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.target).toBe(DC02);
  });

  it("fails when no available target has an A record", () => {
    const zone = { domain: DOMAIN, a: [], srv: [srv()] };
    const r = resolveService(lookup({ server: server({ zone }) }));
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.reason).toBe("address-unresolved");
  });
});