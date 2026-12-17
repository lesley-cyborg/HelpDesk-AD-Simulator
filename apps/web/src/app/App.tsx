import { QueryClientProvider, useQuery } from "@tanstack/react-query";
import { queryClient } from "../lib/query.js";
import { apiGet, type DomainRoot } from "../lib/api.js";

const NAV_SECTIONS = [
  {
    heading: "INFRASTRUCTURE",
    items: [
      { label: "Domain root", enabled: true },
      { label: "Users & Computers", enabled: false },
      { label: "Groups & Delegation", enabled: false },
      { label: "Group Policy", enabled: false },
      { label: "Identity & Lockout", enabled: false },
      { label: "Replication", enabled: false },
      { label: "DNS / DHCP / PKI", enabled: false },
    ],
  },
  {
    heading: "KNOWLEDGE",
    items: [
      { label: "Lessons", enabled: false },
      { label: "Runbooks", enabled: false },
      { label: "Scenarios", enabled: false },
    ],
  },
];

function DomainRootCard() {
  const { data, isLoading, error } = useQuery<DomainRoot>({
    queryKey: ["domain-root"],
    queryFn: () => apiGet<DomainRoot>("/api/domain/root"),
  });

  if (isLoading) return <div className="text-slate-400">Loading domain…</div>;
  if (error)
    return (
      <div className="text-red-400">
        Failed to load domain: {error instanceof Error ? error.message : String(error)}
      </div>
    );
  if (!data) return null;

  return (
    <div className="rounded border border-slate-700 bg-slate-800/60 p-4">
      <h2 className="mb-2 text-lg font-semibold text-white">{data.dnsName}</h2>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
        <dt className="text-slate-400">NetBIOS</dt>
        <dd className="text-slate-100">{data.netbiosName}</dd>
        <dt className="text-slate-400">DN</dt>
        <dd className="font-mono text-slate-100">{data.dn}</dd>
        <dt className="text-slate-400">Domain SID</dt>
        <dd className="font-mono text-slate-100 break-all">{data.domainSid}</dd>
        <dt className="text-slate-400">Functional level</dt>
        <dd className="text-slate-100">{data.functionalLevel}</dd>
        <dt className="text-slate-400">Forest</dt>
        <dd className="text-slate-100">{data.forest}</dd>
        <dt className="text-slate-400">Tree</dt>
        <dd className="text-slate-100">{data.tree}</dd>
      </dl>
    </div>
  );
}

function Sidebar() {
  return (
    <aside className="flex w-64 shrink-0 flex-col gap-6 border-r border-slate-800 bg-slate-900 p-4 text-sm">
      <div className="text-xs font-semibold tracking-wider text-slate-500">HelpDesk-AD-Simulator</div>
      {NAV_SECTIONS.map((s) => (
        <nav key={s.heading}>
          <div className="mb-2 text-xs font-semibold tracking-wider text-slate-400">{s.heading}</div>
          <ul className="space-y-1">
            {s.items.map((it) => (
              <li
                key={it.label}
                className={
                  it.enabled
                    ? "cursor-pointer rounded px-2 py-1 text-slate-100 hover:bg-slate-800"
                    : "cursor-not-allowed rounded px-2 py-1 text-slate-600"
                }
                data-testid={it.enabled ? "nav-domain-root" : undefined}
              >
                {it.label}
              </li>
            ))}
          </ul>
        </nav>
      ))}
    </aside>
  );
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <div className="flex h-screen bg-slate-950 text-slate-100">
        <Sidebar />
        <main className="flex-1 overflow-auto p-6">
          <h1 className="mb-4 text-xl font-semibold">Domain root</h1>
          <DomainRootCard />
        </main>
      </div>
    </QueryClientProvider>
  );
}