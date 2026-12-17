import fp from "fastify-plugin";

// Consistent error envelope. Domain errors (added P1a+) map code -> HTTP status.
export const errorsPlugin = fp(async (app) => {
  app.setErrorHandler((error, request, reply) => {
    // error is typed as unknown by Fastify for safety. Narrow to the expected
    // shape (no-explicit-any compliant) instead of casting to any.
    const err = error as { statusCode?: number; code?: string; message?: string };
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