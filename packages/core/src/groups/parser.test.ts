import { describe, it, expect } from "vitest";
import { parseGroupType } from "./parser";
import { GroupScope } from "./types";

describe("parseGroupType", () => {
  it("parses Global Security group (-2147483646)", () => {
    const result = parseGroupType(-2147483646);
    expect(result.isSecurity).toBe(true);
    expect(result.scope).toBe(GroupScope.Global);
  });

  it("parses Domain Local Security group (-2147483644)", () => {
    const result = parseGroupType(-2147483644);
    expect(result.isSecurity).toBe(true);
    expect(result.scope).toBe(GroupScope.DomainLocal);
  });

  it("parses Universal Security group (-2147483640)", () => {
    const result = parseGroupType(-2147483640);
    expect(result.isSecurity).toBe(true);
    expect(result.scope).toBe(GroupScope.Universal);
  });

  it("parses Global Distribution group (2)", () => {
    const result = parseGroupType(2);
    expect(result.isSecurity).toBe(false);
    expect(result.scope).toBe(GroupScope.Global);
  });

  it("parses Domain Local Distribution group (4)", () => {
    const result = parseGroupType(4);
    expect(result.isSecurity).toBe(false);
    expect(result.scope).toBe(GroupScope.DomainLocal);
  });

  it("parses Universal Distribution group (8)", () => {
    const result = parseGroupType(8);
    expect(result.isSecurity).toBe(false);
    expect(result.scope).toBe(GroupScope.Universal);
  });

  it("throws on invalid scope bits", () => {
    expect(() => parseGroupType(1)).toThrow("Invalid group scope bits");
    expect(() => parseGroupType(3)).toThrow("Invalid group scope bits");
    expect(() => parseGroupType(16)).toThrow("Invalid group scope bits");
  });
});