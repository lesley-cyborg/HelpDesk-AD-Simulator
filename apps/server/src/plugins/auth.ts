import fp from "fastify-plugin";

export interface LabPersona {
  samAccountName: string;
  displayName: string;
  role: "admin" | "helpdesk" | "user";
}

declare module "fastify" {
  interface FastifyRequest {
    persona: LabPersona;
  }
}

// [SIMPLIFIED] P0–P3a: every request acts as the fixed lab persona. Real local
// login arrives P3a; AD-backed (Kerberos/NTLM) login P4. See docs/FIDELITY.md.
const LAB_PERSONA: LabPersona = {
  samAccountName: "jblake",
  displayName: "Jordan Blake",
  role: "admin",
};

export const authPlugin = fp(async (app) => {
  app.addHook("onRequest", async (request) => {
    request.persona = LAB_PERSONA;
  });
});