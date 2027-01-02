import React from "react";
import { useMutation } from "@tanstack/react-query";
import { apiPost } from "../lib/api.js";

interface TierCheckResult {
  credentialId: string;
  credentialTier: number;
  hostId: string;
  hostTier: number;
  violation: boolean;
  reason: string;
}

// [SIMPLIFIED] Seeded tier fixtures only. A general-purpose picker would need
// `tier` on the accounts-list endpoint; the rule is what we are teaching here.
const CREDENTIALS = [
  { id: "user-tier0-admin", label: "Tier0 Admin — Tier 0" },
  { id: "user-hd-tier1", label: "Help Desk Tier1 — Tier 1" },
  { id: "user-ws-tier2", label: "Workstation Admin Tier2 — Tier 2" },
];

export function TierCheckSection({ hostId }: { hostId: string }) {
  const [credentialId, setCredentialId] = React.useState("user-tier0-admin");

  const check = useMutation({
    mutationFn: () =>
      apiPost<TierCheckResult>("/api/delegation/tier-check", { credentialId, hostId }),
  });

  return (
    <div
      className="rounded border border-slate-700 bg-slate-800/60 p-4"
      data-testid="tier-check-section"
    >
      <h3 className="mb-2 text-sm font-semibold text-slate-300">
        Tier crossing check
      </h3>
      <p className="mb-3 text-xs text-slate-400">
        A credential may only be used on an asset of its own tier. A Tier-0
        credential on a lower-tier host can be scraped from that host's memory,
        so one compromised workstation would own the whole forest.
      </p>

      <div className="flex flex-wrap items-end gap-3">
        <label className="grid gap-1 text-sm text-slate-300">
          Credential
          <select
            aria-label="Credential"
            className="rounded border border-slate-600 bg-slate-900 p-2 text-white"
            value={credentialId}
            onChange={(event) => setCredentialId(event.target.value)}
          >
            {CREDENTIALS.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          disabled={check.isPending}
          onClick={() => check.mutate()}
          className="rounded border border-purple-700 bg-purple-950/60 px-3 py-2 text-sm text-purple-200 disabled:opacity-50"
        >
          {check.isPending ? "Checking…" : "Check tier crossing"}
        </button>
      </div>

      {check.error && (
        <p className="mt-3 text-sm text-red-400" data-testid="tier-check-error">
          {check.error instanceof Error ? check.error.message : String(check.error)}
        </p>
      )}

      {check.data && (
        <div className="mt-3 text-sm" data-testid="tier-check-result">
          <p
            className={
              check.data.violation
                ? "font-semibold text-red-300"
                : "font-semibold text-emerald-300"
            }
          >
            {check.data.violation ? "FLAGGED" : "PERMITTED"} — Tier{" "}
            {check.data.credentialTier} credential on Tier {check.data.hostTier} host
          </p>
          <p className="mt-1 text-xs text-slate-400">{check.data.reason}</p>
        </div>
      )}
    </div>
  );
}