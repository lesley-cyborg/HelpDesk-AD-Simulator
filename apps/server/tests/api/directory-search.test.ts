import { describe, expect, it } from "vitest";
import { buildTestApp } from "../helpers.js";

describe("LDAP search endpoint", () => {
  it("returns Finance users with the brief acceptance filter", async () => {
    const app = await buildTestApp();
    const res = await app.inject({
      method: "POST",
      url: "/api/directory/search",
      payload: {
        baseId: "obj-domain-root",
        scope: "subtree",
        filter: "(&(objectClass=user)(department=Finance))",
      },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.count).toBe(10); // seeded 10 Finance employees
    expect(body.truncated).toBe(false);
    expect(body.entries.every((e: any) => e.department === "Finance")).toBe(true);
  });

  it("finds disabled users via bit-AND filter", async () => {
    const app = await buildTestApp();
    const res = await app.inject({
      method: "POST",
      url: "/api/directory/search",
      payload: {
        baseId: "obj-domain-root",
        scope: "subtree",
        filter: "(userAccountControl:1.2.840.113556.1.4.803:=2)",
      },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    // Guest (501) + krbtgt (502) are disabled; Administrator (500) is not.
    expect(body.count).toBe(2);
    const cns = body.entries.map((e: any) => e.cn).sort();
    expect(cns).toEqual(["Guest", "krbtgt"]);
  });

  it("respects onelevel scope", async () => {
    const app = await buildTestApp();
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
    expect(body.count).toBe(8); // 8 department OUs under Employees
  });

  it("rejects an invalid filter", async () => {
    const app = await buildTestApp();
    const res = await app.inject({
      method: "POST",
      url: "/api/directory/search",
      payload: {
        baseId: "obj-domain-root",
        scope: "subtree",
        filter: "objectClass=user", // missing parens
      },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().code).toBe("INVALID_FILTER");
  });

  it("enforces size limit", async () => {
    const app = await buildTestApp();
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
});