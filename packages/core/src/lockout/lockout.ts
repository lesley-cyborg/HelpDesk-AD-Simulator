export interface LockoutPolicy {
  threshold: number;
  observationWindowMs: number;
  durationMs: number;
}

export interface LockoutState {
  badPwdCount: number;
  badPasswordTimeMs: number | null;
  lockoutTimeMs: number | null;
}

export interface FailedAttemptResult {
  state: LockoutState;
  lockedOut: boolean;
  lockedUntilMs: number | null;
}

export function isLockedOut(state: LockoutState, nowMs: number, policy: LockoutPolicy): boolean {
  return state.lockoutTimeMs !== null && nowMs < state.lockoutTimeMs + policy.durationMs;
}

export function recordFailedAttempt(
  state: LockoutState,
  nowMs: number,
  policy: LockoutPolicy,
): FailedAttemptResult {
  if (state.badPwdCount < 0 || !Number.isInteger(state.badPwdCount)) {
    throw new Error("badPwdCount must be a non-negative integer");
  }
  if (policy.threshold < 0 || !Number.isInteger(policy.threshold)) {
    throw new Error("threshold must be a non-negative integer");
  }
  if (policy.observationWindowMs < 0 || policy.durationMs < 0) {
    throw new Error("lockout durations must be non-negative");
  }
  const activeState = normalizeExpiredLockout(state, nowMs, policy);
  if (isLockedOut(activeState, nowMs, policy)) {
    return {
      state: activeState,
      lockedOut: true,
      lockedUntilMs: activeState.lockoutTimeMs! + policy.durationMs,
    };
  }

  const outsideWindow =
    activeState.badPasswordTimeMs === null ||
    nowMs - activeState.badPasswordTimeMs > policy.observationWindowMs;
  const badPwdCount = outsideWindow ? 1 : activeState.badPwdCount + 1;
  const lockedOut = policy.threshold > 0 && badPwdCount >= policy.threshold;
  const lockoutTimeMs = lockedOut ? nowMs : null;
  const nextState: LockoutState = {
    badPwdCount,
    badPasswordTimeMs: nowMs,
    lockoutTimeMs,
  };

  return {
    state: nextState,
    lockedOut,
    lockedUntilMs: lockedOut ? nowMs + policy.durationMs : null,
  };
}

export function normalizeExpiredLockout(
  state: LockoutState,
  nowMs: number,
  policy: LockoutPolicy,
): LockoutState {
  if (state.lockoutTimeMs === null || isLockedOut(state, nowMs, policy)) return state;
  return { badPwdCount: 0, badPasswordTimeMs: null, lockoutTimeMs: null };
}
