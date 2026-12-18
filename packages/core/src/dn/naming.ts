// FORMAT validation only. Uniqueness (sAM in domain, UPN in forest, CN in parent)
// is enforced by the repository against the DB, not here.
export interface ValidationResult {
  ok: boolean;
  error?: string;
}

// Microsoft's invalid sAMAccountName characters: " / \ [ ] : ; | = , + * ? < >
const SAM_INVALID_CHARS = '"/\\[]:;|=,+*?<>';

export function validateSamAccountName(name: string, objectClass: string): ValidationResult {
  if (name.length === 0) return { ok: false, error: "sAMAccountName is required" };
  if (name.length > 20) return { ok: false, error: "sAMAccountName must be <= 20 characters" };
  for (const ch of SAM_INVALID_CHARS) {
    if (name.includes(ch)) return { ok: false, error: `sAMAccountName cannot contain '${ch}'` };
  }
  if (objectClass === "computer" && !name.endsWith("$")) {
    return { ok: false, error: "computer sAMAccountName must end with '$'" };
  }
  return { ok: true };
}

export function validateNetbiosName(name: string): ValidationResult {
  if (name.length === 0) return { ok: false, error: "NetBIOS name is required" };
  if (name.length > 15) return { ok: false, error: "NetBIOS name must be <= 15 characters" };
  return { ok: true };
}

export function validateUpn(upn: string): ValidationResult {
  if (!upn.includes("@")) return { ok: false, error: "UPN must contain '@'" };
  const [local, domain] = upn.split("@");
  if (!local || !domain) return { ok: false, error: "UPN needs a local part and a domain" };
  return { ok: true };
}