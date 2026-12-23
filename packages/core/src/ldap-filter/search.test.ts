import { describe, expect, it } from "vitest";
import { applyScope, isSearchScope } from "./search";

//          root
//        /      \
//    users       it
//   /    \      /   \
//  a      b  servers c
//            |
//           dc1
const TREE = [
  { id: "root", parentId: null },
  { id: "users", parentId: "root" },
  { id: "it", parentId: "root" },
  { id: "a", parentId: "users" },
  { id: "b", parentId: "users" },
  { id: "servers", parentId: "it" },
  { id: "c", parentId: "it" },
  { id: "dc1", parentId: "servers" },
];

const ids = (list: typeof TREE) => [...list.map((e) => e.id)].sort();

describe("LDAP search scope (golden)", () => {
  it("base returns exactly the base entry", () => {
    expect(ids(applyScope(TREE, "it", "base"))).toEqual(["it"]);
    expect(ids(applyScope(TREE, "dc1", "base"))).toEqual(["dc1"]);
  });

  it("onelevel returns direct children, not the base", () => {
    expect(ids(applyScope(TREE, "it", "onelevel"))).toEqual(["c", "servers"]);
    expect(ids(applyScope(TREE, "users", "onelevel"))).toEqual(["a", "b"]);
    expect(applyScope(TREE, "dc1", "onelevel")).toEqual([]);
    expect(applyScope(TREE, "root", "onelevel").map((e) => e.id).sort()).toEqual(["it", "users"]);
  });

  it("subtree returns the base plus every descendant", () => {
    expect(ids(applyScope(TREE, "root", "subtree"))).toEqual(
      ["a", "b", "c", "dc1", "it", "root", "servers", "users"],
    );
    expect(ids(applyScope(TREE, "it", "subtree"))).toEqual(["c", "dc1", "it", "servers"]);
    expect(ids(applyScope(TREE, "dc1", "subtree"))).toEqual(["dc1"]);
  });

  it("returns [] for an unknown base id", () => {
    expect(applyScope(TREE, "no-such", "subtree")).toEqual([]);
    expect(applyScope(TREE, "no-such", "base")).toEqual([]);
    expect(applyScope(TREE, "no-such", "onelevel")).toEqual([]);
  });

  it("handles a parentless single-entry tree correctly", () => {
    const lone = [{ id: "lone", parentId: null }];
    expect(ids(applyScope(lone, "lone", "subtree"))).toEqual(["lone"]);
    expect(applyScope(lone, "lone", "onelevel")).toEqual([]);
    expect(ids(applyScope(lone, "lone", "base"))).toEqual(["lone"]);
  });
});

describe("isSearchScope", () => {
  it.each(["base", "onelevel", "subtree"] as const)("accepts '%s'", (s) => {
    expect(isSearchScope(s)).toBe(true);
  });
  it.each(["", "BASE", "sub", "children", 42, null, undefined])("rejects %p", (v) => {
    expect(isSearchScope(v)).toBe(false);
  });
});