import { describe, it, expect } from "vitest";
import { createClock } from "./clock";

const START = "2026-01-05T08:00:00Z";

describe("virtual clock", () => {
  it("starts at the fixed lab epoch", () => {
    const c = createClock({ startUtc: START });
    expect(c.nowIso()).toBe("2026-01-05T08:00:00.000Z");
    expect(c.offsetMs()).toBe(0);
  });

  it("fast-forwards by advancing the offset", () => {
    const c = createClock({ startUtc: START });
    c.advance(90 * 60 * 1000); // +90 minutes
    expect(c.nowIso()).toBe("2026-01-05T09:30:00.000Z");
    expect(c.offsetMs()).toBe(5_400_000);
  });

  it("honors a persisted offset and refuses to go backwards", () => {
    const c = createClock({ startUtc: START, offsetMs: 60_000 });
    expect(c.nowIso()).toBe("2026-01-05T08:01:00.000Z");
    expect(() => c.advance(-1)).toThrow();
  });

  it("rejects an invalid epoch", () => {
    expect(() => createClock({ startUtc: "not-a-date" })).toThrow();
  });
});