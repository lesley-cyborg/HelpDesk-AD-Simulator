import { describe, expect, it } from "vitest";
import { BIT_AND_OID, compileFilter, escapeFilterValue, matchesFilter, parseFilter } from "./ldap-filter";
import { INVALID_GOLDEN, MATCH_GOLDEN, PARSE_GOLDEN } from "./golden";

describe("LDAP filter parser (golden)", () => {
  for (const c of PARSE_GOLDEN) {
    it(`parses ${c.filter}`, () => {
      expect(parseFilter(c.filter)).toEqual(c.ast);
    });
  }
});

describe("LDAP filter matcher (golden)", () => {
  for (const c of MATCH_GOLDEN) {
    it(`${c.filter} => ${c.expected} (${c.why})`, () => {
      expect(matchesFilter(c.entry, parseFilter(c.filter))).toBe(c.expected);
    });
  }
});

describe("LDAP filter rejects malformed input", () => {
  it("throws for every invalid golden filter", () => {
    for (const filter of INVALID_GOLDEN) {
      expect(() => parseFilter(filter), filter).toThrow();
    }
  });

  it("names the unsupported OID in the error", () => {
    expect(() => parseFilter("(cn:1.2.840.113556.1.4.804:=2)")).toThrow(/1\.2\.840\.113556\.1\.4\.804/);
  });

  it("guards against pathological nesting", () => {
    // Must be structurally VALID to reach the depth guard: only (& / (| / (! nest
    // in RFC 4515. 40 nested ANDs exceed MAX_DEPTH (32).
    const deep = "(&".repeat(40) + "(cn=x)" + ")".repeat(40);
    expect(() => parseFilter(deep)).toThrow(/nesting/i);
  });
});

describe("escaping", () => {
  it("escapes every character in Learn's table and round-trips through the parser", () => {
    const literal = "a*b(c)d\\e/f\u0000g";
    const escaped = escapeFilterValue(literal);
    expect(escaped).toBe("a\\2ab\\28c\\29d\\5ce\\2f f\\00g".replace(" ", ""));
    const ast = parseFilter(`(cn=${escaped})`);
    expect(ast).toEqual({ kind: "eq", attr: "cn", value: literal });
    expect(matchesFilter({ cn: literal }, ast)).toBe(true);
    expect(matchesFilter({ cn: "aXbYcZd" }, ast)).toBe(false);
  });

  it("compileFilter parses once and matches many", () => {
    const isDisabled = compileFilter(`(userAccountControl:${BIT_AND_OID}:=2)`);
    expect(isDisabled({ userAccountControl: 514 })).toBe(true);
    expect(isDisabled({ userAccountControl: 512 })).toBe(false);
  });
});