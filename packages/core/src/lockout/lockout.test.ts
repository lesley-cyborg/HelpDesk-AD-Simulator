import { describe, expect, it } from "vitest";
import {
  isLockedOut,
  normalizeExpiredLockout,
  recordFailedAttempt,
  type LockoutPolicy,
  type LockoutState,
} from "./lockout";

const POLICY: LockoutPolicy = {
  threshold: 5,
  observationWindowMs: 30 * 60 * 1000,
  durationMs: 30 * 60 * 1000,
};
const EMPTY: LockoutState = {
  badPwdCount: 0,
  badPasswordTimeMs: null,
  lockoutTimeMs: null,
};

describe("account lockout", () => {
  it("locks on the fifth failure within the observation window", () => {
    let state = EMPTY;
    for (let attempt = 1; attempt <= 4; attempt++) {
      state = recordFailedAttempt(state, attempt * 1000, POLICY).state;
    }

    const result = recordFailedAttempt(state, 5000, POLICY);
    expect(result.lockedOut).toBe(true);
    expect(result.state.badPwdCount).toBe(5);
    expect(result.lockedUntilMs).toBe(5000 + POLICY.durationMs);
  });

  it("resets the count only after the observation window has elapsed", () => {
    const state = { badPwdCount: 4, badPasswordTimeMs: 1000, lockoutTimeMs: null };
    const result = recordFailedAttempt(state, 1000 + POLICY.observationWindowMs + 1, POLICY);
    expect(result.state.badPwdCount).toBe(1);
    expect(result.lockedOut).toBe(false);
  });

  it("does not lock when threshold is zero and normalizes expired lockouts", () => {
    const noLockout = recordFailedAttempt(EMPTY, 1000, { ...POLICY, threshold: 0 });
    expect(noLockout.lockedOut).toBe(false);

    const locked = { badPwdCount: 5, badPasswordTimeMs: 1000, lockoutTimeMs: 1000 };
    expect(isLockedOut(locked, 1000 + POLICY.durationMs - 1, POLICY)).toBe(true);
    expect(normalizeExpiredLockout(locked, 1000 + POLICY.durationMs, POLICY)).toEqual(EMPTY);
  });

  it("starts a fresh counter after an expired lockout", () => {
    const expired = { badPwdCount: 5, badPasswordTimeMs: 1000, lockoutTimeMs: 1000 };
    const result = recordFailedAttempt(expired, 1000 + POLICY.durationMs, POLICY);
    expect(result.state.badPwdCount).toBe(1);
    expect(result.lockedOut).toBe(false);
  });
});
