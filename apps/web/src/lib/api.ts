// Thin fetch wrapper. The web tsconfig restricts imports from @hds/core to
// types-only; constants live in @hds/shared when needed.
const BASE = ""; // Vite proxies /api to the server in dev.

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

export async function apiGet<T>(path: string): Promise<T> {
  const res = await fetch(`${BASE}${path}`);
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(res.status, body.error?.code ?? "API_ERROR", body.error?.message ?? res.statusText);
  }
  return body as T;
}

export interface DomainRoot {
  dnsName: string;
  netbiosName: string;
  domainSid: string;
  functionalLevel: string;
  dn: string;
  forest: string;
  tree: string;
}