// DN (Distinguished Name) parse/build/escape. Verified: RFC 4514 + MS Learn
// "Distinguished Names" (2026). We model the common subset; exotic syntax
// (hex, binary) is parked in ROADMAP.md.

export interface Rdn {
  type: string; // e.g., "CN", "OU", "DC"
  value: string;
}

// Characters that MUST be escaped in a DN value (RFC 4514 §2.4).
const ESCAPE_MAP: Record<string, string> = {
  "\\": "\\\\",
  ",": "\\,",
  "+": "\\+",
  '"': '\\"',
  "<": "\\<",
  ">": "\\>",
  ";": "\\;",
  "#": "\\#",
  "=": "\\=",
  "\n": "\\0A",
  "\r": "\\0D",
};

export function escapeDnValue(value: string): string {
  let out = "";
  for (const ch of value) {
    const esc = ESCAPE_MAP[ch];
    if (esc) {
      out += esc;
    } else if (ch.charCodeAt(0) < 0x20 || ch.charCodeAt(0) === 0x7f) {
      // Control characters -> hex escape
      out += "\\" + ch.charCodeAt(0).toString(16).padStart(2, "0").toUpperCase();
    } else {
      out += ch;
    }
  }
  // Leading/trailing spaces must be escaped
  if (out.startsWith(" ")) out = "\\ " + out.slice(1);
  if (out.endsWith(" ") && !out.endsWith("\\ ")) out = out.slice(0, -1) + "\\ ";
  return out;
}

export function unescapeDnValue(value: string): string {
  let out = "";
  let i = 0;
  while (i < value.length) {
    if (value[i] === "\\" && i + 1 < value.length) {
      const next = value[i + 1];
      const third = value[i + 2];
      if (next !== undefined && /[0-9a-fA-F]{2}/.test(next + (third ?? ""))) {
        out += String.fromCharCode(parseInt(next + (third ?? ""), 16));
        i += 3;
      } else if (next !== undefined && (next === " " || next in ESCAPE_MAP)) {
        out += next;
        i += 2;
      } else {
        out += value[i]!;
        i++;
      }
    } else {
      out += value[i]!;
      i++;
    }
  }
  return out;
}

export function buildDn(rdns: Rdn[]): string {
  return rdns.map((r) => `${r.type}=${escapeDnValue(r.value)}`).join(",");
}

export function parseDn(dn: string): Rdn[] {
  const rdns: Rdn[] = [];
  let current = "";
  let escape = false;
  for (let i = 0; i < dn.length; i++) {
    const ch = dn[i]!;
    if (escape) {
      current += ch;
      escape = false;
    } else if (ch === "\\") {
      current += ch;
      escape = true;
    } else if (ch === ",") {
      const [type, ...rest] = current.split("=");
      rdns.push({ type: type!.trim(), value: unescapeDnValue(rest.join("=")) });
      current = "";
    } else {
      current += ch;
    }
  }
  if (current) {
    const [type, ...rest] = current.split("=");
    rdns.push({ type: type!.trim(), value: unescapeDnValue(rest.join("=")) });
  }
  return rdns;
}

export function dnParent(dn: string): string {
  const rdns = parseDn(dn);
  rdns.shift(); // remove the leaf RDN
  return buildDn(rdns);
}

export function dnLeaf(dn: string): string {
  const rdns = parseDn(dn);
  return rdns[0]?.value ?? "";
}