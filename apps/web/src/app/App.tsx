import React from "react";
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

// TODO: move TreeNode to packages/shared so the server and web share one type.
interface TreeNode {
  id: string;
  objectClass: string;
  cn: string;
  dn: string;
  children: TreeNode[];
}

const ICONS: Record<string, string> = {
  domain: "🏢",
  container: "🗂️",
  ou: "📁",
  user: "👤",
  group: "👥",
  computer: "💻",
};

function TreeView({ node, depth = 0 }: { node: TreeNode; depth?: number }) {
  const [expanded, setExpanded] = React.useState(depth < 2);
  const hasChildren = node.children.length > 0;
  const isLeafObject = node.objectClass === "user";

  return (
    <div style={{ marginLeft: depth * 16 }}>
      <button
        type="button"
        aria-expanded={hasChildren ? expanded : undefined}
        title={node.dn}
        className={`flex w-full items-center gap-2 rounded px-2 py-1 text-left hover:bg-slate-800 ${
          hasChildren ? "cursor-pointer" : "cursor-default"
        } ${isLeafObject ? "text-slate-300" : "font-medium text-slate-100"}`}
        onClick={() => hasChildren && setExpanded(!expanded)}
      >
        <span className="w-3 text-xs">{hasChildren ? (expanded ? "▼" : "▶") : ""}</span>
        <span>{ICONS[node.objectClass] ?? "📄"}</span>
        <span className="truncate text-sm">{node.cn}</span>
      </button>
      {expanded &&
        node.children.map((child) => <TreeView key={child.id} node={child} depth={depth + 1} />)}
    </div>
  );
}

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
        <dd className="break-all font-mono text-slate-100">{data.domainSid}</dd>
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

function DirectoryTree() {
  const { data, isLoading, error } = useQuery<TreeNode>({
    queryKey: ["domain-tree"],
    queryFn: () => apiGet<TreeNode>("/api/domain/tree"),
  });

  return (
    <section>
      <div className="mb-2 text-xs font-semibold tracking-wider text-slate-400">ACTIVE DIRECTORY</div>
      {isLoading && <div className="px-2 text-slate-500">Loading directory…</div>}
      {error && (
        <div className="px-2 text-red-400">
          Failed to load directory: {error instanceof Error ? error.message : String(error)}
        </div>
      )}
      {data && <TreeView node={data} />}
    </section>
  );
}

function Sidebar() {
  return (
    <aside className="flex w-64 shrink-0 flex-col gap-6 overflow-y-auto border-r border-slate-800 bg-slate-900 p-4 text-sm">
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
      <DirectoryTree />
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