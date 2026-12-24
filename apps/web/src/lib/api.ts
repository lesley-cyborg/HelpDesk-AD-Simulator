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

export async function apiPost<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`HTTP ${res.status}: ${text}`);
  }
  return res.json();
}

export async function apiPost<T>(path: string, payload: unknown): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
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

export interface ObjectDetail {
  id: string;
  objectGUID: string;
  objectClass: string;
  cn: string;
  dn: string;
  objectSid?: string;
  sAMAccountName?: string;
  userPrincipalName?: string;
  displayName?: string;
  userAccountControl?: number;
  uacFlags: string[];
  primaryGroupId?: number;
  department?: string;
  title?: string;
  mail?: string;
  description?: string;
  pwdLastSet?: number;
  accountExpires?: number;
  protectFromDeletion?: boolean;
}

export function getDomainObject(id: string): Promise<ObjectDetail> {
  return apiGet<ObjectDetail>(`/api/domain/objects/${id}`);
}