// LDAP search scope (RFC 4511 §4.5.1). Pure function — no DB, no HTTP, no clock.
// Combined with parseFilter/matchesFilter in the server endpoint to deliver:
//   scope + filter + attribute selection + size limit
//
// [SIMPLIFIED] no paged-results cookies; size limit is a hard cap matching real
// AD's default MaxPageSize of 1000.

export type SearchScope = "base" | "onelevel" | "subtree";

export const SEARCH_SCOPES: readonly SearchScope[] = ["base", "onelevel", "subtree"];

export function isSearchScope(value: unknown): value is SearchScope {
  return typeof value === "string" && (SEARCH_SCOPES as readonly string[]).includes(value);
}

interface HasIdAndParent {
  id: string;
  parentId: string | null | undefined;
}

/**
 * Return the subset of `entries` that fall within the given LDAP scope relative
 * to the base entry:
 *   base       → only the base entry itself
 *   onelevel   → direct children of the base (not the base)
 *   subtree    → the base entry and every descendant
 *
 * Parent chains are walked through `entries`, so `entries` must contain the
 * full directory (or at least every ancestor of every candidate).
 */
export function applyScope<T extends HasIdAndParent>(
  entries: readonly T[],
  baseId: string,
  scope: SearchScope,
): T[] {
  if (scope === "base") {
    return entries.filter((e) => e.id === baseId);
  }
  if (scope === "onelevel") {
    return entries.filter((e) => e.parentId === baseId);
  }
  // subtree: base + descendants. Walk each candidate's parent chain upward; if
  // any ancestor matches the base, it is in scope.
  const byId = new Map<string, T>(entries.map((e) => [e.id, e]));
  return entries.filter((candidate) => {
    if (candidate.id === baseId) return true;
    let current: T | undefined = candidate;
    while (current && current.parentId != null) {
      if (current.parentId === baseId) return true;
      current = byId.get(current.parentId);
    }
    return false;
  });
}