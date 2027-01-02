import type { PrismaClient } from "@prisma/client";
import { tierViolation, type Tier } from "@hds/core/delegation";

const VALID_TIERS: readonly number[] = [0, 1, 2];

function asTier(value: number | null, label: string): Tier {
  if (value === null || !VALID_TIERS.includes(value)) {
    throw httpError(
      400,
      "TIER_NOT_ASSIGNED",
      `${label} has no tier assigned (expected 0, 1 or 2)`,
    );
  }
  return value as Tier;
}

export interface TierCheckResult {
  credentialId: string;
  credentialTier: Tier;
  hostId: string;
  hostTier: Tier;
  violation: boolean;
  reason: string;
}

/**
 * Microsoft's tier model: a credential may only be used on an asset of its own
 * tier. A Tier-0 credential on a Tier-2 workstation can be scraped from that
 * host's memory, so one phished desktop would own the forest.
 */
export async function checkTierUsage(
  prisma: PrismaClient,
  credentialId: string,
  hostId: string,
): Promise<TierCheckResult> {
  const [credential, host] = await Promise.all([
    prisma.directoryObject.findUnique({ where: { id: credentialId } }),
    prisma.directoryObject.findUnique({ where: { id: hostId } }),
  ]);
  if (!credential || credential.isDeleted) {
    throw httpError(404, "CREDENTIAL_NOT_FOUND", "Credential account not found");
  }
  if (!host || host.isDeleted) {
    throw httpError(404, "HOST_NOT_FOUND", "Host not found");
  }
  if (host.objectClass !== "computer") {
    throw httpError(400, "HOST_NOT_A_COMPUTER", "Tier checks require a computer host");
  }

  const credentialTier = asTier(credential.tier, "Credential");
  const hostTier = asTier(host.tier, "Host");
  const violation = tierViolation({ credentialTier, hostTier });

  return {
    credentialId,
    credentialTier,
    hostId,
    hostTier,
    violation,
    reason: violation
      ? `Tier ${credentialTier} credential used on a Tier ${hostTier} host — credential exposure risk`
      : `Same tier (${credentialTier}) — permitted`,
  };
}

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