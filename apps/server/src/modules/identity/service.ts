import type { PrismaClient } from "@prisma/client";
import { randomBytes, scryptSync } from "node:crypto";
import {
  DEFAULT_DOMAIN_POLICY,
  evaluatePasswordChange,
  isPasswordExpired,
} from "@hds/core/password-policy";

import { SECURITY_EVENT, UAC } from "@hds/shared";
import { isLockedOut, normalizeExpiredLockout, recordFailedAttempt } from "@hds/core/lockout";
import { resolveReplicationConflict, type ReplicationValue } from "@hds/core/replication";
import { epochMsToIso, type Clock } from "@hds/core/clock";
import type { Rng } from "@hds/core/rng";
import { shouldUpdateLastLogonTimestamp } from "@hds/core/last-logon";
import { recordAuditEvent } from "../audit/service.js";
import { resolveEffectivePasswordPolicy } from "../directory/gpo-service.js";
import { evaluateDelegation, type Ace, type DelegationContext } from "@hds/core/delegation";


const FILETIME_EPOCH_OFFSET = 116_444_736_000_000_000n;
const FILETIME_TICKS_PER_MS = 10_000n;

export const LAB_LOCKOUT_POLICY = {
  threshold: 5,
  observationWindowMs: 30 * 60 * 1000,
  durationMs: 30 * 60 * 1000,
} as const;

function toFileTime(epochMs: number): bigint {
  return BigInt(Math.trunc(epochMs)) * FILETIME_TICKS_PER_MS + FILETIME_EPOCH_OFFSET;
}

function fromFileTime(fileTime: bigint): number | null {
  if (fileTime === 0n) return null;
  return Number((fileTime - FILETIME_EPOCH_OFFSET) / FILETIME_TICKS_PER_MS);
}

function notFound(code: string, message: string): Error {
  return Object.assign(new Error(message), { statusCode: 404, code });
}


// scrypt via node:crypto — no extra dependency, no native build. Salt is random
// by design (a deterministic salt would be a vulnerability).
function hashPassword(password: string, salt: string): string {
  return scryptSync(password, salt, 64).toString("hex");
}

async function matchesPasswordHistory(
  prisma: PrismaClient,
  account: { id: string; passwordHash: string | null; passwordSalt: string | null },
  candidate: string,
): Promise<boolean> {
  if (account.passwordHash && account.passwordSalt) {
    if (hashPassword(candidate, account.passwordSalt) === account.passwordHash) return true;
  }
  const rows = await prisma.passwordHistory.findMany({
    where: { directoryObjectId: account.id },
    orderBy: { setAt: "desc" },
    take: DEFAULT_DOMAIN_POLICY.historyLength,
  });
  return rows.some((row) => hashPassword(candidate, row.salt) === row.hash);
}

/** Archive the current hash, trim to history length, then store the new one. */
async function storePassword(
  prisma: PrismaClient,
  account: { id: string; passwordHash: string | null; passwordSalt: string | null },
  candidate: string,
  nowMs: number,
): Promise<void> {
  if (account.passwordHash && account.passwordSalt) {
    await prisma.passwordHistory.create({
      data: {
        directoryObjectId: account.id,
        salt: account.passwordSalt,
        hash: account.passwordHash,
        setAt: BigInt(nowMs),
      },
    });
    const stale = await prisma.passwordHistory.findMany({
      where: { directoryObjectId: account.id },
      orderBy: { setAt: "desc" },
      skip: DEFAULT_DOMAIN_POLICY.historyLength,
      select: { id: true },
    });
    if (stale.length > 0) {
      await prisma.passwordHistory.deleteMany({ where: { id: { in: stale.map((row) => row.id) } } });
    }
  }
  const salt = randomBytes(16).toString("hex");
  await prisma.directoryObject.update({
    where: { id: account.id },
    data: { passwordSalt: salt, passwordHash: hashPassword(candidate, salt) },
  });
}

function policyRejection(message: string): Error {
  return Object.assign(new Error(message), { statusCode: 400, code: "PASSWORD_POLICY_REJECTED" });
}

export async function listDomainControllers(prisma: PrismaClient) {
  return prisma.domainController.findMany({
    orderBy: { name: "asc" },
    select: { id: true, name: true },
  });
}

export async function listIdentityAccounts(prisma: PrismaClient) {
  const domain = await prisma.domain.findFirst();
  if (!domain) throw notFound("NOT_SEEDED", "Domain not seeded");
  return prisma.directoryObject.findMany({
    where: {
      domainId: domain.id,
      isDeleted: false,
      objectClass: { in: ["user", "computer", "serviceAccount"] },
    },
    orderBy: [{ displayName: "asc" }, { cn: "asc" }],
    select: { id: true, cn: true, displayName: true, sAMAccountName: true },
  });
}

async function writeReplicatedLastLogon(
  prisma: PrismaClient,
  accountId: string,
  dcId: string,
  nowMs: number,
): Promise<void> {
  const attributeName = "lastLogonTimestamp";
  const existing = await prisma.replicationMetadata.findMany({
    where: { directoryObjectId: accountId, attributeName },
  });
  const version = existing.reduce((max, change) => Math.max(max, change.version), 0) + 1;
  const value = toFileTime(nowMs).toString();
  const candidates: ReplicationValue<string>[] = existing.map((change) => ({
    value: change.value,
    version: change.version,
    originatingTimeMs: fromFileTime(change.originatingTime) ?? 0,
    originatingDcId: change.originatingDcId,
  }));
  candidates.push({ value, version, originatingTimeMs: nowMs, originatingDcId: dcId });
  const winner = resolveReplicationConflict(candidates);
  if (!winner) throw new Error("Cannot resolve an empty replication set");

  await prisma.replicationMetadata.create({
    data: {
      directoryObjectId: accountId,
      attributeName,
      version,
      originatingTime: toFileTime(nowMs),
      originatingDcId: dcId,
      value,
    },
  });
  await prisma.directoryObject.update({
    where: { id: accountId },
    data: { lastLogonTimestamp: BigInt(winner.value) },
  });
}

export async function attemptLogon(
  prisma: PrismaClient,
  clock: Clock,
  rng: Rng,
  input: { accountId: string; domainControllerId: string; credentialValid: boolean },
  actor: string,
) {
  const account = await prisma.directoryObject.findUnique({ where: { id: input.accountId } });
  if (!account || account.isDeleted || !["user", "computer", "serviceAccount"].includes(account.objectClass)) {
    throw notFound("ACCOUNT_NOT_FOUND", "Account not found");
  }
  const { policy } = await resolveEffectivePasswordPolicy(prisma, account.id);
  const dc = await prisma.domainController.findUnique({ where: { id: input.domainControllerId } });
  if (!dc || dc.domainId !== account.domainId) {
    throw notFound("DOMAIN_CONTROLLER_NOT_FOUND", "Domain controller not found for this account");
  }

  let state = await prisma.dcObjectState.findUnique({
    where: {
      directoryObjectId_domainControllerId: {
        directoryObjectId: account.id,
        domainControllerId: dc.id,
      },
    },
  });
  if (!state) {
    state = await prisma.dcObjectState.create({
      data: { directoryObjectId: account.id, domainControllerId: dc.id },
    });
  }

  const nowMs = clock.now();
  let lockoutTimeMs = fromFileTime(account.lockoutTime);
  const lockState = normalizeExpiredLockout(
    {
      badPwdCount: state.badPwdCount,
      badPasswordTimeMs: fromFileTime(state.badPasswordTime),
      lockoutTimeMs,
    },
    nowMs,
    LAB_LOCKOUT_POLICY,
  );
  if (lockoutTimeMs !== null && lockState.lockoutTimeMs === null) {
    await prisma.directoryObject.update({
      where: { id: account.id },
      data: { lockoutTime: 0n },
    });
    await prisma.dcObjectState.updateMany({
      where: { directoryObjectId: account.id },
      data: { badPwdCount: 0, badPasswordTime: 0n },
    });
    state = { ...state, badPwdCount: 0, badPasswordTime: 0n };
    lockoutTimeMs = null;
  }

  const disabled = (account.userAccountControl & UAC.ACCOUNTDISABLE) !== 0;
  if (lockoutTimeMs !== null && isLockedOut(lockState, nowMs, LAB_LOCKOUT_POLICY)) {
    await recordAuditEvent(prisma, {
      eventId: SECURITY_EVENT.LOGON_FAILURE,
      occurredAt: clock.nowIso(),
      actor,
      targetId: account.id,
      domainControllerId: dc.id,
      outcome: "locked",
    });
    return {
      accountId: account.id,
      domainControllerId: dc.id,
      succeeded: false,
      lockedOut: true,
      lockedUntil: epochMsToIso(lockoutTimeMs + LAB_LOCKOUT_POLICY.durationMs),
      badPwdCount: state.badPwdCount,
    };
  }

  if (disabled) {
    await recordAuditEvent(prisma, {
      eventId: SECURITY_EVENT.LOGON_FAILURE,
      occurredAt: clock.nowIso(),
      actor,
      targetId: account.id,
      domainControllerId: dc.id,
      outcome: "disabled",
    });
    return {
      accountId: account.id,
      domainControllerId: dc.id,
      succeeded: false,
      lockedOut: false,
      lockedUntil: null,
      badPwdCount: state.badPwdCount,
    };
  }

  if (!input.credentialValid) {
    const badPasswordTimeMs = fromFileTime(state.badPasswordTime);
    const outsideObservationWindow =
      badPasswordTimeMs === null ||
      nowMs - badPasswordTimeMs > LAB_LOCKOUT_POLICY.observationWindowMs;
    if (outsideObservationWindow && state.badPwdCount > 0) {
      await prisma.dcObjectState.updateMany({
        where: {
          directoryObjectId: account.id,
          domainControllerId: dc.id,
          badPwdCount: state.badPwdCount,
          badPasswordTime: state.badPasswordTime,
        },
        data: { badPwdCount: 0, badPasswordTime: 0n },
      });
    }

    const updatedState = await prisma.dcObjectState.update({
      where: {
        directoryObjectId_domainControllerId: {
          directoryObjectId: account.id,
          domainControllerId: dc.id,
        },
      },
      data: {
        badPwdCount: { increment: 1 },
        badPasswordTime: toFileTime(nowMs),
      },
    });
    const result = recordFailedAttempt(
      {
        badPwdCount: updatedState.badPwdCount - 1,
        badPasswordTimeMs: nowMs,
        lockoutTimeMs,
      },
      nowMs,
      LAB_LOCKOUT_POLICY,
    );
    let lockoutEventCreated = false;
    if (result.lockedOut) {
      const lockoutUpdate = await prisma.directoryObject.updateMany({
        where: { id: account.id, lockoutTime: 0n },
        data: { lockoutTime: toFileTime(nowMs) },
      });
      lockoutEventCreated = lockoutUpdate.count > 0;
    }

    await recordAuditEvent(prisma, {
      eventId: SECURITY_EVENT.LOGON_FAILURE,
      occurredAt: clock.nowIso(),
      actor,
      targetId: account.id,
      domainControllerId: dc.id,
      outcome: result.lockedOut ? "locked" : "invalid-credential",
    });
    if (lockoutEventCreated) {
      await recordAuditEvent(prisma, {
        eventId: SECURITY_EVENT.USER_LOCKED_OUT,
        occurredAt: clock.nowIso(),
        actor,
        targetId: account.id,
        domainControllerId: dc.id,
        outcome: "locked",
      });
    }

    return {
      accountId: account.id,
      domainControllerId: dc.id,
      succeeded: false,
      lockedOut: result.lockedOut,
      lockedUntil: result.lockedUntilMs === null ? null : epochMsToIso(result.lockedUntilMs),
      badPwdCount: result.state.badPwdCount,
    };
  }

  // Correct credential but pwdLastSet=0 => STATUS_PASSWORD_MUST_CHANGE
  // (0xC0000224). The bind fails until the user changes the password (4723).
  if (account.pwdLastSet === 0n) {
    await recordAuditEvent(prisma, {
      eventId: SECURITY_EVENT.LOGON_FAILURE,
      occurredAt: clock.nowIso(),
      actor,
      targetId: account.id,
      domainControllerId: dc.id,
      outcome: "must-change-password",
      details: { subStatus: "0xC0000224" },
    });
    return {
      accountId: account.id,
      domainControllerId: dc.id,
      succeeded: false,
      lockedOut: false,
      lockedUntil: null,
      badPwdCount: state.badPwdCount,
      mustChangePassword: true,
    };
  }

  // Max-age expiry => STATUS_PASSWORD_EXPIRED (0xC0000071). DONT_EXPIRE_PASSWORD
  // overrides it; 0 max age means never.
  const dontExpire = (account.userAccountControl & UAC.DONT_EXPIRE_PASSWORD) !== 0;
  if (isPasswordExpired(fromFileTime(account.pwdLastSet), nowMs, policy, dontExpire)) {
    await recordAuditEvent(prisma, {
      eventId: SECURITY_EVENT.LOGON_FAILURE,
      occurredAt: clock.nowIso(),
      actor,
      targetId: account.id,
      domainControllerId: dc.id,
      outcome: "password-expired",
      details: { subStatus: "0xC0000071" },
    });
    return {
      accountId: account.id,
      domainControllerId: dc.id,
      succeeded: false,
      lockedOut: false,
      lockedUntil: null,
      badPwdCount: state.badPwdCount,
      mustChangePassword: true,
      passwordExpired: true,
    };
  }


  await prisma.dcObjectState.update({
    where: {
      directoryObjectId_domainControllerId: {
        directoryObjectId: account.id,
        domainControllerId: dc.id,
      },
    },
    data: { lastLogon: toFileTime(nowMs) },
  });

  // lastLogonTimestamp only updates if older than ~14 days minus random 0-5 days
  const currentLastLogonTsMs = fromFileTime(account.lastLogonTimestamp);
  if (shouldUpdateLastLogonTimestamp(currentLastLogonTsMs, nowMs, rng)) {
    await prisma.directoryObject.update({
      where: { id: account.id },
      data: { lastLogonTimestamp: toFileTime(nowMs) },
    });
    await writeReplicatedLastLogon(prisma, account.id, dc.id, nowMs);
  }

  await recordAuditEvent(prisma, {
    eventId: SECURITY_EVENT.LOGON_SUCCESS,
    occurredAt: clock.nowIso(),
    actor,
    targetId: account.id,
    domainControllerId: dc.id,
    outcome: "success",
  });

  return {
    accountId: account.id,
    domainControllerId: dc.id,
    succeeded: true,
    lockedOut: false,
    lockedUntil: null,
    badPwdCount: state.badPwdCount,
    lastLogon: clock.nowIso(),
  };
}

export async function getAccountDcState(prisma: PrismaClient, clock: Clock, accountId: string) {
  const account = await prisma.directoryObject.findUnique({ where: { id: accountId } });
  if (!account || account.isDeleted) throw notFound("ACCOUNT_NOT_FOUND", "Account not found");
  const controllers = await listDomainControllers(prisma);
  const nowMs = clock.now();
  const lockoutTimeMs = fromFileTime(account.lockoutTime);
  const lockedOut =
    lockoutTimeMs !== null &&
    isLockedOut(
      { badPwdCount: 0, badPasswordTimeMs: null, lockoutTimeMs },
      nowMs,
      LAB_LOCKOUT_POLICY,
    );

  const states = await prisma.dcObjectState.findMany({
    where: { directoryObjectId: account.id },
    include: { domainController: { select: { id: true, name: true } } },
    orderBy: { domainController: { name: "asc" } },
  });
  return {
    accountId: account.id,
    cn: account.cn,
    displayName: account.displayName,
    lockedOut,
    lockedUntil: lockedOut && lockoutTimeMs !== null
      ? epochMsToIso(lockoutTimeMs + LAB_LOCKOUT_POLICY.durationMs)
      : null,
    controllers: controllers.map((dc) => {
      const state = states.find((candidate) => candidate.domainControllerId === dc.id);
      return {
        id: dc.id,
        name: dc.name,
        badPwdCount: state?.badPwdCount ?? 0,
        lastLogon: state && fromFileTime(state.lastLogon) !== null
          ? epochMsToIso(fromFileTime(state.lastLogon)!)
          : null,
      };
    }),
  };
}

export async function listReplicationMetadata(prisma: PrismaClient, accountId?: string) {
  return prisma.replicationMetadata.findMany({
    where: accountId ? { directoryObjectId: accountId } : undefined,
    orderBy: [{ directoryObjectId: "asc" }, { attributeName: "asc" }, { version: "desc" }],
    include: { domainController: { select: { name: true } } },
    take: 500,
  });
}

export async function unlockAccount(
  prisma: PrismaClient,
  clock: Clock,
  accountId: string,
  actor: string,
  actorId?: string,
) {
  const account = await prisma.directoryObject.findUnique({ where: { id: accountId } });
  if (!account || account.isDeleted || !["user", "computer", "serviceAccount"].includes(account.objectClass)) {
    throw notFound("ACCOUNT_NOT_FOUND", "Account not found");
  }
  
  // P2b: Check delegation BEFORE performing the action
  if (actorId) {
    await checkDelegation(prisma, actorId, "unlockAccount", account.id);
  }
  
  await prisma.directoryObject.update({ where: { id: accountId }, data: { lockoutTime: 0n } });
  await prisma.dcObjectState.updateMany({
    where: { directoryObjectId: accountId },
    data: { badPwdCount: 0, badPasswordTime: 0n },
  });

  await recordAuditEvent(prisma, {
    eventId: SECURITY_EVENT.USER_UNLOCKED,
    occurredAt: clock.nowIso(),
    actor,
    targetId: accountId,
    outcome: "success",
    details: { operation: "unlock" },
  });
  return { accountId, unlocked: true };
}


export async function resetPassword(
  prisma: PrismaClient,
  clock: Clock,
  accountId: string,
  verificationNote: string,
  actor: string,
  actorId?: string,
  newPassword?: string,
) {
  const account = await prisma.directoryObject.findUnique({ where: { id: accountId } });
  if (!account || account.isDeleted || !["user", "computer", "serviceAccount"].includes(account.objectClass)) {
    throw notFound("ACCOUNT_NOT_FOUND", "Account not found");
  }
  
  // P2b: Check delegation FIRST, before any other validation
  if (actorId) {
    await checkDelegation(prisma, actorId, "resetPassword", account.id);
  }
  
  const { policy } = await resolveEffectivePasswordPolicy(prisma, account.id);
  
  if (verificationNote.trim().length < 10) {
    throw Object.assign(new Error("Identity verification note required (>= 10 characters)"), {
      statusCode: 400,
      code: "VERIFICATION_REQUIRED",
    });
  }

  if (newPassword !== undefined) {
    const check = evaluatePasswordChange({
      candidate: newPassword,
      samAccountName: account.sAMAccountName ?? "",
      displayName: account.displayName ?? account.cn,
      policy: policy,
      pwdLastSetMs: fromFileTime(account.pwdLastSet),
      nowMs: clock.now(),
      isAdminReset: true,
      // Admin reset bypasses history, so this scan's result is discarded.
      // Skipping it saves ~25 deliberate scrypt hashes per reset.
      matchesHistory: false,    
    });
    if (!check.ok) {
      await recordAuditEvent(prisma, {
        eventId: SECURITY_EVENT.PASSWORD_RESET_ATTEMPT,
        occurredAt: clock.nowIso(),
        actor,
        targetId: accountId,
        outcome: "failure",
        details: { reason: check.reason, verification: verificationNote.trim() },
      });
      throw policyRejection(check.message);
    }
    await storePassword(prisma, account, newPassword, clock.now());
  }
  
  await prisma.directoryObject.update({ where: { id: accountId }, data: { pwdLastSet: 0n } });
  await recordAuditEvent(prisma, {
    eventId: SECURITY_EVENT.PASSWORD_RESET_ATTEMPT,
    occurredAt: clock.nowIso(),
    actor,
    targetId: accountId,
    outcome: "success",
    details: { operation: "reset", verification: verificationNote.trim() },
  });
  return { accountId, mustChangePassword: true };
}

export async function changePassword(
  prisma: PrismaClient,
  clock: Clock,
  accountId: string,
  credentialValid: boolean,
  actor: string,
  _actorId?: string, // self-service, no delegation check needed
  newPassword?: string,
) {
  const account = await prisma.directoryObject.findUnique({ where: { id: accountId } });
  if (!account || account.isDeleted || !["user", "computer", "serviceAccount"].includes(account.objectClass)) {
    throw notFound("ACCOUNT_NOT_FOUND", "Account not found");
  }
  const { policy } = await resolveEffectivePasswordPolicy(prisma, account.id);
  
  // User proves knowledge of the old/temp password (4723).
  if (!credentialValid) {
    await recordAuditEvent(prisma, {
      eventId: SECURITY_EVENT.PASSWORD_CHANGE_ATTEMPT,
      occurredAt: clock.nowIso(),
      actor,
      targetId: accountId,
      outcome: "failure",
      details: { reason: "old-password-invalid" },
    });
    throw Object.assign(new Error("Old password verification failed"), {
      statusCode: 400,
      code: "OLD_PASSWORD_INVALID",
    });
  }
  
  if (newPassword !== undefined) {
    const check = evaluatePasswordChange({
      candidate: newPassword,
      samAccountName: account.sAMAccountName ?? "",
      displayName: account.displayName ?? account.cn,
      policy: policy,
      pwdLastSetMs: fromFileTime(account.pwdLastSet),
      nowMs: clock.now(),
      isAdminReset: false,
      matchesHistory: await matchesPasswordHistory(prisma, account, newPassword),
    });
    if (!check.ok) {
      await recordAuditEvent(prisma, {
        eventId: SECURITY_EVENT.PASSWORD_CHANGE_ATTEMPT,
        occurredAt: clock.nowIso(),
        actor,
        targetId: accountId,
        outcome: "failure",
        details: { reason: check.reason },
      });
      throw policyRejection(check.message);
    }
    await storePassword(prisma, account, newPassword, clock.now());
  }
  
  await prisma.directoryObject.update({
    where: { id: accountId },
    data: { pwdLastSet: toFileTime(clock.now()) },
  });
  await recordAuditEvent(prisma, {
    eventId: SECURITY_EVENT.PASSWORD_CHANGE_ATTEMPT,
    occurredAt: clock.nowIso(),
    actor,
    targetId: accountId,
    outcome: "success",
    details: { operation: "change" },
  });
  return { accountId, mustChangePassword: false, pwdLastSet: clock.nowIso() };
}

async function buildDelegationContext(prisma: PrismaClient): Promise<DelegationContext> {
  const [aces, groups, objects] = await Promise.all([
    prisma.accessControlEntry.findMany(),
    prisma.groupMember.findMany({ select: { groupId: true, memberId: true } }),
    prisma.directoryObject.findMany({
      where: { adminCount: 1, isDeleted: false },
      select: { id: true },
    }),
  ]);
  const principalGroups = new Map<string, string[]>();
  for (const g of groups) {
    const list = principalGroups.get(g.memberId) ?? [];
    list.push(g.groupId);
    principalGroups.set(g.memberId, list);
  }
  // [SIMPLIFIED] ancestor chain: walk parentId up to domain root.
  const ancestorChain = new Map<string, string[]>();
  const allObjects = await prisma.directoryObject.findMany({ select: { id: true, parentId: true } });
  const byId = new Map(allObjects.map((o) => [o.id, o]));
  for (const obj of allObjects) {
    const chain: string[] = [];
    let cur = obj.parentId;
    while (cur) {
      chain.push(cur);
      cur = byId.get(cur)?.parentId ?? null;
    }
    ancestorChain.set(obj.id, chain.reverse());
  }
  return {
    aces: aces as Ace[],
    principalGroups,
    ancestorChain,
    protectedObjectIds: new Set(objects.map((o) => o.id)),
  };
}

async function checkDelegation(
  prisma: PrismaClient,
  actorId: string,
  right: "resetPassword" | "unlockAccount",
  targetId: string,
) {
  const ctx = await buildDelegationContext(prisma);
  const decision = evaluateDelegation(ctx, actorId, right, targetId);
  if (!decision.allowed) {
    throw Object.assign(
      new Error(`Delegation denied: ${decision.reason}`),
      { statusCode: 403, code: "DELEGATION_DENIED", reason: decision.reason },
    );
  }
  return decision;
}