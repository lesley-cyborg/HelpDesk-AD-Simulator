import type { PrismaClient } from "@prisma/client";
import {
  evaluateRsop,
  type GpoInput,
  type GpoLinkInput,
  type RsopResult,
  type SecurityFilterEntry,
} from "@hds/core/gpo";
import { getUserMemberships } from "@hds/core/groups";

function httpError(statusCode: number, code: string, message: string): Error {
  return Object.assign(new Error(message), { statusCode, code });
}

// securityFilter is a JSON STRING (SQLite has no Json type). Malformed server
// data is a 500, not a silent "allow everyone".
function parseSecurityFilter(gpoId: string, raw: string): SecurityFilterEntry[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw httpError(500, "GPO_SECURITY_FILTER_INVALID", `GPO ${gpoId} has malformed securityFilter JSON`);
  }
  if (!Array.isArray(parsed)) {
    throw httpError(500, "GPO_SECURITY_FILTER_INVALID", `GPO ${gpoId} securityFilter must be an array`);
  }
  return parsed as SecurityFilterEntry[];
}

/** Target's security token: its own id + every effective group (incl. primary). */
async function principalIdsFor(
  prisma: PrismaClient,
  objectId: string,
  primaryGroupId: number,
): Promise<string[]> {
  const [edges, groupRows] = await Promise.all([
    prisma.groupMember.findMany({ select: { groupId: true, memberId: true } }),
    prisma.directoryObject.findMany({
      where: { objectClass: "group", isDeleted: false },
      select: { id: true, groupType: true, objectSid: true },
    }),
  ]);
  const groups = new Map<string, { id: string; groupType: number; objectSid: string }>();
  for (const row of groupRows) {
    if (row.groupType !== null && row.objectSid !== null) {
      groups.set(row.id, { id: row.id, groupType: row.groupType, objectSid: row.objectSid });
    }
  }
  const memberships = getUserMemberships(objectId, edges, { id: objectId, primaryGroupId }, groups);
  return [objectId, ...memberships];
}

export interface RsopResponse extends RsopResult {
  objectId: string;
  containerChain: string[];
  blockInheritance: Record<string, boolean>;
  principalIds: string[];
}

export async function getRsop(prisma: PrismaClient, objectId: string): Promise<RsopResponse> {
  const target = await prisma.directoryObject.findUnique({ where: { id: objectId } });
  if (!target || target.isDeleted) throw httpError(404, "OBJECT_NOT_FOUND", "Object not found");
  if (!["user", "computer"].includes(target.objectClass)) {
    throw httpError(400, "RSOP_TARGET_INVALID", "RSoP is evaluated for user and computer objects only");
  }

  // [SIMPLIFIED] one query per ancestor level; depth is tiny in this lab.
  const chainIds: string[] = [];
  const block: Record<string, boolean> = {};
  let parentId = target.parentId;
  while (parentId !== null) {
    const parent = await prisma.directoryObject.findUnique({ where: { id: parentId } });
    if (!parent) break;
    chainIds.push(parent.id);
    if (parent.gpoBlockInheritance) block[parent.id] = true;
    parentId = parent.parentId;
  }
  chainIds.reverse(); // domain root first, object's own container last

  const [gpoRows, linkRows] = await Promise.all([
    prisma.gpo.findMany({ where: { domainId: target.domainId } }),
    prisma.gpoLink.findMany({ where: { containerId: { in: chainIds } } }),
  ]);

  const gpos: GpoInput[] = gpoRows.map((g) => ({
    id: g.id,
    name: g.displayName,
    enabled: g.enabled,
    versionNumber: g.versionNumber,
    securityFilter: parseSecurityFilter(g.id, g.securityFilter),
  }));
  const links: GpoLinkInput[] = linkRows.map((l) => ({
    id: l.id,
    gpoId: l.gpoId,
    containerId: l.containerId,
    linkOrder: l.linkOrder,
    enforced: l.enforced,
    enabled: l.enabled,
  }));

  const principalIds = await principalIdsFor(prisma, target.id, target.primaryGroupId);
  const result = evaluateRsop(
    gpos,
    links,
    { containerIds: chainIds, blockInheritance: block },
    { principalIds },
  );

  return {
    ...result,
    objectId: target.id,
    containerChain: chainIds,
    blockInheritance: block,
    principalIds,
  };
}

export async function listGpoLinks(prisma: PrismaClient, containerId?: string) {
  return prisma.gpoLink.findMany({
    where: containerId ? { containerId } : {},
    orderBy: [{ containerId: "asc" }, { linkOrder: "asc" }],
    include: { gpo: { select: { id: true, displayName: true, enabled: true } } },
  });
}

export interface CreateLinkInput {
  gpoId: string;
  containerId: string;
  linkOrder?: number;
  enforced?: boolean;
  enabled?: boolean;
}

export async function createGpoLink(prisma: PrismaClient, input: CreateLinkInput) {
  const gpo = await prisma.gpo.findUnique({ where: { id: input.gpoId } });
  if (!gpo) throw httpError(404, "GPO_NOT_FOUND", "GPO not found");

  const container = await prisma.directoryObject.findUnique({ where: { id: input.containerId } });
  if (!container || container.isDeleted) throw httpError(404, "CONTAINER_NOT_FOUND", "Container not found");

  // Real AD links GPOs to sites, domains and OUs only. CN=Users / CN=Computers
  // are containers, not OUs — reject and teach the redirect-to-an-OU fix.
  if (!["domain", "ou"].includes(container.objectClass)) {
    throw httpError(
      409,
      "CONTAINER_NOT_LINKABLE",
      `GPOs cannot link to ${container.objectClass} "${container.cn}". Move the objects into an OU and link there.`,
    );
  }

  const existing = await prisma.gpoLink.findUnique({
    where: { gpoId_containerId: { gpoId: input.gpoId, containerId: input.containerId } },
  });
  if (existing) throw httpError(409, "LINK_EXISTS", "This GPO is already linked to that container");

  const siblings = await prisma.gpoLink.findMany({
    where: { containerId: input.containerId },
    select: { linkOrder: true },
  });
  const nextOrder = siblings.reduce((max, s) => Math.max(max, s.linkOrder), 0) + 1;

  return prisma.gpoLink.create({
    data: {
      id: `gpolink-${input.gpoId}-${input.containerId}`,
      gpoId: input.gpoId,
      containerId: input.containerId,
      linkOrder: input.linkOrder ?? nextOrder,
      enforced: input.enforced ?? false,
      enabled: input.enabled ?? true,
    },
  });
}