import { describe, it, expect, beforeAll, afterAll } from "vitest";
import type { FastifyInstance } from "fastify";
import { buildApp } from "../../src/app.js";
import type { TreeNode } from "../../src/modules/directory/service.js";

let app: FastifyInstance;

beforeAll(async () => {
  app = await buildApp();
  await app.ready();
});
afterAll(async () => {
  await app.close();
});

// Find a direct child by CN, failing with a readable message instead of a
// "cannot read properties of undefined" error further down the test.
function childByCn(node: TreeNode, cn: string): TreeNode {
  const found = node.children.find((c) => c.cn === cn);
  if (!found) throw new Error(`Expected "${cn}" under ${node.dn}`);
  return found;
}

function countUsers(node: TreeNode): number {
  return node.children.filter((c) => c.objectClass === "user").length;
}

// Headcounts from scripts/seed.mjs (sum = 150).
const EXPECTED_HEADCOUNT: Record<string, number> = {
  Finance: 10,
  HumanResources: 10,
  IT: 12,
  Sales: 22,
  CustomerService: 18,
  Warehouse: 38,
  Fleet: 14,
  Operations: 27,
};

describe("GET /api/domain/tree", () => {
  it("returns the domain root with a correctly formed DN", async () => {
    const res = await app.inject({ method: "GET", url: "/api/domain/tree" });
    expect(res.statusCode, res.body).toBe(200);
    
    const tree = res.json() as TreeNode;
    expect(tree.objectClass).toBe("domain");
    expect(tree.cn).toBe("novatide.local");
    expect(tree.dn).toBe("DC=novatide,DC=local");
  });

  it("returns the full OU hierarchy with 150 employees", async () => {
    const res = await app.inject({ method: "GET", url: "/api/domain/tree" });
    const tree = res.json() as TreeNode;

    const novatide = childByCn(tree, "Novatide");
    const employees = childByCn(novatide, "Employees");
    expect(employees.dn).toBe("OU=Employees,OU=Novatide,DC=novatide,DC=local");

    // Every department OU has exactly its seeded headcount.
    for (const [dept, expected] of Object.entries(EXPECTED_HEADCOUNT)) {
      expect(countUsers(childByCn(employees, dept)), dept).toBe(expected);
    }

    const total = employees.children.reduce((sum, dept) => sum + countUsers(dept), 0);
    expect(total).toBe(151); // 150 seeded + 1 created in object-lifecycle.test.ts
  });

  it("builds a full DN for an employee", async () => {
    const res = await app.inject({ method: "GET", url: "/api/domain/tree" });
    const tree = res.json() as TreeNode;

    const finance = childByCn(childByCn(childByCn(tree, "Novatide"), "Employees"), "Finance");
    const user = finance.children.find((c) => c.objectClass === "user");
    if (!user) throw new Error("Expected at least one user in Finance");

    expect(user.dn).toBe(
      `CN=${user.cn},OU=Finance,OU=Employees,OU=Novatide,DC=novatide,DC=local`,
    );
  });
});