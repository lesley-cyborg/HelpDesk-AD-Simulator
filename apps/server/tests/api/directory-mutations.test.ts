import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { buildApp } from "../../src/app.js";
import type { ObjectDetail, TreeNode } from "../../src/modules/directory/service.js";

let app: FastifyInstance;

beforeAll(async () => {
  app = await buildApp();
  await app.ready();
});

afterAll(async () => {
  await cleanP1aTestArtifacts();
  await app.close();
});

async function cleanP1aTestArtifacts(): Promise<void> {
  const testObjects = await app.prisma.directoryObject.findMany({
    where: { cn: { in: ["P1aTestOU", "P1aRenamedOU"] } },
    select: { id: true },
  });
  const ids = testObjects.map((obj) => obj.id);
  if (ids.length > 0) {
    await app.prisma.auditEvent.deleteMany({ where: { targetId: { in: ids } } });
    await app.prisma.directoryObject.deleteMany({ where: { id: { in: ids } } });
  }
}

async function tree(): Promise<TreeNode> {
  const res = await app.inject({ method: "GET", url: "/api/domain/tree" });
  expect(res.statusCode).toBe(200);
  return res.json() as TreeNode;
}

function descendant(node: TreeNode, cn: string): TreeNode | undefined {
  if (node.cn === cn) return node;
  for (const child of node.children) {
    const found = descendant(child, cn);
    if (found) return found;
  }
  return undefined;
}

describe("P1a directory mutations", () => {
  it("returns object-detail fields for a seeded employee", async () => {
    const root = await tree();
    const finance = descendant(root, "Finance");
    const employee = finance?.children.find((node) => node.objectClass === "user");
    expect(employee).toBeDefined();

    const res = await app.inject({
      method: "GET",
      url: `/api/domain/objects/${employee!.id}`,
    });
    expect(res.statusCode).toBe(200);
    const detail = res.json() as ObjectDetail;
    expect(detail.objectClass).toBe("user");
    expect(detail.dn).toContain("OU=Finance");
    expect(detail.objectSid).toMatch(/^S-1-5-21-/);
    expect(detail.userAccountControl).toBeTypeOf("number");
    expect(detail.uacFlags).toContain("NORMAL_ACCOUNT");
  });

  it("creates, renames, moves, and tombstones an OU", async () => {
    await cleanP1aTestArtifacts();
    const root = await tree();
    const novatide = descendant(root, "Novatide");
    expect(novatide).toBeDefined();
    const createRes = await app.inject({
      method: "POST",
      url: "/api/domain/objects",
      payload: {
        objectClass: "ou",
        cn: "P1aTestOU",
        parentId: novatide!.id,
        description: "P1a mutation test",
      },
    });
    expect(createRes.statusCode, createRes.body).toBe(201);
    const created = createRes.json() as ObjectDetail;
    expect(created.dn).toBe("OU=P1aTestOU,OU=Novatide,DC=novatide,DC=local");

    const renameRes = await app.inject({
      method: "PATCH",
      url: `/api/domain/objects/${created.id}`,
      payload: { cn: "P1aRenamedOU" },
    });
    expect(renameRes.statusCode, renameRes.body).toBe(200);
    expect((renameRes.json() as ObjectDetail).dn).toContain("OU=P1aRenamedOU");

    const moveRes = await app.inject({
      method: "PATCH",
      url: `/api/domain/objects/${created.id}`,
      payload: { parentId: root.id },
    });
    expect(moveRes.statusCode, moveRes.body).toBe(200);
    expect((moveRes.json() as ObjectDetail).dn).toBe("OU=P1aRenamedOU,DC=novatide,DC=local");

    const deleteRes = await app.inject({
      method: "DELETE",
      url: `/api/domain/objects/${created.id}`,
    });
    expect(deleteRes.statusCode, deleteRes.body).toBe(200);
    expect((deleteRes.json() as ObjectDetail).isDeleted).toBe(true);

    const tombstonesRes = await app.inject({
      method: "GET",
      url: "/api/domain/tombstones",
    });
    expect(tombstonesRes.statusCode).toBe(200);
    expect((tombstonesRes.json() as ObjectDetail[]).some((obj) => obj.id === created.id)).toBe(true);
  });

  it("blocks deletion of an object protected from accidental deletion", async () => {
    const root = await tree();
    const protectedOu = descendant(root, "Domain Controllers");
    expect(protectedOu).toBeDefined();

    const res = await app.inject({
      method: "DELETE",
      url: `/api/domain/objects/${protectedOu!.id}`,
    });
    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe("PROTECTED_FROM_DELETION");
  });

  it("prevents renaming or moving the domain root", async () => {
    const root = await tree();
    const res = await app.inject({
      method: "PATCH",
      url: `/api/domain/objects/${root.id}`,
      payload: { cn: "renamed.local" },
    });
    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe("PROTECTED_DOMAIN_ROOT");
  });
});
