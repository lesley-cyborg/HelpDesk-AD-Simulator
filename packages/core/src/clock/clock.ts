// THE time source for the whole simulator. Pure: no DB, no HTTP, no wall-clock.
// Time is frozen at a fixed lab epoch and only moves when explicitly advanced
// (UI fast-forward / tests). This makes every time-dependent rule reproducible.
// Date.parse / new Date(ms) are deterministic here and ALLOWED (core/clock is
// exempt from the lint ban); everywhere else must inject a Clock instead.

export interface Clock {
  /** Virtual "now" as epoch milliseconds. */
  now(): number;
  /** Virtual "now" as ISO-8601 UTC (always ends in Z). */
  nowIso(): string;
  /** Fast-forward by ms (>= 0). Throws on negative — time never rewinds. */
  advance(ms: number): void;
  /** Set the absolute offset (used to restore persisted fast-forward state). */
  setOffset(ms: number): void;
  /** Current offset from the lab epoch, in ms. */
  offsetMs(): number;
}

export interface ClockOptions {
  /** Fixed lab epoch, e.g. "2026-01-05T08:00:00Z". */
  startUtc: string;
  /** Persisted fast-forward offset (SimState.clockOffsetMs). Defaults to 0. */
  offsetMs?: number;
}

export function epochMsToIso(epochMs: number): string {
  if (!Number.isFinite(epochMs)) throw new Error("epochMs must be finite");
  return new Date(epochMs).toISOString();
}

export function createClock(opts: ClockOptions): Clock {
  const base = Date.parse(opts.startUtc);
  if (Number.isNaN(base)) {
    throw new Error(`Invalid startUtc: ${opts.startUtc}`);
  }
  let offset = opts.offsetMs ?? 0;

  return {
    now: () => base + offset,
    nowIso: () => new Date(base + offset).toISOString(),
    advance: (ms) => {
      if (ms < 0) throw new Error("clock cannot go backwards");
      offset += ms;
    },
    setOffset: (ms) => {
      offset = ms;
    },
    offsetMs: () => offset,
  };
}