import { describe, expect, it, beforeAll, afterAll } from "vitest";
import type { FastifyInstance } from "fastify";
import { buildApp } from "../../src/app.js";

let app: FastifyInstance;

beforeAll(async () => {
  app = await buildApp();
  await app.ready();
});

afterAll(async () => {
  await app.close();
});

describe("LDAP search endpoint", () => {
  it("returns Finance users with the brief acceptance filter", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/api/directory/search",
      payload: {
        baseId: "obj-domain-root",
        scope: "subtree",
        filter: "(&(objectClass=user)(department=Finance))",
        attributes: ["cn", "department", "objectClass"],
      },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.count).toBe(10);
    expect(body.truncated).toBe(false);
    expect(body.entries.every((e: { department?: string }) => e.department === "Finance")).toBe(true);
  });

  it("finds disabled users via bit-AND filter", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/api/directory/search",
      payload: {
        baseId: "obj-domain-root",
        scope: "subtree",
        filter: "(userAccountControl:1.2.840.113556.1.4.803:=2)",
        attributes: ["cn", "userAccountControl"],
      },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.count).toBe(2);
    const cns = body.entries.map((e: { cn: string }) => e.cn).sort();
    expect(cns).toEqual(["Guest", "krbtgt"]);
  });

  it("respects onelevel scope", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/api/directory/search",
      payload: {
        baseId: "ou-employees",
        scope: "onelevel",
        filter: "(objectClass=ou)",
      },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.count).toBe(8);
  });

  it("rejects an invalid filter", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/api/directory/search",
      payload: {
        baseId: "obj-domain-root",
        scope: "subtree",
        filter: "objectClass=user",
      },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error?.code ?? res.json().code).toBe("INVALID_FILTER");
  });

  it("enforces size limit", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/api/directory/search",
      payload: {
        baseId: "obj-domain-root",
        scope: "subtree",
        filter: "(objectClass=user)",
        sizeLimit: 5,
      },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.entries.length).toBe(5);
    expect(body.count).toBeGreaterThan(5);
    expect(body.truncated).toBe(true);
  });

  it("searches via ADUC-style conditions (Custom Search rows)", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/api/directory/search",
      payload: {
        baseId: "obj-domain-root",
        scope: "subtree",
        conditions: [{ field: "department", op: "equals", value: "Finance" }],
      },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().count).toBe(10);
  });

  it("ANDs multiple conditions like the Condition List", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/api/directory/search",
      payload: {
        baseId: "obj-domain-root",
        scope: "subtree",
        conditions: [
          { field: "objectClass", op: "equals", value: "user" },
          { field: "cn", op: "startsWith", value: "Dormant" },
        ],
      },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().count).toBe(1);
  });

  it("rejects supplying both filter and conditions", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/api/directory/search",
      payload: {
        baseId: "obj-domain-root",
        scope: "subtree",
        filter: "(objectClass=user)",
        conditions: [],
      },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error?.code ?? res.json().code).toBe("AMBIGUOUS_SEARCH");
  });

  it("rejects a condition whose field name carries metacharacters", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/api/directory/search",
      payload: {
        baseId: "obj-domain-root",
        scope: "subtree",
        conditions: [{ field: "cn)", op: "equals", value: "x" }],
      },
    });
    expect(res.statusCode).toBe(400);
  });

  it("rejects an unknown condition op", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/api/directory/search",
      payload: {
        baseId: "obj-domain-root",
        scope: "subtree",
        conditions: [{ field: "cn", op: "sounds-like", value: "x" }],
      },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error?.code ?? res.json().code).toBe("INVALID_CONDITION");
  });
});