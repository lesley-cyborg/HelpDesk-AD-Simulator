import { describe, it, expect } from "vitest";
import { canNest } from "./nesting";
import type { GroupInfo } from "./types";

describe("canNest", () => {
  const globalGroup: GroupInfo = {
    id: "g1",
    groupType: -2147483646, // Global Security
    objectSid: "S-1-5-21-100"
  };

  const domainLocalGroup: GroupInfo = {
    id: "g2",
    groupType: -2147483644, // Domain Local Security
    objectSid: "S-1-5-21-101"
  };

  const universalGroup: GroupInfo = {
    id: "g3",
    groupType: -2147483640, // Universal Security
    objectSid: "S-1-5-21-102"
  };

  it("allows users in any group type", () => {
    expect(canNest(null, false, globalGroup)).toBe(true);
    expect(canNest(null, false, domainLocalGroup)).toBe(true);
    expect(canNest(null, false, universalGroup)).toBe(true);
  });

  it("allows Global groups in Global groups", () => {
    expect(canNest(globalGroup, true, globalGroup)).toBe(true);
  });

  it("rejects Domain Local groups in Global groups", () => {
    expect(canNest(domainLocalGroup, true, globalGroup)).toBe(false);
  });

  it("rejects Universal groups in Global groups", () => {
    expect(canNest(universalGroup, true, globalGroup)).toBe(false);
  });

  it("allows Global groups in Universal groups", () => {
    expect(canNest(globalGroup, true, universalGroup)).toBe(true);
  });

  it("allows Universal groups in Universal groups", () => {
    expect(canNest(universalGroup, true, universalGroup)).toBe(true);
  });

  it("rejects Domain Local groups in Universal groups", () => {
    expect(canNest(domainLocalGroup, true, universalGroup)).toBe(false);
  });

  it("allows any group type in Domain Local groups", () => {
    expect(canNest(globalGroup, true, domainLocalGroup)).toBe(true);
    expect(canNest(universalGroup, true, domainLocalGroup)).toBe(true);
    expect(canNest(domainLocalGroup, true, domainLocalGroup)).toBe(true);
  });
});