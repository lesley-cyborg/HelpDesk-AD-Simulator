// Pure LDAP filter parser + matcher (RFC 4515 subset used by AD).
// Verified against Microsoft Learn "Search Filter Syntax":
//   operators =, ~=, <=, >=, &, |, !   (we implement the brief's subset)
//   escapes  * \2a  ( \28  ) \29  \ \5c  NUL \00  / \2f
//   matching rule  <attr>:<OID>:=<decimal>
//   1.2.840.113556.1.4.803 LDAP_MATCHING_RULE_BIT_AND = ALL bits must match.
// Parked (not implemented): .804 bit-OR, .1941 IN_CHAIN, ~= approximate.
// No DB, no HTTP, no clock, no randomness.

export const BIT_AND_OID = "1.2.840.113556.1.4.803";

// [ASSUMPTION] guard against pathological nesting; AD documents no explicit limit.
const MAX_DEPTH = 32;

export type LdapFilter =
  | { kind: "and"; filters: LdapFilter[] }
  | { kind: "or"; filters: LdapFilter[] }
  | { kind: "not"; filter: LdapFilter }
  | { kind: "eq"; attr: string; value: string }
  | { kind: "present"; attr: string }
  | { kind: "substring"; attr: string; initial: string | null; any: string[]; final: string | null }
  | { kind: "ge"; attr: string; value: string }
  | { kind: "le"; attr: string; value: string }
  | { kind: "bitAnd"; attr: string; value: number };

export type LdapAttributeValue = string | number | boolean | null | undefined | readonly string[];
export type LdapEntry = Readonly<Record<string, LdapAttributeValue>>;

interface Cursor {
  s: string;
  i: number;
}

function peek(cur: Cursor): string {
  return cur.s[cur.i] ?? "";
}

function expectChar(cur: Cursor, ch: string): void {
  if (peek(cur) !== ch) throw new Error(`Expected '${ch}' at position ${cur.i}`);
  cur.i += 1;
}

/** Read an assertion value, decoding \XX escapes and tracking unescaped '*'. */
function readValue(cur: Cursor): { text: string; stars: number; parts: string[] } {
  const parts: string[] = [];
  let buf = "";
  let stars = 0;
  while (cur.i < cur.s.length) {
    const ch = cur.s[cur.i] ?? "";
    if (ch === ")") break;
    if (ch === "(") throw new Error(`Unescaped '(' in value at position ${cur.i}`);
    if (ch === "\\") {
      const hex = cur.s.slice(cur.i + 1, cur.i + 3);
      if (!/^[0-9a-fA-F]{2}$/.test(hex)) throw new Error(`Invalid escape at position ${cur.i}`);
      buf += String.fromCharCode(Number.parseInt(hex, 16));
      cur.i += 3;
      continue;
    }
    if (ch === "*") {
      parts.push(buf);
      buf = "";
      stars += 1;
      cur.i += 1;
      continue;
    }
    buf += ch;
    cur.i += 1;
  }
  parts.push(buf);
  return { text: parts.join(""), stars, parts };
}

function readEquality(cur: Cursor, attr: string): LdapFilter {
  const { stars, parts } = readValue(cur);
  if (stars === 0) return { kind: "eq", attr, value: parts[0] ?? "" };
  const first = parts[0] ?? "";
  const last = parts[parts.length - 1] ?? "";
  if (stars === 1 && first === "" && last === "") return { kind: "present", attr };
  return {
    kind: "substring",
    attr,
    initial: first === "" ? null : first,
    any: parts.slice(1, -1).filter((p) => p !== ""),
    final: last === "" ? null : last,
  };
}

function readItem(cur: Cursor): LdapFilter {
  const start = cur.i;
  while (/[A-Za-z0-9.;-]/.test(peek(cur))) cur.i += 1;
  const attr = cur.s.slice(start, cur.i);
  if (attr === "") throw new Error(`Expected an attribute name at position ${start}`);

  const op = peek(cur);
  if (op === "=") {
    cur.i += 1;
    return readEquality(cur, attr);
  }
  if (op === ">" || op === "<") {
    cur.i += 1;
    expectChar(cur, "=");
    const { text, stars } = readValue(cur);
    if (stars > 0) throw new Error("Wildcards are not allowed in >= / <= assertions");
    return { kind: op === ">" ? "ge" : "le", attr, value: text };
  }
  if (op === ":") {
    cur.i += 1;
    const oidStart = cur.i;
    while (/[0-9.]/.test(peek(cur))) cur.i += 1;
    const oid = cur.s.slice(oidStart, cur.i);
    expectChar(cur, ":");
    expectChar(cur, "=");
    const { text, stars } = readValue(cur);
    if (oid !== BIT_AND_OID) {
      throw new Error(`Unsupported matching rule OID '${oid}' (only ${BIT_AND_OID} is implemented)`);
    }
    if (stars > 0 || !/^-?\d+$/.test(text)) {
      throw new Error("Bitwise matching value must be a decimal number");
    }
    return { kind: "bitAnd", attr, value: Number(text) };
  }
  throw new Error(`Expected '=', '>=', '<=' or ':<OID>:=' after '${attr}'`);
}

function readFilter(cur: Cursor, depth: number): LdapFilter {
  if (depth > MAX_DEPTH) throw new Error(`Filter nesting exceeds ${MAX_DEPTH} levels`);
  expectChar(cur, "(");
  const head = peek(cur);
  let filter: LdapFilter;
  if (head === "&" || head === "|") {
    cur.i += 1;
    const filters: LdapFilter[] = [];
    while (peek(cur) === "(") filters.push(readFilter(cur, depth + 1));
    if (filters.length === 0) throw new Error(`Empty '${head}' filter list`);
    filter = head === "&" ? { kind: "and", filters } : { kind: "or", filters };
  } else if (head === "!") {
    cur.i += 1;
    filter = { kind: "not", filter: readFilter(cur, depth + 1) };
  } else {
    filter = readItem(cur);
  }
  expectChar(cur, ")");
  return filter;
}

export function parseFilter(input: string): LdapFilter {
  const cur: Cursor = { s: input.trim(), i: 0 };
  if (cur.s === "") throw new Error("Empty filter");
  const filter = readFilter(cur, 0);
  if (cur.i !== cur.s.length) throw new Error(`Unexpected trailing characters at position ${cur.i}`);
  return filter;
}

/** Escape a literal value for safe inclusion in a filter (Learn's table). */
export function escapeFilterValue(value: string): string {
  let out = "";
  for (const ch of value) {
    if (ch === "\\") out += "\\5c";
    else if (ch === "*") out += "\\2a";
    else if (ch === "(") out += "\\28";
    else if (ch === ")") out += "\\29";
    else if (ch === "\u0000") out += "\\00";
    else if (ch === "/") out += "\\2f";
    else out += ch;
  }
  return out;
}

/** Attribute names are case-insensitive; absent/null/empty count as no value. */
function valuesOf(entry: LdapEntry, attr: string): string[] {
  const key = Object.keys(entry).find((k) => k.toLowerCase() === attr.toLowerCase());
  if (key === undefined) return [];
  const raw = entry[key];
  if (raw === null || raw === undefined) return [];
  const list = (Array.isArray(raw) ? raw : [raw]) as readonly (string | number | boolean)[];
  return list.map((v) => String(v)).filter((v) => v !== "");
}

function substringMatches(
  value: string,
  initial: string | null,
  any: string[],
  final: string | null,
): boolean {
  const v = value.toLowerCase();
  let pos = 0;
  if (initial !== null) {
    const head = initial.toLowerCase();
    if (!v.startsWith(head)) return false;
    pos = head.length;
  }
  for (const segment of any) {
    const seg = segment.toLowerCase();
    const idx = v.indexOf(seg, pos);
    if (idx < 0) return false;
    pos = idx + seg.length;
  }
  if (final !== null) {
    const tail = final.toLowerCase();
    if (!v.endsWith(tail)) return false;
    if (v.length - tail.length < pos) return false;
  }
  return true;
}

function orderingMatches(values: string[], assertion: string, dir: "ge" | "le"): boolean {
  const assertionNum = Number(assertion);
  const assertionNumeric = assertion.trim() !== "" && Number.isFinite(assertionNum);
  return values.some((value) => {
    const valueNum = Number(value);
    if (assertionNumeric && value.trim() !== "" && Number.isFinite(valueNum)) {
      return dir === "ge" ? valueNum >= assertionNum : valueNum <= assertionNum;
    }
    const a = value.toLowerCase();
    const b = assertion.toLowerCase();
    return dir === "ge" ? a >= b : a <= b;
  });
}

// AD flag attributes are 32-bit. JS bitwise ops are SIGNED, so normalise both
// sides with >>> 0 or the groupType security bit (0x80000000) never matches.
function bitAndMatches(values: string[], mask: number): boolean {
  const want = mask >>> 0;
  return values.some((value) => {
    const n = Number(value);
    if (!Number.isFinite(n)) return false;
    return ((n & mask) >>> 0) === want;
  });
}

export function matchesFilter(entry: LdapEntry, filter: LdapFilter): boolean {
  switch (filter.kind) {
    case "and":
      return filter.filters.every((f) => matchesFilter(entry, f));
    case "or":
      return filter.filters.some((f) => matchesFilter(entry, f));
    case "not":
      return !matchesFilter(entry, filter.filter);
    case "present":
      return valuesOf(entry, filter.attr).length > 0;
    case "eq": {
      const want = filter.value.toLowerCase();
      return valuesOf(entry, filter.attr).some((v) => v.toLowerCase() === want);
    }
    case "substring":
      return valuesOf(entry, filter.attr).some((v) =>
        substringMatches(v, filter.initial, filter.any, filter.final),
      );
    case "ge":
      return orderingMatches(valuesOf(entry, filter.attr), filter.value, "ge");
    case "le":
      return orderingMatches(valuesOf(entry, filter.attr), filter.value, "le");
    case "bitAnd":
      return bitAndMatches(valuesOf(entry, filter.attr), filter.value);
  }
}

/** Convenience: parse once, then test many entries. */
export function compileFilter(input: string): (entry: LdapEntry) => boolean {
  const filter = parseFilter(input);
  return (entry) => matchesFilter(entry, filter);
}


// ---- ADUC "Find Custom Search" condition builder -------------------------
// The dialog's Field/Condition/Value rows are an authoring UI for an LDAP
// filter. Building the filter here (server-side) keeps RFC 4515 escaping in
// one place; the web app never hand-assembles filter strings.

export type ConditionOp =
  | "startsWith"
  | "endsWith"
  | "contains"
  | "equals"
  | "notEquals"
  | "present"
  | "atLeast"
  | "atMost"
  | "bitAnd"; // ADUC Custom Search "bitwise AND" for userAccountControl etc.

export const CONDITION_OPS: readonly ConditionOp[] = [
  "startsWith",
  "endsWith",
  "contains",
  "equals",
  "notEquals",
  "present",
  "atLeast",
  "atMost",
  "bitAnd",
] as const;

export function isConditionOp(value: unknown): value is ConditionOp {
  return typeof value === "string" && (CONDITION_OPS as readonly string[]).includes(value);
}

export interface SearchCondition {
  field: string;
  op: ConditionOp;
  value: string;
}

// Attribute names only — never let dialog input inject filter metacharacters.
const ATTRIBUTE_NAME_RE = /^[A-Za-z][A-Za-z0-9-]*$/;

export function conditionToFilterFragment(condition: SearchCondition): string {
  if (!ATTRIBUTE_NAME_RE.test(condition.field)) {
    throw new Error(`Invalid attribute name: ${condition.field}`);
  }
  const v = escapeFilterValue(condition.value); // wildcards appended AFTER escaping
  switch (condition.op) {
    case "startsWith":
      return `(${condition.field}=${v}*)`;
    case "endsWith":
      return `(${condition.field}=*${v})`;
    case "contains":
      return `(${condition.field}=*${v}*)`;
    case "equals":
      return `(${condition.field}=${v})`;
    case "notEquals":
      return `(!(${condition.field}=${v}))`;
    case "present":
      return `(${condition.field}=*)`;
    case "atLeast":
      return `(${condition.field}>=${v})`;
    case "atMost":
      return `(${condition.field}<=${v})`;
    case "bitAnd":
      // 1.2.840.113556.1.4.803 is LDAP_MATCHING_RULE_BIT_AND
      return `(${condition.field}:1.2.840.113556.1.4.803:=${v})`;
  }
}

/** Condition List semantics: all rows ANDed; empty list = match everything. */
export function buildConditionFilter(conditions: readonly SearchCondition[]): string {
  if (conditions.length === 0) return "(objectClass=*)";
  if (conditions.length === 1) return conditionToFilterFragment(conditions[0]!);
  return `(&${conditions.map((c) => conditionToFilterFragment(c)).join("")})`;
}