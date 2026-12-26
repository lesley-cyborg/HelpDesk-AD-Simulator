import { describe, it, expect } from "vitest";
import { resolveEffectiveMembers, getUserMemberships } from "./membership";
import type { GroupMembershipEdge, UserInfo, GroupInfo } from "./types";

describe("resolveEffectiveMembers", () => {
  it("returns direct user members", () => {
    const edges: GroupMembershipEdge[] = [
      { memberId: "user1", groupId: "group1" },
      { memberId: "user2", groupId: "group1" }
    ];

    const members = resolveEffectiveMembers("group1", edges);
    expect(Array.from(members).sort()).toEqual(["user1", "user2"]);
  });

  it("resolves nested group members", () => {
    const edges: GroupMembershipEdge[] = [
      { memberId: "user1", groupId: "group1" },
      { memberId: "group1", groupId: "group2" }, // group2 contains group1
      { memberId: "user2", groupId: "group2" }
    ];

    const members = resolveEffectiveMembers("group2", edges);
    expect(Array.from(members).sort()).toEqual(["user1", "user2"]);
  });

  it("handles deep nesting", () => {
    const edges: GroupMembershipEdge[] = [
      { memberId: "user1", groupId: "group1" },
      { memberId: "group1", groupId: "group2" },
      { memberId: "group2", groupId: "group3" },
      { memberId: "group3", groupId: "group4" }
    ];

    const members = resolveEffectiveMembers("group4", edges);
    expect(Array.from(members)).toEqual(["user1"]);
  });

  it("detects and handles cycles", () => {
    const edges: GroupMembershipEdge[] = [
      { memberId: "user1", groupId: "group1" },
      { memberId: "group1", groupId: "group2" },
      { memberId: "group2", groupId: "group1" } // cycle!
    ];

    const members = resolveEffectiveMembers("group1", edges);
    expect(Array.from(members)).toEqual(["user1"]);
  });
});

describe("getUserMemberships", () => {
  it("returns direct group memberships", () => {
    const edges: GroupMembershipEdge[] = [
      { memberId: "user1", groupId: "group1" },
      { memberId: "user1", groupId: "group2" }
    ];

    const user: UserInfo = { id: "user1", primaryGroupId: null };
    const groups = new Map<string, GroupInfo>();

    const memberships = getUserMemberships("user1", edges, user, groups);
    expect(memberships.sort()).toEqual(["group1", "group2"]);
  });

  it("includes nested group memberships", () => {
    const edges: GroupMembershipEdge[] = [
      { memberId: "user1", groupId: "group1" },
      { memberId: "group1", groupId: "group2" }
    ];

    const user: UserInfo = { id: "user1", primaryGroupId: null };
    const groups = new Map<string, GroupInfo>();

    const memberships = getUserMemberships("user1", edges, user, groups);
    expect(memberships.sort()).toEqual(["group1", "group2"]);
  });

  it("includes primary group membership", () => {
    const edges: GroupMembershipEdge[] = [
      { memberId: "user1", groupId: "group1" }
    ];

    const user: UserInfo = { id: "user1", primaryGroupId: 513 }; // Domain Users RID
    const groups = new Map<string, GroupInfo>([
      ["group1", { id: "group1", groupType: -2147483646, objectSid: "S-1-5-21-100" }],
      ["domain-users", { id: "domain-users", groupType: -2147483646, objectSid: "S-1-5-21-513" }]
    ]);

    const memberships = getUserMemberships("user1", edges, user, groups);
    expect(memberships.sort()).toEqual(["domain-users", "group1"]);
  });
});