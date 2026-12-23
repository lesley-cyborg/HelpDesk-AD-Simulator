// Golden fixtures for the LDAP filter parser/matcher. Kept as a .ts fixture so
// it stays inside the locked tree's "index.ts, *.ts, *.test.ts" rule.
import type { LdapEntry, LdapFilter } from "./ldap-filter";

export const PARSE_GOLDEN: { filter: string; ast: LdapFilter }[] = [
  { filter: "(objectClass=user)", ast: { kind: "eq", attr: "objectClass", value: "user" } },
  { filter: "(objectClass=*)", ast: { kind: "present", attr: "objectClass" } },
  {
    filter: "(&(objectClass=user)(department=Finance))",
    ast: {
      kind: "and",
      filters: [
        { kind: "eq", attr: "objectClass", value: "user" },
        { kind: "eq", attr: "department", value: "Finance" },
      ],
    },
  },
  {
    filter: "(|(cn=Alice)(cn=Bob))",
    ast: {
      kind: "or",
      filters: [
        { kind: "eq", attr: "cn", value: "Alice" },
        { kind: "eq", attr: "cn", value: "Bob" },
      ],
    },
  },
  {
    filter: "(!(objectClass=computer))",
    ast: { kind: "not", filter: { kind: "eq", attr: "objectClass", value: "computer" } },
  },
  {
    filter: "(cn=*bob*)",
    ast: { kind: "substring", attr: "cn", initial: null, any: ["bob"], final: null },
  },
  {
    filter: "(cn=andy*)",
    ast: { kind: "substring", attr: "cn", initial: "andy", any: [], final: null },
  },
  {
    filter: "(cn=a*b*c)",
    ast: { kind: "substring", attr: "cn", initial: "a", any: ["b"], final: "c" },
  },
  { filter: "(cn>=bob)", ast: { kind: "ge", attr: "cn", value: "bob" } },
  { filter: "(cn<=bob)", ast: { kind: "le", attr: "cn", value: "bob" } },
  {
    filter: "(userAccountControl:1.2.840.113556.1.4.803:=2)",
    ast: { kind: "bitAnd", attr: "userAccountControl", value: 2 },
  },
  { filter: "(cn=O\\28Contractor\\29)", ast: { kind: "eq", attr: "cn", value: "O(Contractor)" } },
];

export const MATCH_GOLDEN: { filter: string; entry: LdapEntry; expected: boolean; why: string }[] = [
  {
    filter: "(&(objectClass=user)(department=Finance))",
    entry: { objectClass: "user", department: "Finance" },
    expected: true,
    why: "brief acceptance case",
  },
  {
    filter: "(&(objectClass=user)(department=Finance))",
    entry: { objectClass: "user", department: "IT" },
    expected: false,
    why: "wrong department",
  },
  {
    filter: "(&(objectClass=user)(department=Finance))",
    entry: { objectClass: "group", department: "Finance" },
    expected: false,
    why: "wrong class",
  },
  {
    filter: "(department=Finance)",
    entry: { department: "finance" },
    expected: true,
    why: "equality is case-insensitive",
  },
  {
    filter: "(userAccountControl:1.2.840.113556.1.4.803:=2)",
    entry: { userAccountControl: 514 },
    expected: true,
    why: "512|2 disabled",
  },
  {
    filter: "(userAccountControl:1.2.840.113556.1.4.803:=2)",
    entry: { userAccountControl: 512 },
    expected: false,
    why: "normal account, bit clear",
  },
  {
    filter: "(userAccountControl:1.2.840.113556.1.4.803:=2)",
    entry: { userAccountControl: 66050 },
    expected: true,
    why: "Guest/krbtgt style disabled",
  },
  {
    filter: "(userAccountControl:1.2.840.113556.1.4.803:=2)",
    entry: { userAccountControl: 66048 },
    expected: false,
    why: "Administrator, enabled",
  },
  {
    filter: "(groupType:1.2.840.113556.1.4.803:=2147483648)",
    entry: { groupType: -2147483646 },
    expected: true,
    why: "32-bit signed: security bit set on global security group",
  },
  {
    filter: "(groupType:1.2.840.113556.1.4.803:=2147483648)",
    entry: { groupType: 2 },
    expected: false,
    why: "distribution group, security bit clear",
  },
  { filter: "(mail=*)", entry: { mail: "a@b.local" }, expected: true, why: "presence hit" },
  { filter: "(mail=*)", entry: {}, expected: false, why: "attribute absent" },
  { filter: "(mail=*)", entry: { mail: null }, expected: false, why: "null is absent" },
  { filter: "(mail=*)", entry: { mail: "" }, expected: false, why: "empty is absent" },
  { filter: "(cn=*bob*)", entry: { cn: "Bobby Smith" }, expected: true, why: "substring, case-insensitive" },
  { filter: "(cn=andy*)", entry: { cn: "Mandy" }, expected: false, why: "initial must anchor at start" },
  { filter: "(cn=a*b*c)", entry: { cn: "aXbYc" }, expected: true, why: "segments in order" },
  { filter: "(cn=a*b*c)", entry: { cn: "aXcYb" }, expected: false, why: "segments out of order" },
  { filter: "(!(objectClass=computer))", entry: { objectClass: "user" }, expected: true, why: "negation" },
  {
    filter: "(objectClass=user)",
    entry: { objectClass: ["top", "person", "user"] },
    expected: true,
    why: "multi-valued attribute",
  },
  {
    filter: "(userAccountControl>=512)",
    entry: { userAccountControl: 514 },
    expected: true,
    why: "numeric ordering",
  },
  { filter: "(cn<=bob)", entry: { cn: "carol" }, expected: false, why: "lexicographic ordering" },
  { filter: "(cn=a\\2ab)", entry: { cn: "a*b" }, expected: true, why: "escaped literal star" },
  { filter: "(OBJECTCLASS=user)", entry: { objectClass: "user" }, expected: true, why: "attribute name case" },
];

export const INVALID_GOLDEN: string[] = [
  "",
  "objectClass=user",
  "(objectClass=user",
  "(objectClass=user))",
  "(&)",
  "(!)",
  "(cn:1.2.840.113556.1.4.804:=2)",
  "(cn:1.2.840.113556.1.4.1941:=x)",
  "(userAccountControl:1.2.840.113556.1.4.803:=0x2)",
  "(cn=a\\2)",
];