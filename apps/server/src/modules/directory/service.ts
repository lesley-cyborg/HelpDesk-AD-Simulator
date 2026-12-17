import type { DirectoryObject, PrismaClient } from "@prisma/client";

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

// TODO(P1a): replace escapeRdnValue / rdn / the DC split below with the DN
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

// Folders first (domain / OU / container), then everything else, each A-Z.
const FOLDER_CLASSES = new Set(["domain", "ou", "container"]);

function compareObjects(a: DirectoryObject, b: DirectoryObject): number {
  const aRank = FOLDER_CLASSES.has(a.objectClass) ? 0 : 1;
  const bRank = FOLDER_CLASSES.has(b.objectClass) ? 0 : 1;
  return aRank - bRank || a.cn.localeCompare(b.cn, "en", { sensitivity: "base" });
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

  // novatide.local -> DC=novatide,DC=local (NOT DC=novatide.local)
  const domainDn = domain.dnsName
    .split(".")
    .map((label) => `DC=${escapeRdnValue(label)}`)
    .join(",");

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

  return toNode(root, domainDn);
}