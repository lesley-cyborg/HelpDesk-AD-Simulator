import type { DirectoryObject, PrismaClient } from "@prisma/client";
import { UAC } from "@hds/shared";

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
}

// TODO(P1a): replace escapeRdnValue / rdn / domainDnFromDnsName with the DN
// builder already proven in packages/core/src/dn. Business rules belong in core
// (pure functions), not in a service. Kept inline here only because this file
// does not know core/dn's exported names.

// RFC 4514 escaping for an RDN value.
function escapeRdnValue(value: string): string {
  let out = value.replace(/[\\,+"<>;=]/g, (c) => `\\${c}`);
  if (out.startsWith(" ") || out.startsWith("#")) out = `\\${out}`;
  if (out.endsWith(" ")) out = `${out.slice(0, -1)}\\ `;
  return out;
}

function rdn(obj: DirectoryObject): string {
  const type = obj.objectClass === "ou" ? "OU" : "CN";
  return `${type}=${escapeRdnValue(obj.cn)}`;
}

// novatide.local -> DC=novatide,DC=local (NOT DC=novatide.local)
function domainDnFromDnsName(dnsName: string): string {
  return dnsName
    .split(".")
    .map((label) => `DC=${escapeRdnValue(label)}`)
    .join(",");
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

  const objects = await prisma.directoryObject.findMany({ where: { domainId: domain.id } });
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
      .map((child) => toNode(child, `${rdn(child)},${dn}`));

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
async function buildDn(prisma: PrismaClient, obj: DirectoryObject, domainDn: string): Promise<string> {
  const parts: string[] = [];
  let current: DirectoryObject | null = obj;
  for (let depth = 0; current && depth < MAX_DEPTH; depth++) {
    if (current.parentId === null) return [...parts, domainDn].join(",");
    parts.push(rdn(current));
    current = await prisma.directoryObject.findUnique({ where: { id: current.parentId } });
  }
  throw new Error(`Cannot resolve DN for ${obj.id}: broken or cyclic parent chain`);
}

export async function getObjectById(prisma: PrismaClient, id: string): Promise<ObjectDetail | null> {
  const obj = await prisma.directoryObject.findUnique({ where: { id } });
  if (!obj) return null;

  const domain = await prisma.domain.findUnique({ where: { id: obj.domainId } });
  if (!domain) throw notSeeded();

  const dn = await buildDn(prisma, obj, domainDnFromDnsName(domain.dnsName));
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
      pwdLastSet: obj.pwdLastSet.toString(),
      accountExpires: obj.accountExpires.toString(),
    }),
    uacFlags: hasAccountAttrs ? decodeUacFlags(obj.userAccountControl) : [],
    department: obj.department ?? undefined,
    title: obj.title ?? undefined,
    mail: obj.mail ?? undefined,
    description: obj.description ?? undefined,
    protectFromDeletion: obj.protectFromDeletion,
  };
}