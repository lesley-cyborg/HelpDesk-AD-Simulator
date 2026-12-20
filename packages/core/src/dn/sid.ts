import type { Rng } from "../rng/index.js";

// objectSID = domain SID + RID. Well-known RIDs < 1000; new objects from 1000 up.
export function buildObjectSid(domainSid: string, rid: number): string {
  return `${domainSid}-${rid}`;
}

export interface ParsedSid {
  domainSid: string;
  rid: number;
}

export function parseSid(sid: string): ParsedSid | null {
  const idx = sid.lastIndexOf("-");
  if (idx <= 0) return null;
  const rid = Number(sid.slice(idx + 1));
  if (!Number.isInteger(rid) || rid < 0) return null;
  return { domainSid: sid.slice(0, idx), rid };
}

// Deterministic objectGUID (v4-format) from the seeded RNG. Immutable for life.
// Math.floor is allowed; randomness comes ONLY from the injected seeded RNG.
export function generateGuid(rng: Rng): string {
  const bytes = Array.from({ length: 16 }, () => Math.floor(rng.next() * 256));
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = bytes.map((byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}