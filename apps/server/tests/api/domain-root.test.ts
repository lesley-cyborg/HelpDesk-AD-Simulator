import { describe, it, expect, beforeAll, afterAll } from "vitest";
import type { FastifyInstance } from "fastify";
import { buildApp } from "../../src/app.js";

// Requires a seeded DB (pnpm db:seed). Uses app.inject — no real network.
let app: FastifyInstance;

beforeAll(async () => {
  app = await buildApp();
  await app.ready();
});

afterAll(async () => {
  await app.close();
});

describe("GET /api/domain/root", () => {
  it("returns the seeded domain root from the DB", async () => {
    const res = await app.inject({ method: "GET", url: "/api/domain/root" });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.dnsName).toBe("novatide.local");
    expect(body.netbiosName).toBe("NOVATIDE");
    expect(body.dn).toBe("DC=novatide,DC=local");
    expect(body.forest).toBe("novatide.local");
  });

  it("health check responds ok", async () => {
    const res = await app.inject({ method: "GET", url: "/api/health" });
    expect(res.statusCode).toBe(200);
    expect(res.json().status).toBe("ok");
  });
});