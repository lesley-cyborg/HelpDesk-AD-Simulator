import Fastify, { type FastifyInstance } from "fastify";
import { loggingPlugin } from "./plugins/logging.js";
import { errorsPlugin } from "./plugins/errors.js";
import { dbPlugin } from "./plugins/db.js";
import { authPlugin } from "./plugins/auth.js";
import { clockPlugin } from "./plugins/clock.js";
import { getTree, getObjectById } from "./modules/directory/service.js";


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
      // Display DN for P0; proper DN parse/build/escape lands in core/dn (P1a).
      dn: `DC=${domain.dnsName.split(".").join(",DC=")}`,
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
  
  return app;
}