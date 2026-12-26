import type { Rng } from "../rng/index.js";

const FOURTEEN_DAYS_MS = 14 * 24 * 60 * 60 * 1000;
const FIVE_DAYS_MS = 5 * 24 * 60 * 60 * 1000;

/**
 * Determines if lastLogonTimestamp should be updated.
 * Real AD updates it only if the stored value is older than (14 days - random(0-5 days)).
 * This reduces replication traffic for frequently logging-in users.
 * [VERIFY] Exact algorithm on Microsoft Learn, but this matches the documented behavior.
 */
export function shouldUpdateLastLogonTimestamp(
  storedTimestampMs: number | null,
  nowMs: number,
  rng: Rng,
): boolean {
  if (storedTimestampMs === null || storedTimestampMs <= 0) {
    return true; // Never set, so update it immediately
  }
  
  const randomOffsetMs = Math.floor(rng.next() * (FIVE_DAYS_MS + 1));
  const thresholdMs = FOURTEEN_DAYS_MS - randomOffsetMs;
  const ageMs = nowMs - storedTimestampMs;
  
  return ageMs >= thresholdMs;
}