import fp from "fastify-plugin";

// Consistent error envelope. Domain errors (added P1a+) map code -> HTTP status.
export const errorsPlugin = fp(async (app) => {
  app.setErrorHandler((error, request, reply) => {
    // error is typed as unknown by Fastify for safety; cast to any for pragmatic
    // property access in this global handler. Domain errors will be typed properly
    // when we add a BaseError class in P1a.
    const err = error as any;
    const status = err.statusCode ?? 500;
    if (status >= 500) request.log.error(error);
    reply.status(status).send({
      error: {
        code: err.code ?? "INTERNAL",
        message: err.message ?? "An unknown error occurred",
      },
    });
  });

  app.setNotFoundHandler((request, reply) => {
    reply.status(404).send({
      error: { code: "NOT_FOUND", message: `No route: ${request.method} ${request.url}` },
    });
  });
});