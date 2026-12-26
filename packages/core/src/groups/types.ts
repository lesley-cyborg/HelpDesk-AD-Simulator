export enum GroupScope {
  Global = 2,
  DomainLocal = 4,
  Universal = 8,
}

export interface GroupTypeInfo {
  isSecurity: boolean;
  scope: GroupScope;
}

export interface GroupMembershipEdge {
  memberId: string; // user or group ID
  groupId: string;  // group ID
}

export interface GroupInfo {
  id: string;
  groupType: number;
  objectSid: string;
}

export interface UserInfo {
  id: string;
  primaryGroupId: number | null; // RID like 513 for Domain Users
}