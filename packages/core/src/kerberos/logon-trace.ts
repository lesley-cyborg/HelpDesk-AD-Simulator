import { resolveService, type ServiceLookup } from "../dns/dns.js";
import {
  isTicketExpired,
  issueServiceTicket,
  issueTgt,
  ticketExpiresAt,
  type Ticket,
} from "./kerberos.js";

/**
 * The four conversations a domain logon actually performs. Each fails for its
 * own reason, so the trace records which step broke rather than "logon failed".
 */
export type TraceStepId = "dns-srv" | "as-req" | "tgs-req" | "ldap-bind";

export type TraceOutcome = "ok" | "failed" | "skipped";

export interface TraceStep {
  id: TraceStepId;
  label: string;
  /** Standard port for this conversation, or null when not port-bearing. */
  port: number | null;
  outcome: TraceOutcome;
  detail: string;
}

/**
 * Injected rather than imported so this module stays dependency-free.
 * The server supplies these from shared's AD_PORT.
 */
export interface TracePorts {
  dns: number;
  kerberos: number;
  ldap: number;
}

export interface LogonTraceInput {
  nowMs: number;
  clientTimeMs: number;
  serverTimeMs: number;
  dns: ServiceLookup;
  preAuthValid: boolean;
  accountDisabled: boolean;
  accountLocked: boolean;
  accountExpiresAtMs: number | null;
  spnKnown: boolean;
  /** A cached TGT, if the client already has one. */
  existingTgt?: Ticket | null;
  ports: TracePorts;
}

export interface LogonTrace {
  steps: TraceStep[];
  succeeded: boolean;
  failedStepId: TraceStepId | null;
  reason: string | null;
  /** The DC we located, even if a later step failed. */
  target: string | null;
  address: string | null;
}

export function buildLogonTrace(input: LogonTraceInput): LogonTrace {
  const steps: TraceStep[] = [];
  const { ports } = input;
  let target: string | null = null;
  let address: string | null = null;

  const stop = (failedStepId: TraceStepId, reason: string): LogonTrace => ({
    steps,
    succeeded: false,
    failedStepId,
    reason,
    target,
    address,
  });

  // --- 1. DNS: locate a domain controller -----------------------------------
  const dnsLabel = `DNS SRV lookup ${input.dns.serviceName}`;
  const located = resolveService(input.dns);
  if (!located.ok) {
    steps.push({
      id: "dns-srv",
      label: dnsLabel,
      port: ports.dns,
      outcome: "failed",
      detail: located.message,
    });
    return stop("dns-srv", located.reason);
  }
  target = located.value.target;
  address = located.value.address;
  steps.push({
    id: "dns-srv",
    label: dnsLabel,
    port: ports.dns,
    outcome: "ok",
    detail: `${located.value.target} -> ${located.value.address}:${located.value.port}`,
  });

  // --- 2. Kerberos AS-REQ: prove identity, get a TGT ------------------------
  const cached = input.existingTgt ?? null;
  let tgt: Ticket;
  if (cached !== null && !isTicketExpired(cached, input.nowMs)) {
    steps.push({
      id: "as-req",
      label: "AS-REQ (TGT)",
      port: ports.kerberos,
      outcome: "skipped",
      detail: `Cached TGT valid until ${ticketExpiresAt(cached)} — no re-authentication needed`,
    });
    tgt = cached;
  } else {
    // An expired TGT cannot be silently reused: the client must authenticate
    // again. This is the observable form of "expired TGT forces re-auth".
    const reauthNote =
      cached !== null
        ? `Cached TGT expired at ${ticketExpiresAt(cached)}; re-authentication required. `
        : "";
    const issued = issueTgt({
      nowMs: input.nowMs,
      clientTimeMs: input.clientTimeMs,
      serverTimeMs: input.serverTimeMs,
      preAuthValid: input.preAuthValid,
      accountDisabled: input.accountDisabled,
      accountLocked: input.accountLocked,
      accountExpiresAtMs: input.accountExpiresAtMs,
    });
    if (!issued.ok) {
      steps.push({
        id: "as-req",
        label: "AS-REQ (TGT)",
        port: ports.kerberos,
        outcome: "failed",
        detail: reauthNote + issued.message,
      });
      return stop("as-req", issued.reason);
    }
    tgt = issued.value;
    steps.push({
      id: "as-req",
      label: "AS-REQ (TGT)",
      port: ports.kerberos,
      outcome: "ok",
      detail: `${reauthNote}TGT issued, expires at ${ticketExpiresAt(tgt)}`,
    });
  }

  // --- 3. Kerberos TGS-REQ: exchange the TGT for a service ticket -----------
  const service = issueServiceTicket({
    nowMs: input.nowMs,
    clientTimeMs: input.clientTimeMs,
    serverTimeMs: input.serverTimeMs,
    tgt,
    spnKnown: input.spnKnown,
  });
  if (!service.ok) {
    steps.push({
      id: "tgs-req",
      label: "TGS-REQ (service ticket)",
      port: ports.kerberos,
      outcome: "failed",
      detail: service.message,
    });
    return stop("tgs-req", service.reason);
  }
  steps.push({
    id: "tgs-req",
    label: "TGS-REQ (service ticket)",
    port: ports.kerberos,
    outcome: "ok",
    detail: `Service ticket issued, lifetime ${Math.round(service.value.lifetimeMs / 60_000)} min`,
  });

  // --- 4. LDAP: bind and read the directory ---------------------------------
  steps.push({
    id: "ldap-bind",
    label: "LDAP simple bind",
    port: ports.ldap,
    outcome: "ok",
    detail: `Bound to ${target}`,
  });

  return { steps, succeeded: true, failedStepId: null, reason: null, target, address };
}