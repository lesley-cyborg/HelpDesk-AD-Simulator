import type { PrismaClient } from "@prisma/client";

function httpError(statusCode: number, code: string, message: string): Error {
  return Object.assign(new Error(message), { statusCode, code });
}

export async function listAces(prisma: PrismaClient, scopeObjectId: string) {
  return prisma.accessControlEntry.findMany({
    where: { scopeObjectId },
    orderBy: { right: "asc" },
  });
}

export interface CreateAceInput {
  principalId: string;
  right: string;
  scopeObjectId: string;
  inherits?: boolean;
  deny?: boolean;
}

export async function createAce(prisma: PrismaClient, input: CreateAceInput) {
  const scope = await prisma.directoryObject.findUnique({ where: { id: input.scopeObjectId } });
  if (!scope || scope.isDeleted) throw httpError(404, "SCOPE_NOT_FOUND", "Target OU/Domain not found");
  if (!["ou", "domain"].includes(scope.objectClass)) {
    throw httpError(400, "INVALID_SCOPE_TYPE", "ACEs can only be applied to OUs or the Domain root");
  }

  const principal = await prisma.directoryObject.findUnique({ where: { id: input.principalId } });
  if (!principal || principal.isDeleted) throw httpError(404, "PRINCIPAL_NOT_FOUND", "User or Group not found");

  return prisma.accessControlEntry.create({
    data: {
      principalId: input.principalId,
      right: input.right,
      scopeObjectId: input.scopeObjectId,
      inherits: input.inherits ?? true,
      deny: input.deny ?? false,
    },
  });
}

export async function deleteAce(prisma: PrismaClient, aceId: string) {
  const ace = await prisma.accessControlEntry.findUnique({ where: { id: aceId } });
  if (!ace) throw httpError(404, "ACE_NOT_FOUND", "ACE not found");
  await prisma.accessControlEntry.delete({ where: { id: aceId } });
  return { deleted: true, id: aceId };
}