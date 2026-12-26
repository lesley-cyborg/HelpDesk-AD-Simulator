import { describe, expect, it } from "vitest";
import { shouldUpdateLastLogonTimestamp } from "./last-logon";
import { createRng } from "../rng/index.js";

const DAY = 24 * 60 * 60 * 1000;

describe("lastLogonTimestamp update logic", () => {
  it("updates when never set (null or 0)", () => {
    const rng = createRng({ seed: 42 });
    expect(shouldUpdateLastLogonTimestamp(null, 100 * DAY, rng)).toBe(true);
    expect(shouldUpdateLastLogonTimestamp(0, 100 * DAY, rng)).toBe(true);
  });

  it("does not update if last logon was recent (< 9 days)", () => {
    const rng = createRng({ seed: 42 });
    const now = 100 * DAY;
    const stored = now - 5 * DAY; // 5 days ago
    expect(shouldUpdateLastLogonTimestamp(stored, now, rng)).toBe(false);
  });

  it("updates if last logon was very old (> 14 days)", () => {
    const rng = createRng({ seed: 42 });
    const now = 100 * DAY;
    const stored = now - 20 * DAY; // 20 days ago
    expect(shouldUpdateLastLogonTimestamp(stored, now, rng)).toBe(true);
  });

  it("respects the random offset boundary", () => {
    const rng1 = createRng({ seed: 1 });
    const rng2 = createRng({ seed: 999 });
    const now = 100 * DAY;
    
    // At 15 days, it should ALWAYS update regardless of random offset
    expect(shouldUpdateLastLogonTimestamp(now - 15 * DAY, now, rng1)).toBe(true);
    expect(shouldUpdateLastLogonTimestamp(now - 15 * DAY, now, rng2)).toBe(true);
    
    // At 8 days, it should NEVER update (max threshold is 14 days)
    expect(shouldUpdateLastLogonTimestamp(now - 8 * DAY, now, rng1)).toBe(false);
    expect(shouldUpdateLastLogonTimestamp(now - 8 * DAY, now, rng2)).toBe(false);
  });
});