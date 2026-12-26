import { GroupScope, type GroupTypeInfo } from "./types";

/**
 * Parse the groupType bitmask into security flag and scope.
 * 
 * groupType structure:
 * - Bit 31 (0x80000000): Security enabled (1) or Distribution (0)
 * - Bits 0-3: Scope (2=Global, 4=DomainLocal, 8=Universal)
 * 
 * Examples:
 * - -2147483646 (0x80000002) = Global Security
 * - -2147483644 (0x80000004) = Domain Local Security
 * - -2147483640 (0x80000008) = Universal Security
 * - 2 = Global Distribution
 * - 4 = Domain Local Distribution
 */
export function parseGroupType(groupType: number): GroupTypeInfo {
  // Bit 31 check: negative numbers in 32-bit signed have bit 31 set
  const isSecurity = (groupType & 0x80000000) !== 0 || groupType < 0;
  
  // Extract scope from low bits
  const scopeBits = groupType & 0x0F;
  
  let scope: GroupScope;
  if (scopeBits === 2) {
    scope = GroupScope.Global;
  } else if (scopeBits === 4) {
    scope = GroupScope.DomainLocal;
  } else if (scopeBits === 8) {
    scope = GroupScope.Universal;
  } else {
    throw new Error(`Invalid group scope bits: ${scopeBits}`);
  }
  
  return { isSecurity, scope };
}