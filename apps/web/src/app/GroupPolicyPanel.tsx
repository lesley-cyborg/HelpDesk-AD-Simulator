import React from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { apiGet, apiPost } from "../lib/api.js";

interface RsopEntry {
  gpoId: string;
  gpoName: string;
  linkId: string;
  containerId: string;
  versionNumber: number;
  enforced: boolean;
  applied: boolean;
  skipReason: string | null;
}

interface RsopResult {
  entries: RsopEntry[];
  appliedOrder: string[];
  winningGpoId: string | null;
  objectId: string;
  containerChain: string[];
  blockInheritance: Record<string, boolean>;
  principalIds: string[];
}

interface GpUpdateResult extends RsopResult {
  isDomainController: boolean;
  force: boolean;
  nextRefreshMs: number;
  reappliedAll: boolean;
}

interface IdentityAccount {
  id: string;
  cn: string;
  displayName: string | null;
  sAMAccountName: string | null;
}

export function GroupPolicyPanel() {
  const [accountId, setAccountId] = React.useState("");
  const [force, setForce] = React.useState(false);
  const [gpupdateResult, setGpupdateResult] = React.useState<GpUpdateResult | null>(null);

  const accounts = useQuery<IdentityAccount[]>({
    queryKey: ["identity-accounts"],
    queryFn: () => apiGet<IdentityAccount[]>("/api/identity/accounts"),
  });

  const selectedAccountId = accountId || accounts.data?.[0]?.id || "";

  const rsop = useQuery<RsopResult>({
    queryKey: ["rsop", selectedAccountId],
    queryFn: () => apiGet<RsopResult>(`/api/gpo/rsop/${selectedAccountId}`),
    enabled: Boolean(selectedAccountId),
  });

  const gpupdate = useMutation({
    mutationFn: () =>
      apiPost<GpUpdateResult>(`/api/gpo/gpupdate/${selectedAccountId}`, { force }),
    onSuccess: (data) => {
      setGpupdateResult(data);
    },
  });

  if (accounts.isLoading) return <div className="text-slate-400">Loading accounts…</div>;
  if (accounts.error) return <div className="text-red-400">{String(accounts.error)}</div>;
  if (!accounts.data?.length) return <div className="text-amber-300">Seed the lab domain first.</div>;

  const winningName = rsop.data?.entries.find((e) => e.gpoId === rsop.data?.winningGpoId)?.gpoName;

  return (
    <div className="max-w-4xl space-y-5" data-testid="group-policy-panel">
      <p className="text-sm text-slate-400">
        RSoP (Resultant Set of Policy) shows which GPOs applied to an account, in what order, and
        why others were skipped. gpupdate forces an immediate policy refresh; background refresh
        is ~90 ± 30 min on clients/servers and 5 min on DCs.
      </p>

      <div className="grid gap-4 rounded border border-slate-700 bg-slate-800/60 p-4 sm:grid-cols-2">
        <label className="grid gap-1 text-sm text-slate-300">
          Policy target
          <select
            aria-label="Policy target"
            className="rounded border border-slate-600 bg-slate-900 p-2 text-white"
            value={selectedAccountId}
            onChange={(event) => {
              setAccountId(event.target.value);
              setGpupdateResult(null);
            }}
          >
            {accounts.data.map((account) => (
              <option key={account.id} value={account.id}>
                {account.displayName || account.cn}
              </option>
            ))}
          </select>
        </label>
        <div className="flex flex-col justify-end gap-2">
          <label className="flex items-center gap-2 text-sm text-slate-300">
            <input
              type="checkbox"
              aria-label="/force"
              checked={force}
              onChange={(event) => setForce(event.target.checked)}
              className="rounded"
            />
            /force (reapply all settings, not just changed)
          </label>
          <button
            type="button"
            disabled={gpupdate.isPending || !selectedAccountId}
            onClick={() => gpupdate.mutate()}
            className="rounded border border-emerald-700 bg-emerald-950/60 px-3 py-2 text-sm text-emerald-200 disabled:opacity-50"
          >
            {gpupdate.isPending ? "Running…" : "Run gpupdate"}
          </button>
        </div>
      </div>

      {gpupdate.error && (
        <p className="text-red-400">gpupdate failed: {String(gpupdate.error)}</p>
      )}
      {gpupdateResult && (
        <div className="rounded border border-emerald-700 bg-emerald-950/40 p-4 text-sm">
          <p className="font-semibold text-emerald-300" data-testid="gpupdate-message">
            {gpupdateResult.force ? "gpupdate /force:" : "gpupdate:"}{" "}
            {gpupdateResult.reappliedAll
              ? "Reapplied all settings."
              : "Applied changed settings."}
          </p>
          <p className="mt-1 text-emerald-200" data-testid="gpupdate-refresh">
            Next background refresh{" "}
            <span className="font-mono">
              in {Math.round(gpupdateResult.nextRefreshMs / 60000)} min
            </span>
            {gpupdateResult.isDomainController
              ? " (DC cadence: 5 min)"
              : " (client/server cadence: 90 ± 30 min)"}
          </p>
        </div>
      )}

      {rsop.isLoading && <div className="text-slate-400">Computing RSoP…</div>}
      {rsop.error && <p className="text-red-400">RSoP failed: {String(rsop.error)}</p>}
      {rsop.data && (
        <>
          <section className="rounded border border-slate-700 bg-slate-800/60 p-4">
            <h2 className="mb-2 font-semibold">Resultant Set of Policy</h2>
            <p className="text-sm text-slate-300">
              Winning GPO:{" "}
              <span className="font-semibold text-white" data-testid="rsop-winning">
                {winningName ?? "none"}
              </span>
            </p>
            <p className="mt-1 text-xs text-slate-400">
              Applied order (low → high precedence):{" "}
              <span className="font-mono" data-testid="rsop-applied-order">
                {rsop.data.appliedOrder.join(" → ") || "none"}
              </span>
            </p>
            <p className="mt-1 break-all font-mono text-xs text-slate-500">
              Container chain: {rsop.data.containerChain.join(" → ")}
            </p>
            {Object.entries(rsop.data.blockInheritance)
              .filter(([, blocked]) => blocked)
              .map(([containerId]) => (
                <span
                  key={containerId}
                  className="mt-2 mr-1 inline-block rounded bg-amber-900 px-2 py-0.5 text-xs text-amber-200"
                >
                  Block Inheritance: {containerId}
                </span>
              ))}
          </section>

          <section className="rounded border border-slate-700 bg-slate-800/60 p-4">
            <h2 className="mb-2 font-semibold">Every GPO Link Considered</h2>
            <table className="w-full text-left text-sm" data-testid="rsop-table">
              <thead className="text-xs text-slate-400">
                <tr>
                  <th className="py-1">GPO</th>
                  <th className="py-1">Container</th>
                  <th className="py-1">Ver</th>
                  <th className="py-1">Enforced</th>
                  <th className="py-1">Result</th>
                </tr>
              </thead>
              <tbody>
                {rsop.data.entries.map((entry) => (
                  <tr key={entry.linkId} className="border-t border-slate-700">
                    <td className="py-1 text-white">{entry.gpoName}</td>
                    <td className="py-1 font-mono text-xs text-slate-400">{entry.containerId}</td>
                    <td className="py-1 text-slate-300">{entry.versionNumber}</td>
                    <td className="py-1 text-slate-300">{entry.enforced ? "yes" : "no"}</td>
                    <td
                      className={
                        entry.applied ? "py-1 text-emerald-300" : "py-1 text-amber-300"
                      }
                    >
                      {entry.applied ? "applied" : entry.skipReason}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </>
      )}
    </div>
  );
}