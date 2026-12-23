// Pure password-policy math. No DB, no HTTP, no clock reads, no hashing.
// Defaults verified against the real Default Domain Policy values:
// history 24, max age 42 days, min age 1 day, min length 7, complexity on.
// Complexity rules verified against Microsoft Learn "Password must meet
// complexity requirements" (3 of 5 categories + account/full-name token rule).

export interface PasswordPolicy {
  historyLength: number;
  maxAgeMs: number;
  minAgeMs: number;
  minLength: number;
  complexityEnabled: boolean;
}

const DAY_MS = 24 * 60 * 60 * 1000;

export const DEFAULT_DOMAIN_POLICY: PasswordPolicy = {
  historyLength: 24,
  maxAgeMs: 42 * DAY_MS,
  minAgeMs: 1 * DAY_MS,
  minLength: 7,
  complexityEnabled: true,
};

// Special characters counted by the Windows complexity policy. Currency symbols
// are explicitly NOT counted.
const SPECIAL_CHARS = "'-!\"#$%&()*,./:;?@[]^_`{|}~+<=>";

// displayName delimiters: commas, periods, dashes/hyphens, underscores, spaces,
// pound signs, tabs.
const NAME_DELIMITERS = /[,.\-_ #\t]/;

export type PasswordRejectionReason =
  | "too-short"
  | "complexity"
  | "contains-account-name"
  | "contains-full-name"
  | "min-age"
  | "history";

export type PasswordCheck =
  | { ok: true }
  | { ok: false; reason: PasswordRejectionReason; message: string };

/** How many of the five Windows character categories the password covers. */
export function countCategories(password: string): number {
  let upper = false;
  let lower = false;
  let digit = false;
  let special = false;
  let otherAlpha = false;
  for (const ch of password) {
    if (/\p{Lu}/u.test(ch)) upper = true;
    else if (/\p{Ll}/u.test(ch)) lower = true;
    else if (/[0-9]/.test(ch)) digit = true;
    else if (SPECIAL_CHARS.includes(ch)) special = true;
    else if (/\p{L}/u.test(ch)) otherAlpha = true; // alphabetic, uncased (e.g. CJK)
  }
  return [upper, lower, digit, special, otherAlpha].filter(Boolean).length;
}

/** samAccountName check: whole value, case-insensitive, skipped if < 3 chars. */
export function containsAccountName(password: string, samAccountName: string): boolean {
  if (samAccountName.length < 3) return false;
  return password.toLowerCase().includes(samAccountName.toLowerCase());
}

/** displayName tokens >= 3 chars must not appear in the password. */
export function containsFullNameToken(password: string, displayName: string): boolean {
  const lower = password.toLowerCase();
  return displayName
    .split(NAME_DELIMITERS)
    .filter((token) => token.length >= 3)
    .some((token) => lower.includes(token.toLowerCase()));
}

export interface ChangeContext {
  candidate: string;
  samAccountName: string;
  displayName: string;
  policy: PasswordPolicy;
  /** null = never set. 0 is the must-change flag and is handled by the caller. */
  pwdLastSetMs: number | null;
  nowMs: number;
  /** Admin reset bypasses history and min age [VERIFY]; length/complexity still apply. */
  isAdminReset: boolean;
  /** Caller hashes the candidate against stored history and reports a match. */
  matchesHistory: boolean;
}

export function evaluatePasswordChange(ctx: ChangeContext): PasswordCheck {
  const { candidate, policy } = ctx;

  if (candidate.length < policy.minLength) {
    return {
      ok: false,
      reason: "too-short",
      message: `Password must be at least ${policy.minLength} characters`,
    };
  }

  if (policy.complexityEnabled) {
    if (containsAccountName(candidate, ctx.samAccountName)) {
      return { ok: false, reason: "contains-account-name", message: "Password may not contain the account name" };
    }
    if (containsFullNameToken(candidate, ctx.displayName)) {
      return { ok: false, reason: "contains-full-name", message: "Password may not contain part of the full name" };
    }
    if (countCategories(candidate) < 3) {
      return {
        ok: false,
        reason: "complexity",
        message: "Password must use characters from at least three of five categories",
      };
    }
  }

  if (!ctx.isAdminReset) {
    if (ctx.pwdLastSetMs !== null && ctx.pwdLastSetMs > 0 && ctx.nowMs - ctx.pwdLastSetMs < policy.minAgeMs) {
      return { ok: false, reason: "min-age", message: "Password was changed too recently (minimum password age)" };
    }
    if (ctx.matchesHistory) {
      return { ok: false, reason: "history", message: `Password was used within the last ${policy.historyLength} passwords` };
    }
  }

  return { ok: true };
}

/** Max-age expiry. 0 max age = never expires; DONT_EXPIRE_PASSWORD overrides. */
export function isPasswordExpired(
  pwdLastSetMs: number | null,
  nowMs: number,
  policy: PasswordPolicy,
  dontExpire: boolean,
): boolean {
  if (dontExpire || policy.maxAgeMs <= 0) return false;
  if (pwdLastSetMs === null || pwdLastSetMs <= 0) return false; // must-change is a separate gate
  return nowMs - pwdLastSetMs > policy.maxAgeMs;
}