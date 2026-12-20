import type { PrismaClient } from "@prisma/client";

export interface AuditEventInput {
  eventId: number;
  occurredAt: string;
  actor: string;
  targetId?: string;
  domainControllerId?: string;
  outcome: string;
  details?: Record<string, string | number | boolean | null>;
}

export async function recordAuditEvent(prisma: PrismaClient, input: AuditEventInput): Promise<void> {
  await prisma.auditEvent.create({
    data: {
      eventId: input.eventId,
      occurredAt: input.occurredAt,
      actor: input.actor,
      targetId: input.targetId,
      domainControllerId: input.domainControllerId,
      outcome: input.outcome,
      details: JSON.stringify(input.details ?? {}),
    },
  });
}

export async function listAuditEvents(prisma: PrismaClient, limit = 100) {
  return prisma.auditEvent.findMany({
    orderBy: [{ occurredAt: "desc" }, { id: "desc" }],
    take: Math.max(1, Math.min(limit, 500)),
  });
}
