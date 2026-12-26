import type { GroupInfo, GroupMembershipEdge, UserInfo } from "./types";

/**
 * Resolve the complete set of effective user/computer members of a group.
 *
 * Walks the membership graph recursively:
 *  - direct members that are not groups are collected,
 *  - members that are groups (they appear as a groupId in some edge) are expanded,
 *  - cycles are cut with a per-path set, diamonds are handled by memoization.
 */
export function resolveEffectiveMembers(
  groupId: string,
  edges: readonly GroupMembershipEdge[],
): Set<string> {
  const memo = new Map<string, Set<string>>();

  const walk = (id: string, path: Set<string>): Set<string> => {
    const cached = memo.get(id);
    if (cached) return cached;
    if (path.has(id)) return new Set(); // cycle: contribute nothing on this path
    path.add(id);

    const result = new Set<string>();
    for (const edge of edges) {
      if (edge.groupId !== id) continue;
      const memberIsGroup = edges.some((e) => e.groupId === edge.memberId);
      if (memberIsGroup) {
        for (const nested of walk(edge.memberId, path)) result.add(nested);
      } else {
        result.add(edge.memberId);
      }
    }

    path.delete(id);
    memo.set(id, result);
    return result;
  };

  return walk(groupId, new Set());
}

/**
 * All groups a user belongs to: direct + nested + implicit primary group.
 *
 * Group IDs are derived from the edges, so this works even when the caller has
 * no group metadata loaded. The `groups` map is only needed to resolve the
 * primary group by its RID (primaryGroupId stores a RID, membership is implicit).
 */
export function getUserMemberships(
  userId: string,
  edges: readonly GroupMembershipEdge[],
  user: UserInfo,
  groups: ReadonlyMap<string, GroupInfo>,
): string[] {
  const memberships = new Set<string>();

  // Direct memberships.
  for (const edge of edges) {
    if (edge.memberId === userId) memberships.add(edge.groupId);
  }

  // Nested memberships: any group whose effective member set contains the user.
  const groupIds = new Set<string>(edges.map((edge) => edge.groupId));
  for (const candidateGroupId of groupIds) {
    if (resolveEffectiveMembers(candidateGroupId, edges).has(userId)) {
      memberships.add(candidateGroupId);
    }
  }

  // Implicit primary-group membership (RID match on the group's objectSid).
  if (user.primaryGroupId !== null) {
    for (const group of groups.values()) {
      const rid = Number.parseInt(group.objectSid.split("-").pop() ?? "0", 10);
      if (rid === user.primaryGroupId) {
        memberships.add(group.id);
        break;
      }
    }
  }

  return Array.from(memberships);
}