// Pure Group Policy precedence engine (LSDU-O). No DB, no HTTP, no clock reads.
// [SIMPLIFIED] Local and Site levels are not simulated (single-domain lab; sites
// are P2c/P6 scope). Chain is Domain -> OU(top) -> ... -> OU(object's own).
// [VERIFY] When two ENFORCED links at different levels conflict we process the
// deeper one last (it wins). Enforced-beats-Block is documented by Microsoft;
// enforced-vs-enforced ordering is our labeled assumption.

export type SecurityPermission = "allow" | "deny";

export interface SecurityFilterEntry {
  principalId: string;
  permission: SecurityPermission;
}

export interface GpoInput {
  id: string;
  name: string;
  enabled: boolean;
  versionNumber: number;
  securityFilter: readonly SecurityFilterEntry[]; // empty = Authenticated Users
}

export interface GpoLinkInput {
  id: string;
  gpoId: string;
  containerId: string;
  linkOrder: number; // 1 = highest precedence within its container
  enforced: boolean;
  enabled: boolean;
}

export interface ContainerChain {
  containerIds: readonly string[]; // domain root first, object's container last
  blockInheritance?: Readonly<Record<string, boolean>>;
}

export interface TargetToken {
  principalIds: readonly string[]; // user/computer id + effective group ids
}

export type RsopSkipReason =
  | "disabled-gpo"
  | "disabled-link"
  | "blocked"
  | "denied"
  | "not-allowed";

export interface RsopEntry {
  gpoId: string;
  gpoName: string;
  linkId: string;
  containerId: string;
  versionNumber: number;
  enforced: boolean;
  applied: boolean;
  skipReason: RsopSkipReason | null;
}

export interface RsopResult {
  entries: RsopEntry[];   // processing order, first -> last
  appliedOrder: string[]; // gpo ids, low -> high precedence (LAST wins)
  winningGpoId: string | null;
}

export function evaluateRsop(
  gpos: readonly GpoInput[],
  links: readonly GpoLinkInput[],
  chain: ContainerChain,
  token: TargetToken,
): RsopResult {
  const gpoById = new Map(gpos.map((g) => [g.id, g]));
  const levelOf = new Map(chain.containerIds.map((id, idx) => [id, idx]));
  const block = chain.blockInheritance ?? {};

  const candidates = links.filter((l) => levelOf.has(l.containerId));

  // LSDU-O: levels top->bottom; within a level, higher linkOrder number first so
  // linkOrder 1 is processed last (and wins its container).
  const lsdo = [...candidates].sort((a, b) => {
    const la = levelOf.get(a.containerId)!;
    const lb = levelOf.get(b.containerId)!;
    if (la !== lb) return la - lb;
    return b.linkOrder - a.linkOrder;
  });

  // Enforced links are processed after every non-enforced link.
  const processing = [...lsdo.filter((l) => !l.enforced), ...lsdo.filter((l) => l.enforced)];

  const principals = new Set(token.principalIds);
  const entries: RsopEntry[] = [];
  const appliedOrder: string[] = [];

  for (const link of processing) {
    const gpo = gpoById.get(link.gpoId);
    const base: RsopEntry = {
      gpoId: link.gpoId,
      gpoName: gpo?.name ?? link.gpoId,
      linkId: link.id,
      containerId: link.containerId,
      versionNumber: gpo?.versionNumber ?? 0,
      enforced: link.enforced,
      applied: false,
      skipReason: null,
    };
    const skip = (reason: RsopSkipReason) => entries.push({ ...base, skipReason: reason });

    if (!gpo) { skip("not-allowed"); continue; }
    if (!link.enabled) { skip("disabled-link"); continue; }
    if (!gpo.enabled) { skip("disabled-gpo"); continue; }

    // Block Inheritance: any DEEPER container in the chain with the flag blocks
    // links from ancestors above it — unless the link is Enforced.
    const linkLevel = levelOf.get(link.containerId)!;
    const blockedBelow = chain.containerIds.some((_, idx) => idx > linkLevel && block[chain.containerIds[idx]!] === true);
    if (blockedBelow && !link.enforced) { skip("blocked"); continue; }

    // Security filtering: explicit deny beats allow; empty filter = Authenticated Users.
    const denied = gpo.securityFilter.some((f) => f.permission === "deny" && principals.has(f.principalId));
    const allowed = gpo.securityFilter.length === 0
      ? true
      : gpo.securityFilter.some((f) => f.permission === "allow" && principals.has(f.principalId));
    if (denied) { skip("denied"); continue; }
    if (!allowed) { skip("not-allowed"); continue; }

    entries.push({ ...base, applied: true });
    appliedOrder.push(link.gpoId);
  }

  return {
    entries,
    appliedOrder,
    winningGpoId: appliedOrder.length > 0 ? appliedOrder[appliedOrder.length - 1]! : null,
  };
}

// Refresh cadence: workstations/servers 90 min +/- 30 min random offset; DCs 5 min.
export const REFRESH_BASE_MS = 90 * 60 * 1000;
export const REFRESH_OFFSET_MS = 30 * 60 * 1000;
export const DC_REFRESH_MS = 5 * 60 * 1000;

export function nextRefreshDelayMs(isDomainController: boolean, random: () => number): number {
  if (isDomainController) return DC_REFRESH_MS;
  // Maps random [0, 1] to offset [-OFFSET, +OFFSET] exactly.
  const offset = Math.round((random() * 2 - 1) * REFRESH_OFFSET_MS);
  return REFRESH_BASE_MS + offset;
}