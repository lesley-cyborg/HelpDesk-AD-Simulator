import { describe, it, expect } from "vitest";
import { buildDn, parseDn, escapeDnValue, unescapeDnValue, dnParent, dnLeaf } from "./dn";

describe("DN escape/unescape", () => {
  it("escapes special characters per RFC 4514", () => {
    expect(escapeDnValue("O'Brien, Inc.")).toBe("O'Brien\\, Inc.");
    expect(escapeDnValue('John "Jack" Doe')).toBe('John \\"Jack\\" Doe');
    expect(escapeDnValue(" leading space")).toBe("\\ leading space");
  });

  it("round-trips values", () => {
    const cases = ["simple", "O'Brien, Inc.", 'with "quotes"', " leading", "trailing ", "both "];
    for (const v of cases) {
      expect(unescapeDnValue(escapeDnValue(v))).toBe(v);
    }
  });
});

describe("DN build/parse", () => {
  it("builds a valid DN from RDNs", () => {
    const dn = buildDn([
      { type: "CN", value: "Jordan Blake" },
      { type: "OU", value: "IT" },
      { type: "OU", value: "Employees" },
      { type: "OU", value: "Novatide" },
      { type: "DC", value: "novatide" },
      { type: "DC", value: "local" },
    ]);
    expect(dn).toBe("CN=Jordan Blake,OU=IT,OU=Employees,OU=Novatide,DC=novatide,DC=local");
  });

  it("parses a DN back to RDNs", () => {
    const dn = "CN=O'Brien\\, Inc.,OU=Sales,DC=example,DC=com";
    const rdns = parseDn(dn);
    expect(rdns).toEqual([
      { type: "CN", value: "O'Brien, Inc." },
      { type: "OU", value: "Sales" },
      { type: "DC", value: "example" },
      { type: "DC", value: "com" },
    ]);
  });
});

describe("DN navigation", () => {
  it("dnParent removes the leaf RDN", () => {
    const dn = "CN=Jordan Blake,OU=IT,DC=novatide,DC=local";
    expect(dnParent(dn)).toBe("OU=IT,DC=novatide,DC=local");
  });

  it("dnLeaf returns the first RDN value", () => {
    expect(dnLeaf("CN=Jordan Blake,OU=IT,DC=novatide,DC=local")).toBe("Jordan Blake");
  });
});