import Fastify, { type FastifyInstance } from "fastify";
import { loggingPlugin } from "./plugins/logging.js";
import { errorsPlugin } from "./plugins/errors.js";
import { dbPlugin } from "./plugins/db.js";
import { authPlugin } from "./plugins/auth.js";
import { clockPlugin } from "./plugins/clock.js";
import { buildDn } from "@hds/core/dn";
import { SECURITY_EVENT } from "@hds/shared";
import {
  createObject,
  deleteObject,
  getObjectById,
  searchDirectory,
  getTombstones,
  getTree,
  updateObject,
  type CreateObjectInput,
  type UpdateObjectInput,
} from "./modules/directory/service.js";
import { listAuditEvents, recordAuditEvent } from "./modules/audit/service.js";
import {
  attemptLogon,
  changePassword,
  resetPassword,
  unlockAccount,
  getAccountDcState,
  listDomainControllers,
  listIdentityAccounts,
  listReplicationMetadata,
} from "./modules/identity/service.js";
import { isConditionOp } from "@hds/core/ldap-filter";
import { createGpoLink, getRsop, gpUpdate, listGpoLinks, resolveEffectivePasswordPolicy } from "./modules/directory/gpo-service.js";import {
  addGroupMember,
  listEffectiveMembers,
  listMemberOf,
  removeGroupMember,
} from "./modules/directory/groups.service.js";
import { checkTierUsage, createAce, deleteAce, listAces } from "./modules/directory/delegation-service.js";

import { runSdProp } from "./modules/directory/sdprop-service.js";



// Walking skeleton: routes query Prisma directly for now. P1a refactors the
// directory endpoints into modules/directory (routes -> service -> repository).
export async function buildApp(): Promise<FastifyInstance> {
  const app = Fastify({ logger: { level: process.env.LOG_LEVEL ?? "info" } });

  await app.register(loggingPlugin);
  await app.register(errorsPlugin);
  await app.register(dbPlugin); // the ONE PrismaClient; must come before anything that uses app.prisma
  await app.register(authPlugin);
  await app.register(clockPlugin);

  app.get("/api/health", async () => ({ status: "ok" }));
  app.get("/api/domain/tree", async () => getTree(app.prisma));
  
  app.get("/api/domain/root", async () => {
    const domain = await app.prisma.domain.findFirst({
      include: { tree: { include: { forest: true } } },
    });
    if (!domain) {
      throw Object.assign(new Error("Domain not seeded — run pnpm db:seed"), {
        statusCode: 404,
        code: "NOT_SEEDED",
      });
    }
    return {
      dnsName: domain.dnsName,
      netbiosName: domain.netbiosName,
      domainSid: domain.domainSid,
      functionalLevel: domain.functionalLevel,
      dn: buildDn(domain.dnsName.split(".").map((value) => ({ type: "DC" as const, value }))),
      forest: domain.tree.forest.name,
      tree: domain.tree.name,
    };
  });
   
  app.get("/api/domain/objects/:id", async (request) => {
    const { id } = request.params as { id: string };
    const obj = await getObjectById(app.prisma, id);
    if (!obj) {
      throw Object.assign(new Error(`Object not found: ${id}`), { statusCode: 404, code: "NOT_FOUND" });
    }
    return obj;
  });

  app.post("/api/directory/search", async (request) => {
    const body = request.body as {
      baseId?: string;
      scope?: string;
      filter?: string;
      conditions?: unknown;
      attributes?: string[];
      sizeLimit?: number;
    } | null;
    if (!body || typeof body.baseId !== "string") {
       throw Object.assign(new Error("baseId and filter are required"), {
         statusCode: 400,
         code: "MISSING_PARAMS",
       });
     }
    const hasFilter = typeof body.filter === "string";
    const hasConditions = Array.isArray(body.conditions);
    if (hasFilter === hasConditions) {
      throw Object.assign(new Error("Provide exactly one of filter or conditions"), {
        statusCode: 400,
        code: "AMBIGUOUS_SEARCH",
      });
    }
    if (hasConditions) {
      for (const row of body.conditions as unknown[]) {
        const c = row as { field?: unknown; op?: unknown; value?: unknown } | null;
        if (
          typeof c !== "object" || c === null ||
          typeof c.field !== "string" ||
          !isConditionOp(c.op) ||
          typeof c.value !== "string"
        ) {
          throw Object.assign(new Error("Each condition needs field, op and value"), {
            statusCode: 400,
            code: "INVALID_CONDITION",
          });
        }
      }
    }
    const scopeValue = body.scope ?? "subtree";
    if (scopeValue !== "base" && scopeValue !== "onelevel" && scopeValue !== "subtree") {
      throw Object.assign(new Error(`Invalid scope: ${scopeValue}`), {
        statusCode: 400,
        code: "INVALID_SCOPE",
      });
    }
    return searchDirectory(app.prisma, {
      baseId: body.baseId,
      scope: scopeValue as "base" | "onelevel" | "subtree",
        ...(hasConditions
          ? { conditions: body.conditions as { field: string; op: "equals"; value: string }[] }
          : { filter: body.filter }),
        attributes: body.attributes,
        sizeLimit: body.sizeLimit,
      });
  })

  app.post("/api/domain/objects", async (request, reply) => {
    const obj = await createObject(app.prisma, app.clock, request.body as CreateObjectInput);
    await recordAuditEvent(app.prisma, {
      eventId: SECURITY_EVENT.DIRECTORY_OBJECT_CREATED,
      occurredAt: app.clock.nowIso(),
      actor: request.persona.samAccountName,
      targetId: obj.id,
      outcome: "success",
      details: { operation: "create", dn: obj.dn },
    });
    return reply.code(201).send(obj);
  });

  app.patch("/api/domain/objects/:id", async (request) => {
    const { id } = request.params as { id: string };
    const obj = await updateObject(app.prisma, id, request.body as UpdateObjectInput);
    if (!obj) {
      throw Object.assign(new Error(`Object not found: ${id}`), { statusCode: 404, code: "NOT_FOUND" });
    }
    const input = request.body as UpdateObjectInput;
    await recordAuditEvent(app.prisma, {
      eventId: input.parentId !== undefined
        ? SECURITY_EVENT.DIRECTORY_OBJECT_MOVED
        : SECURITY_EVENT.DIRECTORY_OBJECT_MODIFIED,
      occurredAt: app.clock.nowIso(),
      actor: request.persona.samAccountName,
      targetId: obj.id,
      outcome: "success",
      details: { operation: input.parentId !== undefined ? "move" : "modify", dn: obj.dn },
    });
    return obj;
  });

  app.delete("/api/domain/objects/:id", async (request) => {
    const { id } = request.params as { id: string };
    const obj = await deleteObject(app.prisma, app.clock, id);
    if (!obj) {
      throw Object.assign(new Error(`Object not found: ${id}`), { statusCode: 404, code: "NOT_FOUND" });
    }
    await recordAuditEvent(app.prisma, {
      eventId: SECURITY_EVENT.DIRECTORY_OBJECT_DELETED,
      occurredAt: app.clock.nowIso(),
      actor: request.persona.samAccountName,
      targetId: obj.id,
      outcome: "success",
      details: { operation: "delete", dn: obj.dn },
    });
    return obj;
  });

  app.get("/api/domain/tombstones", async () => getTombstones(app.prisma));

  app.get("/api/domain/controllers", async () => listDomainControllers(app.prisma));
  app.post("/api/simulator/fast-forward", async (request) => {
    const body = request.body as { ms?: unknown } | null;
    if (
      !body ||
      typeof body.ms !== "number" ||
      !Number.isSafeInteger(body.ms) ||
      body.ms < 0
    ) {
      throw Object.assign(new Error("ms must be a non-negative safe integer"), {
        statusCode: 400,
        code: "INVALID_FAST_FORWARD",
      });
    }
    await app.fastForward(body.ms);
    return { now: app.clock.nowIso(), offsetMs: app.clock.offsetMs() };
  });
  app.get("/api/identity/accounts", async () => listIdentityAccounts(app.prisma));
  app.get("/api/identity/accounts/:id/state", async (request) => {
    const { id } = request.params as { id: string };
    return getAccountDcState(app.prisma, app.clock, id);
  });
  app.post("/api/identity/attempt", async (request) => {
    const body = request.body as {
      accountId?: unknown;
      domainControllerId?: unknown;
      credentialValid?: unknown;
    } | null;
    if (
      !body ||
      typeof body.accountId !== "string" ||
      typeof body.domainControllerId !== "string" ||
      typeof body.credentialValid !== "boolean"
    ) {
      throw Object.assign(new Error("accountId, domainControllerId, and credentialValid are required"), {
        statusCode: 400,
        code: "INVALID_LOGON_ATTEMPT",
      });
    }
    return attemptLogon(app.prisma, app.clock, app.rng,  {
      accountId: body.accountId,
      domainControllerId: body.domainControllerId,
      credentialValid: body.credentialValid,
    }, request.persona.samAccountName);
  });

  // Unlock account route
  app.post<{ Params: { accountId: string }; Body: { actorId?: string } }>(
    "/api/identity/accounts/:accountId/unlock",
    async (request) => {
      const { accountId } = request.params;
      const { actorId } = request.body ?? {};
      
      return unlockAccount(
        app.prisma,
        app.clock,
        accountId,
        request.persona.samAccountName,
        actorId,
      );
    },
  );

  // Reset password route  
  app.post<{ Params: { accountId: string }; Body: { verificationNote?: string; newPassword?: string; actorId?: string } }>(
    "/api/identity/accounts/:accountId/reset",
    async (request) => {
      const { accountId } = request.params;
      const { verificationNote, newPassword, actorId } = request.body ?? {};
      
      if (!verificationNote || typeof verificationNote !== "string") {
        throw Object.assign(new Error("verificationNote is required"), {
          statusCode: 400,
          code: "VERIFICATION_REQUIRED",
        });
      }
      
      return resetPassword(
        app.prisma,
        app.clock,
        accountId,
        verificationNote,
        request.persona.samAccountName,
        actorId,
        newPassword,
      );
    },
  );

  // Change password route
  app.post<{ Params: { accountId: string }; Body: { credentialValid?: boolean; newPassword?: string; actorId?: string } }>(
    "/api/identity/accounts/:accountId/change-password",
    async (request) => {
      const { accountId } = request.params;
      const { credentialValid, newPassword, actorId } = request.body ?? {};
      
      if (typeof credentialValid !== "boolean") {
        throw Object.assign(new Error("credentialValid is required"), {
          statusCode: 400,
          code: "INVALID_REQUEST",
        });
      }
      
      return changePassword(
        app.prisma,
        app.clock,
        accountId,
        credentialValid,
        request.persona.samAccountName,
        actorId,
        newPassword,
      );
    },
  );
  app.get("/api/audit/events", async (request) => {
    const { limit } = request.query as { limit?: string };
    const parsedLimit = limit === undefined ? 100 : Number(limit);
    if (!Number.isInteger(parsedLimit) || parsedLimit < 1 || parsedLimit > 500) {
      throw Object.assign(new Error("limit must be an integer from 1 to 500"), {
        statusCode: 400,
        code: "INVALID_LIMIT",
      });
    }
    return listAuditEvents(app.prisma, parsedLimit);
  });
  app.get("/api/replication/metadata", async (request) => {
    const { accountId } = request.query as { accountId?: string };
    const metadata = await listReplicationMetadata(app.prisma, accountId);
    return metadata.map((row) => ({ ...row, originatingTime: row.originatingTime.toString() }));
  });

  app.get("/api/gpo/rsop/:objectId", async (request) => {
    const { objectId } = request.params as { objectId: string };
    return getRsop(app.prisma, objectId);
  });

  app.get("/api/gpo/links", async (request) => {
    const { containerId } = request.query as { containerId?: string };
    return listGpoLinks(app.prisma, containerId);
  });

  app.post("/api/gpo/links", async (request, reply) => {
    const body = request.body as {
      gpoId?: unknown;
      containerId?: unknown;
      linkOrder?: unknown;
      enforced?: unknown;
      enabled?: unknown;
    } | null;
    if (!body || typeof body.gpoId !== "string" || typeof body.containerId !== "string") {
      throw Object.assign(new Error("gpoId and containerId are required"), {
        statusCode: 400,
        code: "INVALID_LINK_REQUEST",
      });
    }
    if (body.linkOrder !== undefined && typeof body.linkOrder !== "number") {
      throw Object.assign(new Error("linkOrder must be a number"), { statusCode: 400, code: "INVALID_LINK_REQUEST" });
    }
    if (body.enforced !== undefined && typeof body.enforced !== "boolean") {
      throw Object.assign(new Error("enforced must be a boolean"), { statusCode: 400, code: "INVALID_LINK_REQUEST" });
    }
    if (body.enabled !== undefined && typeof body.enabled !== "boolean") {
      throw Object.assign(new Error("enabled must be a boolean"), { statusCode: 400, code: "INVALID_LINK_REQUEST" });
    }
    const link = await createGpoLink(app.prisma, {
      gpoId: body.gpoId,
      containerId: body.containerId,
      ...(typeof body.linkOrder === "number" ? { linkOrder: body.linkOrder } : {}),
      ...(typeof body.enforced === "boolean" ? { enforced: body.enforced } : {}),
      ...(typeof body.enabled === "boolean" ? { enabled: body.enabled } : {}),
    });
    return reply.code(201).send(link);
  });

  app.get("/api/groups/:id/members", async (request) => {
    const { id } = request.params as { id: string };
    return listEffectiveMembers(app.prisma, id);
  });

  app.get("/api/groups/member-of/:objectId", async (request) => {
    const { objectId } = request.params as { objectId: string };
    return listMemberOf(app.prisma, objectId);
  });

  app.post("/api/groups/:id/members", async (request, reply) => {
    const { id } = request.params as { id: string };
    const body = request.body as { memberId?: unknown } | null;
    if (!body || typeof body.memberId !== "string") {
      throw Object.assign(new Error("memberId is required"), { statusCode: 400, code: "INVALID_MEMBER_REQUEST" });
    }
    const created = await addGroupMember(app.prisma, app.clock, id, body.memberId, request.persona.samAccountName);
    return reply.code(201).send(created);
  });

  app.delete("/api/groups/:id/members/:memberId", async (request) => {
    const { id, memberId } = request.params as { id: string; memberId: string };
    return removeGroupMember(app.prisma, app.clock, id, memberId, request.persona.samAccountName);
  });
  
  app.get("/api/gpo/password-policy/:accountId", async (request) => {
    const { accountId } = request.params as { accountId: string };
    return resolveEffectivePasswordPolicy(app.prisma, accountId);
  });

  app.post("/api/gpo/gpupdate/:objectId", async (request) => {
    const { objectId } = request.params as { objectId: string };
    const body = (request.body ?? {}) as { force?: unknown };
    if (body.force !== undefined && typeof body.force !== "boolean") {
      throw Object.assign(new Error("force must be a boolean"), {
        statusCode: 400,
        code: "INVALID_GPUPDATE_REQUEST",
      });
    }
    return gpUpdate(app.prisma, objectId, {
      force: body.force === true,
      random: () => app.rng.next(),
    });
  });  

  app.get("/api/delegation/aces/:scopeObjectId", async (request) => {
    const { scopeObjectId } = request.params as { scopeObjectId: string };
    return listAces(app.prisma, scopeObjectId);
  });

  app.post("/api/delegation/aces", async (request, reply) => {
    const body = request.body as {
      principalId?: string;
      right?: string;
      scopeObjectId?: string;
      inherits?: boolean;
      deny?: boolean;
    } | null;
    if (!body || !body.principalId || !body.right || !body.scopeObjectId) {
      throw Object.assign(new Error("principalId, right, and scopeObjectId are required"), {
        statusCode: 400,
        code: "INVALID_ACE_REQUEST",
      });
    }
    const ace = await createAce(app.prisma, {
      principalId: body.principalId,
      right: body.right,
      scopeObjectId: body.scopeObjectId,
      inherits: body.inherits,
      deny: body.deny,
    });
    return reply.code(201).send(ace);
  });

  app.delete("/api/delegation/aces/:aceId", async (request) => {
    const { aceId } = request.params as { aceId: string };
    return deleteAce(app.prisma, aceId);
  });  

  app.post("/api/delegation/tier-check", async (request) => {
   const body = request.body as { credentialId?: unknown; hostId?: unknown } | null;
    if (!body || typeof body.credentialId !== "string" || typeof body.hostId !== "string") {
      throw Object.assign(new Error("credentialId and hostId are required"), {
        statusCode: 400,
        code: "INVALID_TIER_CHECK_REQUEST",
      });
    }
    return checkTierUsage(app.prisma, body.credentialId, body.hostId);
  });

  app.post("/api/simulator/sdprop", async (request) => {
    const body = request.body as { nowMs?: number; lastRunMs?: number } | null;
    if (!body) {
      throw Object.assign(new Error("Request body is required"), { statusCode: 400, code: "INVALID_SDPROP_REQUEST" });
    }
    const nowMs = body?.nowMs ?? app.clock.now();
    const lastRunMs = body?.lastRunMs ?? 0;
    return runSdProp(app.prisma, nowMs, lastRunMs);
  });  

  // Test helper: reset Administrator's password state
  app.post("/api/identity/accounts/user-administrator/reset-password-state", async (request) => {
    const body = request.body as { nowMs?: number } | null;
    if (!body) {
      throw Object.assign(new Error("Request body is required"), { statusCode: 400, code: "INVALID_RESET_PASSWORD_STATE_REQUEST" });
    }
    const nowMs = body?.nowMs ?? app.clock.now();
    await app.prisma.directoryObject.update({
      where: { id: "user-administrator" },
      data: { pwdLastSet: nowMs },
    });
    return { success: true };
  });  
  
  return app;
}