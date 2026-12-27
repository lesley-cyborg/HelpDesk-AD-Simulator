// Pure ACL-style delegation, AdminSDHolder/SDProp consequences, and the tier
// model. No DB, no HTTP, no clock reads (callers pass epoch ms).

export type DelegationRight =
  | "resetPassword"
  | "unlockAccount"
  | "readProperties"
  | "writeProperties"
  | "manageGroupMembership";

export const DELEGATION_RIGHTS: readonly DelegationRight[] = [
  "resetPassword",
  "unlockAccount",
  "readProperties",
  "writeProperties",
  "manageGroupMembership",
] as const;

export interface Ace {
  id: string;
  principalId: string; // user or group granted/denied the right
  right: DelegationRight;
  scopeObjectId: string; // OU the ACE is set on
  inherits: boolean; // true = applies to descendants too
  deny?: boolean; // explicit deny outranks allow
}

export interface DelegationContext {
  aces: readonly Ace[];
  principalGroups: ReadonlyMap<string, readonly string[]>; // actor -> effective group ids
  ancestorChain: ReadonlyMap<string, readonly string[]>; // object -> [domainRoot .. parent]
  protectedObjectIds: ReadonlySet<string>; // adminCount=1 / protected-group members
}

export type DenyReason = "protected-account" | "explicit-deny" | "no-ace";

export interface DelegationDecision {
  allowed: boolean;
  reason: DenyReason | "ace";
  aceId: string | null;
}

/**
 * Evaluate whether `actorId` may exercise `right` on `targetObjectId`.
 * Order of precedence mirrors real AD:
 *  1. SDProp consequence — protected accounts are unreachable by OU delegation,
 *     no matter how correct the ACE looks.
 *  2. Explicit deny beats allow.
 *  3. An allow ACE whose scope covers the target (direct parent, or any
 *     ancestor when inherits).
 *  4. Otherwise: no ACE, denied.
 */
export function evaluateDelegation(
  ctx: DelegationContext,
  actorId: string,
  right: DelegationRight,
  targetObjectId: string,
): DelegationDecision {
  if (ctx.protectedObjectIds.has(targetObjectId)) {
    return { allowed: false, reason: "protected-account", aceId: null };
  }

  const chain = ctx.ancestorChain.get(targetObjectId) ?? [];
  const parent = chain.length > 0 ? chain[chain.length - 1] : null;
  const principals = [actorId, ...(ctx.principalGroups.get(actorId) ?? [])];

  const matching = ctx.aces.filter(
    (ace) =>
      ace.right === right &&
      principals.includes(ace.principalId) &&
      (ace.inherits ? chain.includes(ace.scopeObjectId) : ace.scopeObjectId === parent),
  );

  const deny = matching.find((ace) => ace.deny === true);
  if (deny) return { allowed: false, reason: "explicit-deny", aceId: deny.id };
  if (matching.length === 0) return { allowed: false, reason: "no-ace", aceId: null };
  return { allowed: true, reason: "ace", aceId: matching[0]!.id };
}

// ---- AdminSDHolder / SDProp -------------------------------------------------
// SDProp runs every 60 minutes on the PDC Emulator and re-stamps protected
// accounts: adminCount=1 and the ACL replaced by the AdminSDHolder template.
export const SDPROP_INTERVAL_MS = 60 * 60 * 1000;

export function sdPropDue(nowMs: number, lastRunMs: number): boolean {
  return nowMs - lastRunMs >= SDPROP_INTERVAL_MS;
}

/** RIDs whose members AdminSDHolder protects (PROJECT_BRIEF list). */
export const PROTECTED_RIDS: readonly number[] = [
  500, // Administrator
  502, // krbtgt
  512, // Domain Admins
  518, // Schema Admins
  519, // Enterprise Admins
  544, // Administrators
  548, // Account Operators
  549, // Server Operators
  550, // Print Operators
  551, // Backup Operators
] as const;

export function ridOf(objectSid: string): number {
  return Number.parseInt(objectSid.split("-").pop() ?? "0", 10);
}

/** SDProp overwrites adminCount to 1; the ACL replacement is modelled by
 *  putting the object into DelegationContext.protectedObjectIds. */
export function applySdProp(_previousAdminCount: number | null): number {
  return 1;
}

// ---- Tier model -------------------------------------------------------------
export type Tier = 0 | 1 | 2;

export interface TierUsage {
  credentialTier: Tier;
  hostTier: Tier;
}

/**
 * [ASSUMPTION] Microsoft's tier model isolates credentials per tier; we flag ANY
 * cross-tier use. The brief's acceptance case (Tier-0 credential on a lower-tier
 * host) is a subset of this rule.
 */
export function tierViolation(usage: TierUsage): boolean {
  return usage.credentialTier !== usage.hostTier;
}