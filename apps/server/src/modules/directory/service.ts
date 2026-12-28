import type { DirectoryObject, PrismaClient } from "@prisma/client";
import {
  parseFilter,
  matchesFilter,
  buildConditionFilter,
  type LdapFilter,
  type LdapEntry,
  type SearchCondition,
} from "@hds/core/ldap-filter";
import { applyScope, type SearchScope, isSearchScope } from "@hds/core/ldap-filter";
import { UAC } from "@hds/shared";
import {
  buildDn as buildCoreDn,
  buildObjectSid,
  generateGuid,
  parseSid,
  validateSamAccountName,
  validateUpn,
} from "@hds/core/dn";
import { createRng } from "@hds/core/rng";
import type { Clock } from "@hds/core/clock";

// LDAP search endpoint. Pure filter evaluation + scope + attribute selection.
// Size limit is a hard cap (no paged-results cookies yet).
const DEFAULT_ATTRIBUTES = ["id", "cn", "objectClass", "dn"] as const;
const MAX_PAGE_SIZE = 1000;

export interface SearchParams {
  baseId: string;
  scope: SearchScope;
  filter?: string;
  conditions?: SearchCondition[];
  attributes?: string[];
  sizeLimit?: number;
}

export interface SearchResult {
  entries: Record<string, unknown>[];
  count: number;
  truncated: boolean;
}

function toLdapEntry(obj: DirectoryObject, dn: string): LdapEntry {
  // Build a flat record of string/number attributes for filter matching.
  // Multi-valued attributes (like objectClass) become arrays.
  const entry: Record<string, string | number | boolean | null | undefined> = {
    id: obj.id,
    objectGUID: obj.objectGUID,
    objectSid: obj.objectSid,
    objectClass: obj.objectClass,
    cn: obj.cn,
    dn,
    sAMAccountName: obj.sAMAccountName,
    userPrincipalName: obj.userPrincipalName,
    displayName: obj.displayName,
    userAccountControl: obj.userAccountControl,
    department: obj.department,
    title: obj.title,
    mail: obj.mail,
    description: obj.description,
    protectFromDeletion: obj.protectFromDeletion,
    isDeleted: obj.isDeleted,
  };
  return entry;
}

export async function searchDirectory(
  prisma: PrismaClient,
  params: SearchParams,
): Promise<SearchResult> {
  if (!isSearchScope(params.scope)) {
    throw Object.assign(new Error(`Invalid scope: ${params.scope}`), {
      statusCode: 400,
      code: "INVALID_SCOPE",
    });
  }

  let filter: LdapFilter;
  try {
    // Exactly one of filter/conditions is enforced by the route. Conditions are
    // the ADUC Custom Search rows; filter is the Advanced tab's raw string.
    // The builder runs INSIDE the try so core's validation errors become 400.
    const source =
      params.conditions !== undefined
        ? buildConditionFilter(params.conditions)
        : params.filter ?? "(objectClass=*)";
    filter = parseFilter(source);
  } catch (error) {
    throw Object.assign(new Error(`Invalid filter: ${(error as Error).message}`), {
      statusCode: 400,
      code: "INVALID_FILTER",
    });
  }

  const sizeLimit = Math.min(params.sizeLimit ?? MAX_PAGE_SIZE, MAX_PAGE_SIZE);
  const requestedAttrs = params.attributes ?? [...DEFAULT_ATTRIBUTES];

  // Load all objects (for scope  DN building). For 191 this is fine; for 100k
  // we'd need indexes. [SIMPLIFIED]
  const allObjects = await prisma.directoryObject.findMany({
    where: { isDeleted: false },
    include: { domain: true },
  });

  // Build DN map
  const dnMap = new Map<string, string>();
  for (const obj of allObjects) {
    const parts: string[] = [];
    let current: DirectoryObject | null = obj;
    while (current) {
      if (current.objectClass === "domain") {
        parts.unshift(`DC=${current.cn}`);
      } else {
        const type = current.objectClass === "ou" ? "OU" : "CN";
        parts.unshift(`${type}=${current.cn}`);
      }
      current = current.parentId ? allObjects.find((o) => o.id === current!.parentId) ?? null : null;
    }
    dnMap.set(obj.id, parts.join(","));
  }

  // Apply scope
  const scoped = applyScope(allObjects, params.baseId, params.scope);

  // Evaluate filter
  const matched = scoped.filter((obj) => {
    const dn = dnMap.get(obj.id) ?? "";
    const entry = toLdapEntry(obj, dn);
    return matchesFilter(entry, filter);
  });

  // Project attributes
  const entries = matched.slice(0, sizeLimit).map((obj) => {
    const dn = dnMap.get(obj.id) ?? "";
    const full = toLdapEntry(obj, dn);
    const projected: Record<string, unknown> = {};
    for (const attr of requestedAttrs) {
      if (attr in full) projected[attr] = full[attr];
    }
    return projected;
  });

  return {
    entries,
    count: matched.length,
    truncated: matched.length > sizeLimit,
  };
}

// FILETIME conversion mirrors modules/identity (100-ns ticks since 1601-01-01).
// TODO(password-policy slice): consolidate both into packages/core/clock.
const FILETIME_EPOCH_OFFSET = 116_444_736_000_000_000n;
const FILETIME_TICKS_PER_MS = 10_000n;

export interface TreeNode {
  id: string;
  objectGUID: string;
  objectClass: string;
  cn: string;
  dn: string;
  children: TreeNode[];
  sAMAccountName?: string;
  userPrincipalName?: string;
  displayName?: string;
}

export interface ObjectDetail {
  id: string;
  objectGUID: string;
  objectClass: string;
  cn: string;
  dn: string;
  objectSid?: string;
  sAMAccountName?: string;
  userPrincipalName?: string;
  displayName?: string;
  /** Only present for classes that carry account attributes (user, computer, serviceAccount). */
  userAccountControl?: number;
  uacFlags: string[];
  primaryGroupId?: number;
  department?: string;
  title?: string;
  mail?: string;
  description?: string;
  /**
   * FILETIME values (100 ns ticks since 1601) are ~1.3e17, beyond the 2^53 safe
   * integer range of a JS number, so they travel as decimal strings.
   * "0" is meaningful: pwdLastSet 0 = "must change password at next logon";
   * accountExpires 0 = never expires.
   */
  pwdLastSet?: string;
  accountExpires?: string;
  protectFromDeletion: boolean;
  isDeleted: boolean;
  deletedAt?: string;
  lastKnownDn?: string;
}

function rdn(obj: DirectoryObject): { type: "CN" | "OU"; value: string } {
  const type = obj.objectClass === "ou" ? "OU" : "CN";
  return { type, value: obj.cn };
}

function rdnString(obj: DirectoryObject): string {
  return buildCoreDn([rdn(obj)]);
}

function domainDnFromDnsName(dnsName: string): string {
  return buildCoreDn(dnsName.split(".").map((value) => ({ type: "DC" as const, value })));
}

// Folders first (domain / OU / container), then everything else, each A-Z.
const FOLDER_CLASSES = new Set(["domain", "ou", "container"]);

function compareObjects(a: DirectoryObject, b: DirectoryObject): number {
  const aRank = FOLDER_CLASSES.has(a.objectClass) ? 0 : 1;
  const bRank = FOLDER_CLASSES.has(b.objectClass) ? 0 : 1;
  return aRank - bRank || a.cn.localeCompare(b.cn, "en", { sensitivity: "base" });
}

// userAccountControl / primaryGroupId / pwdLastSet carry schema defaults on EVERY
// row, so an OU would otherwise appear to be a NORMAL_ACCOUNT. Only these classes
// really have account attributes.
const ACCOUNT_CLASSES = new Set(["user", "computer", "serviceAccount"]);

function decodeUacFlags(uac: number): string[] {
  return Object.entries(UAC)
    .filter(([, value]) => (uac & value) === value)
    .map(([name]) => name);
}

function notSeeded(): Error {
  return Object.assign(new Error("Domain not seeded. Run pnpm db:seed"), {
    statusCode: 404,
    code: "NOT_SEEDED",
  });
}

export async function getTree(prisma: PrismaClient): Promise<TreeNode> {
  const domain = await prisma.domain.findFirst();
  if (!domain) throw notSeeded();

  const objects = await prisma.directoryObject.findMany({
    where: { domainId: domain.id, isDeleted: false },
  });
  const root = objects.find((o) => o.parentId === null && o.objectClass === "domain");
  if (!root) throw notSeeded();

  // One pass to group children by parent (avoids an O(n^2) filter per node).
  const childrenByParent = new Map<string, DirectoryObject[]>();
  for (const o of objects) {
    if (!o.parentId) continue;
    const list = childrenByParent.get(o.parentId);
    if (list) list.push(o);
    else childrenByParent.set(o.parentId, [o]);
  }

  function toNode(obj: DirectoryObject, dn: string): TreeNode {
    const children = (childrenByParent.get(obj.id) ?? [])
      .sort(compareObjects)
      .map((child) => toNode(child, `${rdnString(child)},${dn}`));

    return {
      id: obj.id,
      objectGUID: obj.objectGUID,
      objectClass: obj.objectClass,
      cn: obj.cn,
      dn,
      children,
      ...(obj.sAMAccountName && { sAMAccountName: obj.sAMAccountName }),
      ...(obj.userPrincipalName && { userPrincipalName: obj.userPrincipalName }),
      ...(obj.displayName && { displayName: obj.displayName }),
    };
  }

  return toNode(root, domainDnFromDnsName(domain.dnsName));
}

const MAX_DEPTH = 32; // guard against a broken or cyclic parent chain

// Walk up the parent chain, collecting RDNs; the domain root contributes the DC=
// components instead of an RDN of its own.
async function buildObjectDn(prisma: PrismaClient, obj: DirectoryObject, domainDn: string): Promise<string> {
  const parts: { type: "CN" | "OU"; value: string }[] = [];
  let current: DirectoryObject | null = obj;
  for (let depth = 0; current && depth < MAX_DEPTH; depth++) {
    if (current.parentId === null) {
      return [...parts.map((part) => buildCoreDn([part])), domainDn].join(",");
    }
    parts.push(rdn(current));
    current = await prisma.directoryObject.findUnique({ where: { id: current.parentId } });
  }
  throw new Error(`Cannot resolve DN for ${obj.id}: broken or cyclic parent chain`);
}

export async function getObjectById(prisma: PrismaClient, id: string): Promise<ObjectDetail | null> {
  const obj = await prisma.directoryObject.findUnique({ where: { id } });
  if (!obj) return null;
  if (obj.isDeleted) return null;

  const domain = await prisma.domain.findUnique({ where: { id: obj.domainId } });
  if (!domain) throw notSeeded();

  const dn = await buildObjectDn(prisma, obj, domainDnFromDnsName(domain.dnsName));
  const hasAccountAttrs = ACCOUNT_CLASSES.has(obj.objectClass);

  return {
    id: obj.id,
    objectGUID: obj.objectGUID,
    objectClass: obj.objectClass,
    cn: obj.cn,
    dn,
    objectSid: obj.objectSid ?? undefined,
    sAMAccountName: obj.sAMAccountName ?? undefined,
    userPrincipalName: obj.userPrincipalName ?? undefined,
    displayName: obj.displayName ?? undefined,
    ...(hasAccountAttrs && {
      userAccountControl: obj.userAccountControl,
      primaryGroupId: obj.primaryGroupId,
      adminCount: obj.adminCount,
      tier: obj.tier,
      pwdLastSet: obj.pwdLastSet.toString(),
      accountExpires: obj.accountExpires.toString(),
    }),
    uacFlags: hasAccountAttrs ? decodeUacFlags(obj.userAccountControl) : [],
    department: obj.department ?? undefined,
    title: obj.title ?? undefined,
    mail: obj.mail ?? undefined,
    description: obj.description ?? undefined,
    protectFromDeletion: obj.protectFromDeletion,
    isDeleted: obj.isDeleted,
    deletedAt: obj.deletedAt?.toISOString(),
    lastKnownDn: obj.lastKnownDn ?? undefined,
  };
}

export interface CreateObjectInput {
  cn: string;
  parentId: string;
  objectClass: string;
  sAMAccountName?: string;
  userPrincipalName?: string;
  displayName?: string;
  description?: string;
  department?: string;
  title?: string;
  mail?: string;
  protectFromDeletion?: boolean;
}

export interface UpdateObjectInput {
  cn?: string;
  parentId?: string;
  displayName?: string;
  description?: string;
  department?: string;
  title?: string;
  mail?: string;
  sAMAccountName?: string;
  userPrincipalName?: string;
  protectFromDeletion?: boolean;
}

const DOMAIN_ERROR_CLASSES = new Set([
  "ou",
  "container",
  "user",
  "computer",
  "group",
  "contact",
  "sharedFolder",
  "printer",
  "serviceAccount",
]);

function domainError(statusCode: number, code: string, message: string): Error {
  return Object.assign(new Error(message), { statusCode, code });
}

async function nextRid(prisma: PrismaClient, domainSid: string): Promise<number> {
  const objects = await prisma.directoryObject.findMany({
    where: { objectSid: { not: null } },
    select: { objectSid: true },
  });
  let maxRid = 999;
  for (const obj of objects) {
    if (!obj.objectSid) continue;
    const parsed = parseSid(obj.objectSid);
    if (parsed?.domainSid === domainSid && parsed.rid >= 1000) maxRid = Math.max(maxRid, parsed.rid);
  }
  return maxRid + 1;
}

export async function createObject(
  prisma: PrismaClient,
  clock: Clock,
  input: CreateObjectInput,
): Promise<ObjectDetail> {
  if (!input.cn?.trim()) throw domainError(400, "INVALID_CN", "cn is required");
  if (!input.parentId) throw domainError(400, "INVALID_PARENT", "parentId is required");
  if (!DOMAIN_ERROR_CLASSES.has(input.objectClass)) {
    throw domainError(400, "INVALID_OBJECT_CLASS", `Unsupported objectClass: ${input.objectClass}`);
  }

  const parent = await prisma.directoryObject.findUnique({ where: { id: input.parentId } });
  if (!parent || parent.isDeleted) throw domainError(404, "PARENT_NOT_FOUND", "Parent object not found");

  const domain = await prisma.domain.findUnique({ where: { id: parent.domainId } });
  if (!domain) throw notSeeded();

  if (input.sAMAccountName) {
    const sam = validateSamAccountName(input.sAMAccountName, input.objectClass);
    if (!sam.ok) throw domainError(400, "INVALID_SAM_ACCOUNT_NAME", sam.error ?? "Invalid sAMAccountName");
  }
  if (input.userPrincipalName) {
    const upn = validateUpn(input.userPrincipalName);
    if (!upn.ok) throw domainError(400, "INVALID_UPN", upn.error ?? "Invalid UPN");
  }

  const simState = await prisma.simState.update({
    where: { id: 1 },
    data: { rngCounter: { increment: 1 } },
  });
  const objectGUID = generateGuid(createRng({ seed: simState.rngSeed + simState.rngCounter }));
  const needsSid = ["user", "computer", "group", "serviceAccount"].includes(input.objectClass);
  const objectSid = needsSid ? buildObjectSid(domain.domainSid, await nextRid(prisma, domain.domainSid)) : null;

  let created: DirectoryObject;
  try {
    created = await prisma.directoryObject.create({
      data: {
        id: objectGUID,
        objectGUID,
        objectSid,
        objectClass: input.objectClass,
        cn: input.cn,
        domainId: domain.id,
        parentId: parent.id,
        sAMAccountName: input.sAMAccountName ?? null,
        userPrincipalName: input.userPrincipalName ?? null,
        displayName: input.displayName ?? null,
        description: input.description ?? null,
        department: input.department ?? null,
        title: input.title ?? null,
        mail: input.mail ?? null,
        protectFromDeletion: input.protectFromDeletion ?? false,
        // New security principals are created with a password set "now".
        ...(needsSid && {
          pwdLastSet: BigInt(clock.now()) * FILETIME_TICKS_PER_MS + FILETIME_EPOCH_OFFSET,
        }),
      },
    });
  } catch (error) {
    const prismaError = error as { code?: string; meta?: { target?: string[] } };
    if (prismaError.code === "P2002") {
      throw domainError(409, "OBJECT_CONFLICT", "An object with that name or account name already exists");
    }
    throw error;
  }

  const detail = await getObjectById(prisma, created.id);
  if (!detail) throw domainError(500, "CREATE_FAILED", "Created object could not be loaded");
  return detail;
}

async function isDescendant(
  prisma: PrismaClient,
  objectId: string,
  candidateParentId: string,
): Promise<boolean> {
  let current = await prisma.directoryObject.findUnique({ where: { id: candidateParentId } });
  for (let depth = 0; current && depth < MAX_DEPTH; depth++) {
    if (current.id === objectId) return true;
    if (!current.parentId) return false;
    current = await prisma.directoryObject.findUnique({ where: { id: current.parentId } });
  }
  return false;
}

export async function updateObject(
  prisma: PrismaClient,
  id: string,
  input: UpdateObjectInput,
): Promise<ObjectDetail | null> {
  const obj = await prisma.directoryObject.findUnique({ where: { id } });
  if (!obj || obj.isDeleted) return null;

  const cn = input.cn?.trim();
  if (input.cn !== undefined && !cn) throw domainError(400, "INVALID_CN", "cn is required");

  if (input.sAMAccountName !== undefined) {
    const sam = validateSamAccountName(input.sAMAccountName, obj.objectClass);
    if (!sam.ok) throw domainError(400, "INVALID_SAM_ACCOUNT_NAME", sam.error ?? "Invalid sAMAccountName");
  }
  if (input.userPrincipalName !== undefined) {
    const upn = validateUpn(input.userPrincipalName);
    if (!upn.ok) throw domainError(400, "INVALID_UPN", upn.error ?? "Invalid UPN");
  }

  if (input.parentId !== undefined) {
    if (input.parentId === obj.id || await isDescendant(prisma, obj.id, input.parentId)) {
      throw domainError(409, "INVALID_MOVE", "An object cannot be moved beneath itself");
    }
    const parent = await prisma.directoryObject.findUnique({ where: { id: input.parentId } });
    if (!parent || parent.isDeleted) throw domainError(404, "PARENT_NOT_FOUND", "Parent object not found");
    if (parent.domainId !== obj.domainId) {
      throw domainError(409, "INVALID_MOVE", "An object cannot be moved to another domain");
    }
  }

  if (obj.objectClass === "domain" && (input.cn !== undefined || input.parentId !== undefined)) {
    throw domainError(409, "PROTECTED_DOMAIN_ROOT", "The domain root cannot be renamed or moved");
  }

  try {
    await prisma.directoryObject.update({
      where: { id },
      data: {
        ...(cn !== undefined && { cn }),
        ...(input.parentId !== undefined && { parentId: input.parentId }),
        ...(input.displayName !== undefined && { displayName: input.displayName }),
        ...(input.description !== undefined && { description: input.description }),
        ...(input.department !== undefined && { department: input.department }),
        ...(input.title !== undefined && { title: input.title }),
        ...(input.mail !== undefined && { mail: input.mail }),
        ...(input.sAMAccountName !== undefined && { sAMAccountName: input.sAMAccountName }),
        ...(input.userPrincipalName !== undefined && { userPrincipalName: input.userPrincipalName }),
        ...(input.protectFromDeletion !== undefined && { protectFromDeletion: input.protectFromDeletion }),
      },
    });
  } catch (error) {
    const prismaError = error as { code?: string };
    if (prismaError.code === "P2002") {
      throw domainError(409, "OBJECT_CONFLICT", "An object with that name or account name already exists");
    }
    throw error;
  }

  return getObjectById(prisma, id);
}

export async function deleteObject(
  prisma: PrismaClient,
  clock: Clock,
  id: string,
): Promise<ObjectDetail | null> {
  const obj = await prisma.directoryObject.findUnique({ where: { id } });
  if (!obj || obj.isDeleted) return null;
  if (obj.protectFromDeletion) {
    throw domainError(409, "PROTECTED_FROM_DELETION", "This object is protected from accidental deletion");
  }
  if (obj.objectClass === "domain") {
    throw domainError(409, "PROTECTED_FROM_DELETION", "The domain root cannot be deleted");
  }

  const childCount = await prisma.directoryObject.count({
    where: { parentId: id, isDeleted: false },
  });
  if (childCount > 0) {
    throw domainError(409, "NOT_EMPTY", "An object with active children cannot be deleted");
  }

  const domain = await prisma.domain.findUnique({ where: { id: obj.domainId } });
  if (!domain) throw notSeeded();
  const lastKnownDn = await buildObjectDn(prisma, obj, domainDnFromDnsName(domain.dnsName));

  await prisma.directoryObject.update({
    where: { id },
    data: {
      isDeleted: true,
      deletedAt: clock.nowIso(),
      lastKnownDn,
    },
  });
  return {
    id: obj.id,
    objectGUID: obj.objectGUID,
    objectClass: obj.objectClass,
    cn: obj.cn,
    dn: lastKnownDn,
    isDeleted: true,
    deletedAt: clock.nowIso(),
    lastKnownDn,
    uacFlags: [],
    protectFromDeletion: obj.protectFromDeletion,
  };
}

export async function getTombstones(prisma: PrismaClient): Promise<ObjectDetail[]> {
  const tombstones = await prisma.directoryObject.findMany({
    where: { isDeleted: true },
    orderBy: { deletedAt: "desc" },
  });
  return Promise.all(
    tombstones.map(async (obj) => ({
      id: obj.id,
      objectGUID: obj.objectGUID,
      objectClass: obj.objectClass,
      cn: obj.cn,
      dn: obj.lastKnownDn ?? obj.cn,
      isDeleted: true,
      deletedAt: obj.deletedAt?.toISOString(),
      lastKnownDn: obj.lastKnownDn ?? undefined,
      uacFlags: [],
      protectFromDeletion: obj.protectFromDeletion,
    })),
  );
}