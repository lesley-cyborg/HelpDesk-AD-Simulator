import { describe, it, expect } from "vitest";
import { buildObjectSid, parseSid, generateGuid } from "./sid";
import { createRng } from "../rng/index.js";

const DOMAIN_SID = "S-1-5-21-3623811015-3361044348-30300820";

describe("SID/RID/GUID", () => {
  it("builds an object SID from domain SID + RID", () => {
    expect(buildObjectSid(DOMAIN_SID, 500)).toBe(`${DOMAIN_SID}-500`);
    expect(buildObjectSid(DOMAIN_SID, 1001)).toBe(`${DOMAIN_SID}-1001`);
  });

  it("parses a SID back to domain + RID, rejecting junk", () => {
    expect(parseSid(`${DOMAIN_SID}-512`)).toEqual({ domainSid: DOMAIN_SID, rid: 512 });
    expect(parseSid("garbage")).toBeNull();
    expect(parseSid(`${DOMAIN_SID}-abc`)).toBeNull();
  });

  it("generates deterministic, well-formed GUIDs from a seed", () => {
    const a = generateGuid(createRng({ seed: 42 }));
    const b = generateGuid(createRng({ seed: 42 }));
    expect(a).toBe(b);
    expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
    expect(a[14]).toBe("4");
    expect(["8", "9", "a", "b"]).toContain(a[19]);
  });
});