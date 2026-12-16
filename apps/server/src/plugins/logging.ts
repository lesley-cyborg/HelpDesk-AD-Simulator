import fp from "fastify-plugin";

// Structured request logging. Base pino logger is configured in app.ts; this
// adds a concise completion line per request.
export const loggingPlugin = fp(async (app) => {
  app.addHook("onResponse", async (request, reply) => {
    request.log.info(
      { method: request.method, url: request.url, status: reply.statusCode, ms: reply.elapsedTime },
      "request complete",
    );
  });
});