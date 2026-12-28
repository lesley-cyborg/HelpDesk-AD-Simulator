import fp from "fastify-plugin";

// Consistent error envelope. Domain errors (added P1a+) map code -> HTTP status.
export const errorsPlugin = fp(async (app) => {
  app.setErrorHandler((error, request, reply) => {
    const err = error as Error & { statusCode?: number; code?: string; reason?: string };
    const statusCode = err.statusCode ?? 500;
    const code = err.code ?? "INTERNAL";
    const reason = err.reason;

    reply.code(statusCode).send({
      error: {
        code,
        message: err.message,
        ...(reason ? { reason } : {}),
      },
    });
  });

  app.setNotFoundHandler((request, reply) => {
    reply.status(404).send({
      error: { code: "NOT_FOUND", message: `No route: ${request.method} ${request.url}` },
    });
  });
});