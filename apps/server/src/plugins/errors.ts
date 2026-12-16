import fp from "fastify-plugin";

// Consistent error envelope. Domain errors (added P1a+) map code -> HTTP status.
export const errorsPlugin = fp(async (app) => {
  app.setErrorHandler((error, request, reply) => {
    const status = error.statusCode ?? 500;
    if (status >= 500) request.log.error(error);
    reply.status(status).send({
      error: { code: error.code ?? "INTERNAL", message: error.message },
    });
  });

  app.setNotFoundHandler((request, reply) => {
    reply.status(404).send({
      error: { code: "NOT_FOUND", message: `No route: ${request.method} ${request.url}` },
    });
  });
});