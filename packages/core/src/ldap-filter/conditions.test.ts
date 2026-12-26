import { describe, expect, it } from "vitest";
import {
  buildConditionFilter,
  conditionToFilterFragment,
  matchesFilter,
  parseFilter,
  type SearchCondition,
} from "./ldap-filter";

describe("condition → filter fragment (ADUC Custom Search)", () => {
  const frag = (op: SearchCondition["op"], value = "spr") =>
    conditionToFilterFragment({ field: "city", op, value });

  it("maps each dialog condition to the verified grammar", () => {
    expect(frag("startsWith")).toBe("(city=spr*)");
    expect(frag("endsWith")).toBe("(city=*spr)");
    expect(frag("contains")).toBe("(city=*spr*)");
    expect(frag("equals")).toBe("(city=spr)");
    expect(frag("notEquals")).toBe("(!(city=spr))");
    expect(frag("present", "")).toBe("(city=*)");
    expect(frag("atLeast", "5")).toBe("(city>=5)");
    expect(frag("atMost", "5")).toBe("(city<=5)");
    expect(frag("bitAnd", "2")).toBe("(city:1.2.840.113556.1.4.803:=2)");
  });

  it("escapes metacharacters but keeps the wildcard unescaped", () => {
    expect(conditionToFilterFragment({ field: "cn", op: "contains", value: "a*b" })).toBe(
      "(cn=*a\\2ab*)",
    );
    expect(conditionToFilterFragment({ field: "cn", op: "equals", value: "O(Hara)" })).toBe(
      "(cn=O\\28Hara\\29)",
    );
  });

  it("rejects attribute names containing filter metacharacters", () => {
    expect(() => conditionToFilterFragment({ field: "cn)", op: "equals", value: "x" })).toThrow();
    expect(() => conditionToFilterFragment({ field: "", op: "equals", value: "x" })).toThrow();
  });
});

describe("buildConditionFilter (Condition List semantics)", () => {
  it("returns match-all for an empty list", () => {
    expect(buildConditionFilter([])).toBe("(objectClass=*)");
  });

  it("returns the bare fragment for a single condition", () => {
    expect(buildConditionFilter([{ field: "department", op: "equals", value: "Finance" }])).toBe(
      "(department=Finance)",
    );
  });

  it("ANDs multiple conditions", () => {
    expect(
      buildConditionFilter([
        { field: "objectClass", op: "equals", value: "user" },
        { field: "department", op: "startsWith", value: "Fi" },
      ]),
    ).toBe("(&(objectClass=user)(department=Fi*))");
  });

  it("produces filters that parse and match", () => {
    const ast = parseFilter(
      buildConditionFilter([
        { field: "objectClass", op: "equals", value: "user" },
        { field: "department", op: "equals", value: "Finance" },
      ]),
    );
    expect(matchesFilter({ objectClass: "user", department: "Finance" }, ast)).toBe(true);
    expect(matchesFilter({ objectClass: "user", department: "IT" }, ast)).toBe(false);
  });
});