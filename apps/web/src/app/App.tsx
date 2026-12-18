import React from "react";
import { QueryClientProvider, useQuery } from "@tanstack/react-query";
import { queryClient } from "../lib/query.js";
import { apiGet, getDomainObject, type DomainRoot, type ObjectDetail } from "../lib/api.js";

// Locked nav per the brief: future items show their unlock phase, never dead links.
const NAV_SECTIONS = [
  {
    heading: "INFRASTRUCTURE",
    items: [
      { label: "Domain root", enabled: true, phase: null },
      { label: "Users & Computers", enabled: false, phase: "P1a" },
      { label: "Identity & Lockout", enabled: false, phase: "P1b" },
      { label: "Groups & Nesting", enabled: false, phase: "P2a" },
      { label: "Group Policy", enabled: false, phase: "P2a" },
      { label: "Delegation & Tiering", enabled: false, phase: "P2b" },
      { label: "DNS & Logon Traces", enabled: false, phase: "P2c" },
      { label: "Shares & Printers", enabled: false, phase: "P2c" },
      { label: "Replication", enabled: false, phase: "P6" },
    ],
  },
  {
    heading: "KNOWLEDGE",
    items: [
      { label: "Lessons", enabled: false, phase: "P3b" },
      { label: "Knowledge Base", enabled: false, phase: "P3b" },
      { label: "Scenarios", enabled: false, phase: "P3b" },
      { label: "Runbooks", enabled: false, phase: "P4" },
    ],
  },
];

// TODO: move TreeNode/ObjectDetail to packages/shared so server and web share types.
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

function TreeView({
  node,
  depth = 0,
  selectedId,
  onSelect,
}: {
  node: TreeNode;
  depth?: number;
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  const [expanded, setExpanded] = React.useState(depth < 2);
  const hasChildren = node.children.length > 0;
  const isSelected = selectedId === node.id;
  const isLeafObject = node.objectClass === "user";

  return (
    <div style={{ marginLeft: depth * 16 }}>
      <button
        type="button"
        aria-expanded={hasChildren ? expanded : undefined}
        aria-current={isSelected ? "true" : undefined}
        title={node.dn}
        className={`flex w-full items-center gap-2 rounded px-2 py-1 text-left hover:bg-slate-800 ${
          isSelected ? "bg-blue-900/50 text-blue-200" : isLeafObject ? "text-slate-300" : "font-medium text-slate-100"
        }`}
        onClick={() => {
          onSelect(node.id);
          if (hasChildren) setExpanded(!expanded);
        }}
      >
        <span className="w-3 text-xs">{hasChildren ? (expanded ? "▼" : "▶") : ""}</span>
        <span>{ICONS[node.objectClass] ?? "📄"}</span>
        <span className="truncate text-sm">{node.cn}</span>
      </button>
      {expanded &&
        node.children.map((child) => (
          <TreeView key={child.id} node={child} depth={depth + 1} selectedId={selectedId} onSelect={onSelect} />
        ))}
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

function ObjectDetailPanel({ objectId }: { objectId: string }) {
  const { data, isLoading, error } = useQuery<ObjectDetail>({
    queryKey: ["object", objectId],
    queryFn: () => getDomainObject(objectId),
  });

  if (isLoading) return <div className="text-slate-400">Loading object details…</div>;
  if (error)
    return (
      <div className="text-red-400">
        Failed to load object: {error instanceof Error ? error.message : String(error)}
      </div>
    );
  if (!data) return null;

  return (
    <div className="space-y-4" data-testid="object-detail">
      <div className="flex items-center gap-3">
        <span className="text-2xl">{ICONS[data.objectClass] ?? "📄"}</span>
        <div>
          <h2 className="text-lg font-semibold text-white">{data.displayName || data.cn}</h2>
          <p className="text-xs text-slate-400">{data.objectClass.toUpperCase()}</p>
        </div>
      </div>

      <div className="rounded border border-slate-700 bg-slate-800/60 p-4">
        <h3 className="mb-2 text-sm font-semibold text-slate-300">Identity</h3>
        <dl className="grid grid-cols-1 gap-x-4 gap-y-1 text-sm">
          <dt className="text-slate-400">Distinguished Name</dt>
          <dd className="break-all font-mono text-slate-100">{data.dn}</dd>
          <dt className="text-slate-400">Object GUID</dt>
          <dd className="font-mono text-slate-100">{data.objectGUID}</dd>
          {data.objectSid && (
            <>
              <dt className="text-slate-400">Object SID</dt>
              <dd className="break-all font-mono text-slate-100">{data.objectSid}</dd>
            </>
          )}
          {data.sAMAccountName && (
            <>
              <dt className="text-slate-400">sAMAccountName</dt>
              <dd className="text-slate-100">{data.sAMAccountName}</dd>
            </>
          )}
          {data.userPrincipalName && (
            <>
              <dt className="text-slate-400">User Principal Name</dt>
              <dd className="text-slate-100">{data.userPrincipalName}</dd>
            </>
          )}
          {data.protectFromDeletion && (
            <>
              <dt className="text-slate-400">Protected from accidental deletion</dt>
              <dd className="text-slate-100">Yes</dd>
            </>
          )}
        </dl>
      </div>

      {data.userAccountControl !== undefined && (
        <div className="rounded border border-slate-700 bg-slate-800/60 p-4">
          <h3 className="mb-2 text-sm font-semibold text-slate-300">Account Control</h3>
          <p className="text-sm text-slate-100">
            UAC Value: <span className="font-mono">{data.userAccountControl}</span> (0x
            {data.userAccountControl.toString(16).toUpperCase()})
          </p>
          <div className="mt-2 flex flex-wrap gap-1">
            {data.uacFlags.map((flag) => (
              <span
                key={flag}
                className={`rounded px-2 py-0.5 text-xs font-medium ${
                  flag === "ACCOUNTDISABLE"
                    ? "bg-red-900 text-red-200"
                    : flag === "DONT_EXPIRE_PASSWORD"
                      ? "bg-yellow-900 text-yellow-200"
                      : "bg-slate-700 text-slate-200"
                }`}
              >
                {flag}
              </span>
            ))}
          </div>
        </div>
      )}

      {(data.department || data.title || data.mail) && (
        <div className="rounded border border-slate-700 bg-slate-800/60 p-4">
          <h3 className="mb-2 text-sm font-semibold text-slate-300">Organization</h3>
          <dl className="grid grid-cols-1 gap-x-4 gap-y-1 text-sm">
            {data.department && (
              <>
                <dt className="text-slate-400">Department</dt>
                <dd className="text-slate-100">{data.department}</dd>
              </>
            )}
            {data.title && (
              <>
                <dt className="text-slate-400">Title</dt>
                <dd className="text-slate-100">{data.title}</dd>
              </>
            )}
            {data.mail && (
              <>
                <dt className="text-slate-400">Email</dt>
                <dd className="text-slate-100">{data.mail}</dd>
              </>
            )}
          </dl>
        </div>
      )}

      {data.description && (
        <div className="rounded border border-slate-700 bg-slate-800/60 p-4">
          <h3 className="mb-2 text-sm font-semibold text-slate-300">Description</h3>
          <p className="text-sm text-slate-100">{data.description}</p>
        </div>
      )}
    </div>
  );
}

function DirectoryTree({ selectedId, onSelect }: { selectedId: string | null; onSelect: (id: string) => void }) {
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
      {data && <TreeView node={data} selectedId={selectedId} onSelect={onSelect} />}
    </section>
  );
}

function Sidebar({ selectedId, onSelect }: { selectedId: string | null; onSelect: (id: string | null) => void }) {
  return (
    <aside className="flex w-72 shrink-0 flex-col gap-6 overflow-y-auto border-r border-slate-800 bg-slate-900 p-4 text-sm">
      <div className="text-xs font-semibold tracking-wider text-slate-500">HelpDesk-AD-Simulator</div>
      {NAV_SECTIONS.map((s) => (
        <nav key={s.heading}>
          <div className="mb-2 text-xs font-semibold tracking-wider text-slate-400">{s.heading}</div>
          <ul className="space-y-1">
            {s.items.map((it) =>
              it.enabled ? (
                <li key={it.label}>
                  <button
                    type="button"
                    data-testid="nav-domain-root"
                    onClick={() => onSelect(null)}
                    className="w-full rounded px-2 py-1 text-left text-slate-100 hover:bg-slate-800"
                  >
                    {it.label}
                  </button>
                </li>
              ) : (
                <li
                  key={it.label}
                  title={`Unlocks in ${it.phase}`}
                  className="flex cursor-not-allowed items-center justify-between rounded px-2 py-1 text-slate-600"
                >
                  <span>{it.label}</span>
                  <span className="rounded bg-slate-800 px-1.5 text-[10px] text-slate-500">🔒 {it.phase}</span>
                </li>
              ),
            )}
          </ul>
        </nav>
      ))}
      <DirectoryTree selectedId={selectedId} onSelect={onSelect} />
    </aside>
  );
}

export function App() {
  const [selectedId, setSelectedId] = React.useState<string | null>(null);

  return (
    <QueryClientProvider client={queryClient}>
      <div className="flex h-screen bg-slate-950 text-slate-100">
        <Sidebar selectedId={selectedId} onSelect={setSelectedId} />
        <main className="flex-1 overflow-auto p-6">
          {selectedId ? (
            <>
              <div className="mb-4 flex items-center justify-between">
                <h1 className="text-xl font-semibold">Object Properties</h1>
                <button
                  type="button"
                  onClick={() => setSelectedId(null)}
                  className="rounded border border-slate-700 px-3 py-1 text-xs text-slate-300 hover:bg-slate-800"
                >
                  ← Domain root
                </button>
              </div>
              <ObjectDetailPanel objectId={selectedId} />
            </>
          ) : (
            <>
              <h1 className="mb-4 text-xl font-semibold">Domain root</h1>
              <DomainRootCard />
            </>
          )}
        </main>
      </div>
    </QueryClientProvider>
  );
}