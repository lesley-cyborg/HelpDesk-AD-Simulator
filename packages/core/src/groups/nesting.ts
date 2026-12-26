import { GroupScope, type GroupInfo } from "./types";
import { parseGroupType } from "./parser";

/**
 * Validate whether a member can be added to a group based on AD nesting rules.
 * 
 * Single-domain nesting rules:
 * - Global groups can contain: Users, Computers, other Global groups (same domain)
 * - Universal groups can contain: Users, Computers, Global groups, other Universal groups
 * - Domain Local groups can contain: Users, Computers, Global groups, Universal groups, other Domain Local groups
 * 
 * Cross-domain rules (simplified for single-domain lab):
 * - We only enforce scope compatibility, not domain boundaries
 * 
 * @param member - The object being added (user, computer, or group)
 * @param memberIsGroup - Whether the member is a group (vs user/computer)
 * @param container - The group that will contain the member
 * @returns true if nesting is allowed, false otherwise
 */
export function canNest(
  member: GroupInfo | null, // null if member is user/computer
  memberIsGroup: boolean,
  container: GroupInfo
): boolean {
  const containerInfo = parseGroupType(container.groupType);
  
  // Users and computers can be added to any group type
  if (!memberIsGroup) {
    return true;
  }
  
  // Member is a group - check scope compatibility
  if (!member) {
    throw new Error("Member group info required when memberIsGroup is true");
  }
  
  const memberInfo = parseGroupType(member.groupType);
  
  switch (containerInfo.scope) {
    case GroupScope.Global:
      // Global can only contain Global groups
      return memberInfo.scope === GroupScope.Global;
      
    case GroupScope.Universal:
      // Universal can contain Global or Universal
      return memberInfo.scope === GroupScope.Global || 
             memberInfo.scope === GroupScope.Universal;
      
    case GroupScope.DomainLocal:
      // Domain Local can contain anything
      return true;
      
    default:
      return false;
  }
}