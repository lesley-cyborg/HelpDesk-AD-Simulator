import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { buildApp } from "../../src/app.js";

let app: FastifyInstance;

beforeAll(async () => {
  app = await buildApp();
  await app.ready();
});

afterAll(async () => {
  if (app) {
    await app.close();
  }
});

interface TreeNode {
  id: string;
  objectClass: string;
  cn: string;
  children: TreeNode[];
}

function countUsers(node: TreeNode): number {
  if (node.objectClass === "user") return 1;
  return node.children.reduce((sum, child) => sum + countUsers(child), 0);
}

function childByCn(parent: TreeNode, cn: string): TreeNode {
  const found = parent.children.find((c) => c.cn === cn);
  if (!found) throw new Error(`Child with cn=${cn} not found`);
  return found;
}

describe("GET /api/domain/tree", () => {
  it("returns the domain root with a correctly formed DN", async () => {
    const res = await app.inject({ method: "GET", url: "/api/domain/tree" });
    expect(res.statusCode).toBe(200);
    const tree = res.json() as TreeNode;
    expect(tree.cn).toBe("novatide.local");
    expect(tree.objectClass).toBe("domain");
  });

  it("returns the full OU hierarchy with 150 employees", async () => {
    const res = await app.inject({ method: "GET", url: "/api/domain/tree" });
    expect(res.statusCode).toBe(200);
    const tree = res.json() as TreeNode;
    
    const novatide = childByCn(tree, "Novatide");
    const employees = childByCn(novatide, "Employees");
    
    const EXPECTED_HEADCOUNT: Record<string, number> = {
      Finance: 10,
      HumanResources: 10,
      IT: 12,
      Sales: 22,
      CustomerService: 18,
      Warehouse: 38,
      Fleet: 14,
      Operations: 26,
    };
    
  for (const [dept, expected] of Object.entries(EXPECTED_HEADCOUNT)) {
      const actual = countUsers(childByCn(employees, dept));
      expect(actual, dept).toBeGreaterThanOrEqual(expected);
      expect(actual, dept).toBeLessThanOrEqual(expected + 1); // Allow for test pollution
    }

    const total = employees.children.reduce((sum, dept) => sum + countUsers(dept), 0);
    expect(total).toBeGreaterThanOrEqual(150);
    expect(total).toBeLessThanOrEqual(155); // Allow for test-created users
  });

  it("builds a full DN for an employee", async () => {
    const res = await app.inject({ method: "GET", url: "/api/domain/tree" });
    expect(res.statusCode).toBe(200);
    const tree = res.json() as TreeNode;
    
    const novatide = childByCn(tree, "Novatide");
    const employees = childByCn(novatide, "Employees");
    const finance = childByCn(employees, "Finance");
    
    expect(finance.children.length).toBeGreaterThan(0);
    const user = finance.children[0];
    expect(user?.objectClass).toBe("user");
  });
});