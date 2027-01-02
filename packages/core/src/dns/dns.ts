/**
 * Simulated DNS semantics — no resolver, no wire protocol.
 * SRV selection follows RFC 2782: lowest priority first, then weighted choice
 * within a priority. Ports live on the SRV record itself, as in real DNS.
 */

export interface ARecord {
  name: string;
  address: string;
}

export interface SrvRecord {
  /** Fully-qualified service name, e.g. _ldap._tcp.dc._msdcs.novatide.local */
  name: string;
  priority: number;
  weight: number;
  port: number;
  target: string;
}

export interface DnsZone {
  domain: string;
  a: readonly ARecord[];
  srv: readonly SrvRecord[];
}

export interface DnsServerView {
  id: string;
  reachable: boolean;
  /** null when this server does not host the domain's zone. */
  zone: DnsZone | null;
}

/**
 * Injected rather than importing the RNG module, so ordering stays a pure
 * function and tests can pin it. The server adapts its seeded Rng to this.
 */
export type RandomInt = (maxExclusive: number) => number;

export type DnsFailure =
  | "dns-unreachable"
  | "not-authoritative"
  | "srv-not-found"
  | "no-available-target"
  | "address-unresolved";

export type DnsResult<T> =
  | { ok: true; value: T }
  | { ok: false; reason: DnsFailure; message: string };

function fail(
  reason: DnsFailure,
  message: string,
): { ok: false; reason: DnsFailure; message: string } {
  return { ok: false, reason, message };
}

/** The DC-locator name AD clients query to find any domain controller. */
export function dcLocatorName(domain: string): string {
  return `_ldap._tcp.dc._msdcs.${domain}`;
}

export function kerberosServiceName(domain: string): string {
  return `_kerberos._tcp.${domain}`;
}

export function globalCatalogServiceName(domain: string): string {
  return `_gc._tcp.${domain}`;
}

/**
 * RFC 2782 ordering. Priority ascending; within a priority, repeatedly pick by
 * running-sum of weights. A weight-0 record is only chosen when the roll lands
 * on its boundary, which is the "very small chance" the RFC describes.
 * When every weight is 0 the RFC leaves order undefined; we keep input order so
 * runs stay deterministic.
 */
export function orderSrvRecords(
  records: readonly SrvRecord[],
  randomInt: RandomInt,
): SrvRecord[] {
  const groups = new Map<number, SrvRecord[]>();
  for (const record of records) {
    const bucket = groups.get(record.priority);
    if (bucket) bucket.push(record);
    else groups.set(record.priority, [record]);
  }

  const ordered: SrvRecord[] = [];
  for (const priority of [...groups.keys()].sort((a, b) => a - b)) {
    const pool = [...groups.get(priority)!];
    while (pool.length > 0) {
      const total = pool.reduce((sum, r) => sum + r.weight, 0);
      if (total === 0) {
        ordered.push(...pool);
        break;
      }
      const roll = randomInt(total + 1);
      let running = 0;
      let chosen = 0;
      for (let i = 0; i < pool.length; i++) {
        running += pool[i]!.weight;
        if (running >= roll) {
          chosen = i;
          break;
        }
      }
      ordered.push(pool.splice(chosen, 1)[0]!);
    }
  }
  return ordered;
}

export interface ServiceLookup {
  server: DnsServerView;
  serviceName: string;
  /** Targets currently able to serve — DCs that are up. */
  availableTargets: ReadonlySet<string>;
  randomInt: RandomInt;
}

export interface SrvCandidate {
  target: string;
  priority: number;
  weight: number;
  port: number;
}

export interface ResolvedService {
  target: string;
  address: string;
  port: number;
  /** Full ordered list, so the trace can show what was considered. */
  candidates: SrvCandidate[];
}

/**
 * Resolve a service to a reachable address. A real client walks the ordered
 * list and tries the next entry on failure, so unavailable targets and targets
 * with no A record are skipped rather than aborting the whole lookup.
 */
export function resolveService(input: ServiceLookup): DnsResult<ResolvedService> {
  if (!input.server.reachable) {
    return fail("dns-unreachable", `DNS server ${input.server.id} did not answer`);
  }
  const zone = input.server.zone;
  if (zone === null) {
    return fail(
      "not-authoritative",
      `DNS server ${input.server.id} does not host this zone — the client cannot locate AD`,
    );
  }

  const matches = zone.srv.filter((r) => r.name === input.serviceName);
  if (matches.length === 0) {
    return fail("srv-not-found", `No SRV record for ${input.serviceName}`);
  }

  const ordered = orderSrvRecords(matches, input.randomInt);
  const candidates: SrvCandidate[] = ordered.map((r) => ({
    target: r.target,
    priority: r.priority,
    weight: r.weight,
    port: r.port,
  }));

  let sawAvailableTarget = false;
  for (const record of ordered) {
    if (!input.availableTargets.has(record.target)) continue;
    sawAvailableTarget = true;
    const a = zone.a.find((r) => r.name === record.target);
    if (!a) continue;
    return {
      ok: true,
      value: {
        target: record.target,
        address: a.address,
        port: record.port,
        candidates,
      },
    };
  }

  if (sawAvailableTarget) {
    return fail(
      "address-unresolved",
      `SRV targets for ${input.serviceName} have no A record`,
    );
  }
  return fail(
    "no-available-target",
    `Every target for ${input.serviceName} is down`,
  );
}