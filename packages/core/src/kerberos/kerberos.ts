/**
 * Simulated Kerberos semantics — no wire protocol, no crypto.
 * Values are the canonical ones from the project brief, not tunable defaults.
 */
export const KERBEROS_POLICY = {
  clockSkewToleranceMs: 5 * 60 * 1000,
  tgtLifetimeMs: 10 * 60 * 60 * 1000,
  tgtRenewWindowMs: 7 * 24 * 60 * 60 * 1000,
  serviceTicketLifetimeMs: 10 * 60 * 60 * 1000,
} as const;

export interface Ticket {
  issuedAtMs: number;
  lifetimeMs: number;
  /**
   * Absolute end of the renewal window, or null when the ticket is not
   * renewable. Renewing does NOT extend this — the window is measured from
   * the original authentication, which is what forces a fresh logon weekly.
   */
  renewUntilMs: number | null;
}

export type KerberosFailure =
  | "clock-skew"
  | "preauth-failed"
  | "account-disabled"
  | "account-locked"
  | "account-expired"
  | "spn-not-found"
  | "tgt-expired"
  | "renew-window-passed";

export type KerberosResult<T> =
  | { ok: true; value: T }
  | { ok: false; reason: KerberosFailure; message: string };

function fail(
  reason: KerberosFailure,
  message: string,
): { ok: false; reason: KerberosFailure; message: string } {
  return { ok: false, reason, message };
}

export function ticketExpiresAt(ticket: Ticket): number {
  return ticket.issuedAtMs + ticket.lifetimeMs;
}

/** At exactly the expiry instant the ticket is already dead. */
export function isTicketExpired(ticket: Ticket, nowMs: number): boolean {
  return nowMs >= ticketExpiresAt(ticket);
}

export function clockSkewMs(clientTimeMs: number, serverTimeMs: number): number {
  return Math.abs(clientTimeMs - serverTimeMs);
}

/** Exactly 5 minutes is tolerated; one millisecond more is not. */
export function clockSkewExceeded(clientTimeMs: number, serverTimeMs: number): boolean {
  return clockSkewMs(clientTimeMs, serverTimeMs) > KERBEROS_POLICY.clockSkewToleranceMs;
}

export function canRenew(ticket: Ticket, nowMs: number): boolean {
  return ticket.renewUntilMs !== null && nowMs < ticket.renewUntilMs;
}

export interface AsRequest {
  nowMs: number;
  clientTimeMs: number;
  serverTimeMs: number;
  preAuthValid: boolean;
  accountDisabled: boolean;
  accountLocked: boolean;
  /** [SIMPLIFIED] null = never expires. Real AD uses 0 / int64-max sentinels. */
  accountExpiresAtMs: number | null;
}

/**
 * AS-REQ -> TGT.
 * [ASSUMPTION] Check order: skew, then pre-authentication, then account state.
 * Pre-auth is verified before account restrictions so an unauthenticated
 * caller cannot probe which accounts exist or are locked.
 */
export function issueTgt(req: AsRequest): KerberosResult<Ticket> {
  if (clockSkewExceeded(req.clientTimeMs, req.serverTimeMs)) {
    return fail(
      "clock-skew",
      `Clock skew ${Math.round(clockSkewMs(req.clientTimeMs, req.serverTimeMs) / 1000)}s exceeds the 5 minute tolerance`,
    );
  }
  if (!req.preAuthValid) {
    // KRB error pre-auth failed, 0x18.
    return fail("preauth-failed", "Pre-authentication failed (bad password, 0x18)");
  }
  if (req.accountDisabled) return fail("account-disabled", "Account is disabled");
  if (req.accountLocked) return fail("account-locked", "Account is locked out");
  if (req.accountExpiresAtMs !== null && req.nowMs >= req.accountExpiresAtMs) {
    return fail("account-expired", "Account has expired");
  }

  return {
    ok: true,
    value: {
      issuedAtMs: req.nowMs,
      lifetimeMs: KERBEROS_POLICY.tgtLifetimeMs,
      renewUntilMs: req.nowMs + KERBEROS_POLICY.tgtRenewWindowMs,
    },
  };
}

/**
 * Renew a TGT inside its absolute 7-day window. The window does not slide:
 * a renewal issued on day 6 still expires its renewal rights on day 7.
 */
export function renewTgt(tgt: Ticket, nowMs: number): KerberosResult<Ticket> {
  if (tgt.renewUntilMs === null) {
    return fail("renew-window-passed", "Ticket is not renewable");
  }
  if (nowMs >= tgt.renewUntilMs) {
    return fail(
      "renew-window-passed",
      "Renewal window has passed — a fresh authentication is required",
    );
  }
  return {
    ok: true,
    value: {
      issuedAtMs: nowMs,
      lifetimeMs: KERBEROS_POLICY.tgtLifetimeMs,
      renewUntilMs: tgt.renewUntilMs,
    },
  };
}

export interface TgsRequest {
  nowMs: number;
  clientTimeMs: number;
  serverTimeMs: number;
  tgt: Ticket;
  spnKnown: boolean;
}

/**
 * TGS-REQ -> service ticket.
 * A service ticket can never outlive the TGT that authorised it, so its
 * lifetime is capped by the TGT's remaining validity.
 * [SIMPLIFIED] Service tickets carry the TGT's renewal window rather than
 * modelling the individual RENEWABLE flag.
 */
export function issueServiceTicket(req: TgsRequest): KerberosResult<Ticket> {
  if (clockSkewExceeded(req.clientTimeMs, req.serverTimeMs)) {
    return fail("clock-skew", "Clock skew exceeds the 5 minute tolerance");
  }
  if (isTicketExpired(req.tgt, req.nowMs)) {
    return fail("tgt-expired", "TGT has expired — re-authentication required");
  }
  if (!req.spnKnown) {
    return fail("spn-not-found", "Service principal name not found");
  }

  const tgtRemainingMs = ticketExpiresAt(req.tgt) - req.nowMs;
  return {
    ok: true,
    value: {
      issuedAtMs: req.nowMs,
      lifetimeMs: Math.min(KERBEROS_POLICY.serviceTicketLifetimeMs, tgtRemainingMs),
      renewUntilMs: req.tgt.renewUntilMs,
    },
  };
}