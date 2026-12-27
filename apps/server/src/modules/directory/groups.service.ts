import type { PrismaClient } from "@prisma/client";
import type { Clock } from "@hds/core/clock";
import {
  GroupScope,
  canNest,
  getUserMemberships,
  parseGroupType,
  resolveEffectiveMembers,
} from "@hds/core/groups";
import { recordAuditEvent } from "../audit/service.js";

function httpError(statusCode: number, code: string, message: string): Error {
  return Object.assign(new Error(message), { statusCode, code });
}

// Windows group-management event IDs, by the CONTAINER's scope (per PROJECT_BRIEF).
const ADD_EVENT_BY_SCOPE: Record<GroupScope, number> = {
  [GroupScope.Global]: 4728,
  [GroupScope.DomainLocal]: 4732,
  [GroupScope.Universal]: 4756,
};
const REMOVE_EVENT_BY_SCOPE: Record<GroupScope, number> = {
  [GroupScope.Global]: 4729,
  [GroupScope.DomainLocal]: 4733,
  [GroupScope.Universal]: 4757,
};

async function loadGroup(prisma: PrismaClient, id: string) {
  const row = await prisma.directoryObject.findUnique({ where: { id } });
  if (!row || row.isDeleted) throw httpError(404, "GROUP_NOT_FOUND", "Group not found");
  if (row.objectClass !== "group" || row.groupType === null || row.objectSid === null) {
    throw httpError(400, "NOT_A_GROUP", `${row.cn} is not a group`);
  }
  return { id: row.id, cn: row.cn, groupType: row.groupType, objectSid: row.objectSid };
}

async function loadEdges(prisma: PrismaClient) {
  return prisma.groupMember.findMany({ select: { groupId: true, memberId: true } });
}

async function loadGroupMap(prisma: PrismaClient) {
  const rows = await prisma.directoryObject.findMany({
    where: { objectClass: "group", isDeleted: false },
    select: { id: true, groupType: true, objectSid: true },
  });
  const map = new Map<string, { id: string; groupType: number; objectSid: string }>();
  for (const r of rows) {
    if (r.groupType !== null && r.objectSid !== null) {
      map.set(r.id, { id: r.id, groupType: r.groupType, objectSid: r.objectSid });
    }
  }
  return map;
}

/** Every user/computer that is effectively in this group, nesting resolved. */
export async function listEffectiveMembers(prisma: PrismaClient, groupId: string) {
  const group = await loadGroup(prisma, groupId);
  const edges = await loadEdges(prisma);
  const ids = [...resolveEffectiveMembers(groupId, edges)].sort();
  const objects = await prisma.directoryObject.findMany({
    where: { id: { in: ids } },
    select: { id: true, cn: true, objectClass: true, sAMAccountName: true },
  });
  return { groupId: group.id, groupName: group.cn, count: objects.length, members: objects };
}

/** The "Member Of" tab: direct + nested + the implicit primary group. */
export async function listMemberOf(prisma: PrismaClient, objectId: string) {
  const object = await prisma.directoryObject.findUnique({ where: { id: objectId } });
  if (!object || object.isDeleted) throw httpError(404, "OBJECT_NOT_FOUND", "Object not found");

  const edges = await loadEdges(prisma);
  const groups = await loadGroupMap(prisma);
  const ids = getUserMemberships(
    objectId,
    edges,
    { id: objectId, primaryGroupId: object.primaryGroupId },
    groups,
  );
  const rows = await prisma.directoryObject.findMany({
    where: { id: { in: ids } },
    select: { id: true, cn: true, groupType: true },
  });
  return {
    objectId,
    count: rows.length,
    groups: rows.map((r) => {
      const sid = groups.get(r.id)?.objectSid ?? "";
      const rid = Number.parseInt(sid.split("-").pop() ?? "0", 10);
      return {
        id: r.id,
        cn: r.cn,
        scope: r.groupType === null ? null : GroupScope[parseGroupType(r.groupType).scope],
        primary: rid === object.primaryGroupId,
      };
    }),
  };
}

export async function addGroupMember(
  prisma: PrismaClient,
  clock: Clock,
  groupId: string,
  memberId: string,
  actor: string,
) {
  const container = await loadGroup(prisma, groupId);
  if (groupId === memberId) throw httpError(409, "SELF_MEMBERSHIP", "A group cannot contain itself");

  const member = await prisma.directoryObject.findUnique({ where: { id: memberId } });
  if (!member || member.isDeleted) throw httpError(404, "MEMBER_NOT_FOUND", "Member not found");

  const containerInfo = parseGroupType(container.groupType);

  if (member.objectClass === "group") {
    if (member.groupType === null || member.objectSid === null) {
      throw httpError(400, "NOT_A_GROUP", `${member.cn} is not a usable group`);
    }
    const memberInfo = parseGroupType(member.groupType);
    // AGDLP direction is enforced here, not in the UI.
    if (!canNest({ id: member.id, groupType: member.groupType, objectSid: member.objectSid }, true, container)) {
      throw httpError(
        409,
        "NESTING_NOT_ALLOWED",
        `${GroupScope[memberInfo.scope]} cannot be nested inside ${GroupScope[containerInfo.scope]} (AGDLP: Accounts -> Global -> Domain Local -> Permissions)`,
      );
    }
  }

  const existing = await prisma.groupMember.findUnique({
    where: { groupId_memberId: { groupId, memberId } },
  });
  if (existing) throw httpError(409, "ALREADY_MEMBER", "Already a member of this group");

  const created = await prisma.groupMember.create({
    data: { id: `gm-${groupId}-${memberId}`, groupId, memberId },
  });

  await recordAuditEvent(prisma, {
    eventId: ADD_EVENT_BY_SCOPE[containerInfo.scope],
    occurredAt: clock.nowIso(),
    actor,
    targetId: groupId,
    outcome: "success",
    details: { memberId, scope: GroupScope[containerInfo.scope] },
  });

  return created;
}

export async function removeGroupMember(
  prisma: PrismaClient,
  clock: Clock,
  groupId: string,
  memberId: string,
  actor: string,
) {
  const container = await loadGroup(prisma, groupId);
  const existing = await prisma.groupMember.findUnique({
    where: { groupId_memberId: { groupId, memberId } },
  });
  if (!existing) throw httpError(404, "NOT_A_MEMBER", "Not a member of this group");

  await prisma.groupMember.delete({ where: { id: existing.id } });

  const scope = parseGroupType(container.groupType).scope;
  await recordAuditEvent(prisma, {
    eventId: REMOVE_EVENT_BY_SCOPE[scope],
    occurredAt: clock.nowIso(),
    actor,
    targetId: groupId,
    outcome: "success",
    details: { memberId, scope: GroupScope[scope] },
  });

  return { groupId, memberId, removed: true };
}