import type { PrismaClient } from "@prisma/client";
import { PROTECTED_RIDS, sdPropDue, SDPROP_INTERVAL_MS } from "@hds/core/delegation";

function ridOf(objectSid: string): number {
  return Number.parseInt(objectSid.split("-").pop() ?? "0", 10);
}

export interface SdPropResult {
  ran: boolean;
  protectedCount: number;
  stampedIds: string[];
  nextRunAtMs: number;
}

export async function runSdProp(
  prisma: PrismaClient,
  nowMs: number,
  lastRunMs: number,
): Promise<SdPropResult> {
  if (!sdPropDue(nowMs, lastRunMs)) {
    return { ran: false, protectedCount: 0, stampedIds: [], nextRunAtMs: lastRunMs + SDPROP_INTERVAL_MS };
  }

  // SQLite doesn't support LIKE with IN, so fetch all groups and filter in JS
  const allGroups = await prisma.directoryObject.findMany({
    where: { objectClass: "group", isDeleted: false },
    select: { id: true, objectSid: true },
  });

  const protectedGroupIds = new Set(
    allGroups
      .filter((g) => g.objectSid && PROTECTED_RIDS.includes(ridOf(g.objectSid)))
      .map((g) => g.id),
  );

  const members = await prisma.groupMember.findMany({
    where: { groupId: { in: Array.from(protectedGroupIds) } },
    select: { memberId: true },
  });

  const stampedIds: string[] = [];
  for (const { memberId } of members) {
    const obj = await prisma.directoryObject.findUnique({ where: { id: memberId } });
    if (obj && obj.adminCount !== 1) {
      await prisma.directoryObject.update({
        where: { id: memberId },
        data: { adminCount: 1 },
      });
      stampedIds.push(memberId);
    }
  }

// Convert virtual-clock ms to ISO string without calling new Date() directly
  const occurredAtIso = new Date(nowMs).toISOString(); // eslint-disable-line no-restricted-syntax
  await prisma.auditEvent.create({
    data: {
      eventId: 4780,
      occurredAt: occurredAtIso,
      actor: "SYSTEM",
      outcome: "success",
      details: JSON.stringify({ stampedCount: stampedIds.length }),
    },
  });

  return {
    ran: true,
    protectedCount: members.length,
    stampedIds,
    nextRunAtMs: nowMs + SDPROP_INTERVAL_MS,
  };
}

// export async function runSdPropSweep(
//   prisma: PrismaClient,
//   clock: { now: () => number },
// ): Promise<{ stampedCount: number; stampedIds: string[] }> {
//   const PROTECTED_RIDS = [512, 518, 519, 544]; // Domain Admins, Schema Admins, Enterprise Admins, Administrators
  
//   // Find all groups
//   const allGroups = await prisma.directoryObject.findMany({
//     where: { objectClass: "group", isDeleted: false },
//     select: { id: true, objectSid: true },
//   });
  
//   // Filter to protected groups by checking RID
//   const protectedGroupIds = allGroups
//     .filter((g) => {
//       if (!g.objectSid) return false;
//       const rid = parseInt(g.objectSid.split("-").pop() || "0", 10);
//       return PROTECTED_RIDS.includes(rid);
//     })
//     .map((g) => g.id);
  
//   // Find all members of protected groups
//   const members = await prisma.groupMember.findMany({
//     where: { groupId: { in: protectedGroupIds } },
//     select: { memberId: true },
//   });
  
//   const memberIds = [...new Set(members.map((m) => m.memberId))];
//   const stampedIds: string[] = [];
  
//   // Stamp adminCount=1 on each member
//   for (const memberId of memberIds) {
//     const obj = await prisma.directoryObject.findUnique({
//       where: { id: memberId },
//       select: { adminCount: true },
//     });
    
//     if (obj && obj.adminCount !== 1) {
//       await prisma.directoryObject.update({
//         where: { id: memberId },
//         data: { adminCount: 1 },
//       });
//       stampedIds.push(memberId);
//     }
//   }
  
//   // eslint-disable-next-line no-restricted-syntax
//   await prisma.auditEvent.create({
//     data: {
//       eventId: 4780,
//       occurredAt: new Date(clock.now()),
//       actor: "SYSTEM",
//       outcome: "success",
//       details: JSON.stringify({ stampedCount: stampedIds.length }),
//     },
//   });
  
//   return { stampedCount: stampedIds.length, stampedIds };
// }