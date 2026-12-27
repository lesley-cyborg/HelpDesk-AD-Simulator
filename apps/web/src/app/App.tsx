import React from "react";
import { QueryClientProvider, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { GroupPolicyPanel } from "./GroupPolicyPanel.js";
import { queryClient } from "../lib/query.js";
import { apiGet, apiPost, getDomainObject, type DomainRoot, type ObjectDetail } from "../lib/api.js";

// Locked nav per the brief: future items show their unlock phase, never dead links.
const NAV_SECTIONS = [
  {
    heading: "INFRASTRUCTURE",
    items: [
      { label: "Domain root", enabled: true, phase: null },
      { label: "Users & Computers", enabled: false, phase: "P1a" },
      { label: "Identity & Lockout", enabled: true, phase: null },
      { label: "Groups & Nesting", enabled: false, phase: "P2a" },
      { label: "Group Policy", enabled: true, phase: null },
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

interface SearchResult {
  entries: { id: string; cn: string; objectClass: string; dn: string; [key: string]: unknown }[];
  count: number;
  truncated: boolean;
}

// --- Find Dialog (ADUC Custom Search / Advanced) -------------------------
 type FindMode = "custom" | "advanced";
 type ConditionOp = "startsWith" | "endsWith" | "contains" | "equals" | "notEquals" | "present" | "atLeast" | "atMost" | "bitAnd";
 
 interface Condition {
   id: string;
   field: string;
   op: ConditionOp;
   value: string;
 }
 
 const FIELDS = [
   { value: "cn", label: "Name (cn)" },
   { value: "description", label: "Description" },
   { value: "department", label: "Department" },
   { value: "mail", label: "Email (mail)" },
   { value: "objectClass", label: "Object Class" },
   { value: "sAMAccountName", label: "Logon Name (sAM)" },
   { value: "userPrincipalName", label: "User Principal Name" },
   { value: "userAccountControl", label: "Account Control (UAC)" },
 ];
 
 const OPS: { value: ConditionOp; label: string }[] = [
   { value: "contains", label: "contains" },
   { value: "startsWith", label: "starts with" },
   { value: "endsWith", label: "ends with" },
   { value: "equals", label: "is exactly" },
   { value: "notEquals", label: "is not" },
   { value: "present", label: "is present (any value)" },
   { value: "bitAnd", label: "bitwise AND (flags)" },
   { value: "atLeast", label: "is at least (>=" },
   { value: "atMost", label: "is at most (<=" },
 ];
 
 function FindDialog({ domainRootId, onClose, onSelect }: { domainRootId: string; onClose: () => void; onSelect: (id: string) => void }) {
   const [mode, setMode] = React.useState<FindMode>("custom");
   const [conditions, setConditions] = React.useState<Condition[]>([]);
   const [newField, setNewField] = React.useState("cn");
   const [newOp, setNewOp] = React.useState<ConditionOp>("contains");
   const [newValue, setNewValue] = React.useState("");
   const [rawFilter, setRawFilter] = React.useState("(objectClass=user)");
 
   const search = useMutation({
      mutationFn: (payload: { filter?: string; conditions?: Omit<Condition, "id">[] }) =>
       apiPost<SearchResult>("/api/directory/search", {
         baseId: domainRootId,
         scope: "subtree",
         ...payload,
       }),
   });
 
   const addCondition = () => {
     if (newOp !== "present" && !newValue.trim()) return;
     setConditions((prev) => [...prev, { id: crypto.randomUUID(), field: newField, op: newOp, value: newValue.trim() }]);
     setNewValue("");
   };
 
   const removeCondition = (id: string) => {
     setConditions((prev) => prev.filter((c) => c.id !== id));
   };
 
   const handleFindNow = () => {
     if (mode === "advanced") {
       search.mutate({ filter: rawFilter });
     } else {
      const payloadConditions = conditions.map(({ field, op, value }) => ({ field, op, value }));
      search.mutate({ conditions: payloadConditions });
     }
   };
 
   const handleClear = () => {
     setConditions([]);
     setRawFilter("(objectClass=user)");
     search.reset();
   };
 
   return (
     <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onClick={onClose}>
       <div className="flex h-[600px] w-[700px] max-w-full flex-col rounded-lg border border-slate-700 bg-slate-900 shadow-2xl" onClick={(e) => e.stopPropagation()}>
         {/* Header */}
         <div className="flex items-center justify-between border-b border-slate-700 px-4 py-3">
           <h2 className="text-lg font-semibold text-white">Find Users, Contacts, and Groups</h2>
           <button onClick={onClose} className="text-slate-400 hover:text-white">✕</button>
         </div>
 
         {/* Tabs */}
         <div className="flex border-b border-slate-700">
           <button
             className={`px-4 py-2 text-sm font-medium ${mode === "custom" ? "border-b-2 border-blue-500 text-blue-400" : "text-slate-400 hover:text-slate-200"}`}
             onClick={() => setMode("custom")}
           >
             Custom Search
           </button>
           <button
             className={`px-4 py-2 text-sm font-medium ${mode === "advanced" ? "border-b-2 border-blue-500 text-blue-400" : "text-slate-400 hover:text-slate-200"}`}
             onClick={() => setMode("advanced")}
           >
             Advanced
           </button>
         </div>
 
         {/* Content */}
         <div className="flex-1 overflow-y-auto p-4">
           {mode === "custom" ? (
             <div className="space-y-4">
               <p className="text-xs text-slate-400">Find items in Active Directory that match all of these conditions:</p>
               
               {/* Add Row */}
               <div className="grid grid-cols-[1fr_1fr_1fr_auto] gap-2">
                 <select value={newField} onChange={(e) => setNewField(e.target.value)} className="rounded border border-slate-600 bg-slate-800 px-2 py-1.5 text-sm text-white">
                   {FIELDS.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
                 </select>
                 <select value={newOp} onChange={(e) => setNewOp(e.target.value as ConditionOp)} className="rounded border border-slate-600 bg-slate-800 px-2 py-1.5 text-sm text-white">
                   {OPS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                 </select>
                 <input
                   type="text"
                   value={newValue}
                   onChange={(e) => setNewValue(e.target.value)}
                   disabled={newOp === "present"}
                   placeholder={newOp === "present" ? "(any)" : "Value"}
                   className="rounded border border-slate-600 bg-slate-800 px-2 py-1.5 text-sm text-white disabled:opacity-50"
                 />
                 <button onClick={addCondition} className="rounded bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-500">Add</button>
               </div>
 
               {/* Condition List */}
               <div className="min-h-[100px] rounded border border-slate-700 bg-slate-950 p-2">
                 {conditions.length === 0 ? (
                   <p className="py-4 text-center text-xs text-slate-500">No conditions added. Click "Add" to build your query.</p>
                 ) : (
                   <ul className="space-y-1">
                     {conditions.map((c) => (
                       <li key={c.id} className="flex items-center justify-between rounded bg-slate-800 px-2 py-1 text-xs text-slate-300">
                         <span>
                           <span className="font-semibold text-white">{FIELDS.find(f => f.value === c.field)?.label}</span>
                           {" "}
                           <span className="text-blue-400">{OPS.find(o => o.value === c.op)?.label}</span>
                           {" "}
                           {c.op !== "present" && <span className="font-mono text-yellow-300">"{c.value}"</span>}
                         </span>
                         <button onClick={() => removeCondition(c.id)} className="text-red-400 hover:text-red-300">✕</button>
                       </li>
                     ))}
                   </ul>
                 )}
               </div>
             </div>
           ) : (
             <div className="space-y-2">
               <p className="text-xs text-slate-400">Enter raw RFC 4515 LDAP filter (e.g., <code className="text-yellow-300">(&(objectClass=user)(department=Finance))</code>):</p>
               <textarea
                 value={rawFilter}
                 onChange={(e) => setRawFilter(e.target.value)}
                 rows={5}
                 className="w-full rounded border border-slate-600 bg-slate-950 p-2 font-mono text-sm text-green-300"
               />
             </div>
           )}
 
           {/* Results */}
           {search.data && (
             <div className="mt-4 border-t border-slate-700 pt-4">
               <p className="mb-2 text-xs font-semibold text-slate-400">
                 {search.data.count} item(s) found {search.data.truncated && <span className="text-red-400">(truncated to {search.data.entries.length})</span>}
               </p>
               <div className="max-h-[200px] overflow-y-auto rounded border border-slate-700">
                 <table className="w-full text-left text-sm">
                   <thead className="sticky top-0 bg-slate-800 text-xs text-slate-400">
                     <tr>
                       <th className="px-3 py-2">Name</th>
                       <th className="px-3 py-2">Type</th>
                       <th className="px-3 py-2">DN</th>
                     </tr>
                   </thead>
                   <tbody>
                     {search.data.entries.map((entry) => (
                       <tr key={entry.id} onClick={() => { onSelect(entry.id); onClose(); }} className="cursor-pointer border-t border-slate-700 hover:bg-slate-800">
                         <td className="px-3 py-1.5 font-medium text-white">{entry.cn}</td>
                         <td className="px-3 py-1.5 text-slate-400">{entry.objectClass}</td>
                         <td className="px-3 py-1.5 font-mono text-xs text-slate-500">{entry.dn}</td>
                       </tr>
                     ))}
                   </tbody>
                 </table>
               </div>
             </div>
           )}
         </div>
 
         {/* Footer */}
         <div className="flex justify-between border-t border-slate-700 px-4 py-3">
           <button onClick={handleClear} className="rounded border border-slate-600 px-4 py-1.5 text-sm text-slate-300 hover:bg-slate-800">Clear</button>
           <div className="flex gap-2">
             <button onClick={onClose} className="rounded border border-slate-600 px-4 py-1.5 text-sm text-slate-300 hover:bg-slate-800">Close</button>
             <button
               onClick={handleFindNow}
               disabled={search.isPending || (mode === "custom" && conditions.length === 0)}
               className="rounded bg-blue-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-blue-500 disabled:opacity-50"
             >
               {search.isPending ? "Searching..." : "Find Now"}
             </button>
           </div>
         </div>
       </div>
     </div>
   );
 }


function DirectoryTree({ selectedId, onSelect }: { selectedId: string | null; onSelect: (id: string) => void }) {
  const [findOpen, setFindOpen] = React.useState(false);
  const { data, isLoading, error } = useQuery<TreeNode>({
    queryKey: ["domain-tree"],
    queryFn: () => apiGet<TreeNode>("/api/domain/tree"),
  });

  return (
    <section>
      <div className="mb-2 flex items-center justify-between">
        <span className="text-xs font-semibold tracking-wider text-slate-400">ACTIVE DIRECTORY</span>
        {data && (
          <button
            onClick={() => setFindOpen(true)}
            className="rounded px-2 py-0.5 text-xs text-blue-400 hover:bg-slate-800"
            title="Find Custom Search..."
          >
            🔍 Find...
          </button>
        )}
      </div>
      {isLoading && <div className="px-2 text-slate-500">Loading directory…</div>}
      {error && (
        <div className="px-2 text-red-400">
          Failed to load directory: {error instanceof Error ? error.message : String(error)}
        </div>
      )}
      {data && <TreeView node={data} selectedId={selectedId} onSelect={onSelect} />}
      {data && findOpen && <FindDialog domainRootId={data.id} onClose={() => setFindOpen(false)} onSelect={onSelect} />}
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
                    data-testid={
                      it.label === "Identity & Lockout"
                        ? "nav-identity-lockout"
                        : it.label === "Group Policy"
                          ? "nav-group-policy"
                          : "nav-domain-root"
                    }
                    onClick={() =>
                      onSelect(
                        it.label === "Identity & Lockout"
                          ? "identity-lockout"
                          : it.label === "Group Policy"
                            ? "group-policy"
                            : null,
                      )
                    }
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

interface IdentityAccount {
  id: string;
  cn: string;
  displayName: string | null;
  sAMAccountName: string | null;
}

interface DomainController {
  id: string;
  name: string;
}

interface IdentityState {
  accountId: string;
  displayName: string | null;
  lockedOut: boolean;
  lockedUntil: string | null;
  controllers: { id: string; name: string; badPwdCount: number; lastLogon: string | null }[];
}

interface LogonAttemptResult {
  succeeded: boolean;
  lockedOut: boolean;
  lockedUntil: string | null;
  badPwdCount: number;
  mustChangePassword?: boolean;
}

interface ReplicationChange {
  id: number;
  attributeName: string;
  version: number;
  originatingDcId: string;
  value: string;
}

function IdentityLockoutPanel() {
  const queryClient = useQueryClient();
  const [accountId, setAccountId] = React.useState("");
  const [domainControllerId, setDomainControllerId] = React.useState("");
  const [result, setResult] = React.useState<LogonAttemptResult | null>(null);
  const accounts = useQuery({
    queryKey: ["identity-accounts"],
    queryFn: () => apiGet<IdentityAccount[]>("/api/identity/accounts"),
  });
  const controllers = useQuery({
    queryKey: ["domain-controllers"],
    queryFn: () => apiGet<DomainController[]>("/api/domain/controllers"),
  });
  const selectedAccountId = accountId || accounts.data?.[0]?.id || "";
  const selectedDcId = domainControllerId || controllers.data?.[0]?.id || "";
  const state = useQuery({
    queryKey: ["identity-state", selectedAccountId],
    queryFn: () => apiGet<IdentityState>(`/api/identity/accounts/${selectedAccountId}/state`),
    enabled: Boolean(selectedAccountId),
  });
  const audit = useQuery({
    queryKey: ["audit-events"],
    queryFn: () => apiGet<{ id: number; eventId: number; actor: string; outcome: string }[]>("/api/audit/events?limit=20"),
  });
  const replication = useQuery({
    queryKey: ["replication-metadata", selectedAccountId],
    queryFn: () =>
      apiGet<ReplicationChange[]>(`/api/replication/metadata?accountId=${encodeURIComponent(selectedAccountId)}`),
    enabled: Boolean(selectedAccountId),
  });
  const attempt = useMutation({
    mutationFn: (credentialValid: boolean) =>
      apiPost<LogonAttemptResult>("/api/identity/attempt", {
        accountId: selectedAccountId,
        domainControllerId: selectedDcId,
        credentialValid,
      }),
    onSuccess: async (data) => {
      setResult(data);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["identity-state", selectedAccountId] }),
        queryClient.invalidateQueries({ queryKey: ["audit-events"] }),
        queryClient.invalidateQueries({ queryKey: ["replication-metadata", selectedAccountId] }),
      ]);
    },
  });
  const advanceClock = useMutation({
    mutationFn: () => apiPost<{ now: string }>("/api/simulator/fast-forward", { ms: 30 * 60 * 1000 }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["identity-state", selectedAccountId] });
    },
  });

  const [verificationNote, setVerificationNote] = React.useState("");
  const [newPassword, setNewPassword] = React.useState("");
  const [actionMessage, setActionMessage] = React.useState<string | null>(null);
  const refreshIdentity = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["identity-state", selectedAccountId] }),
      queryClient.invalidateQueries({ queryKey: ["audit-events"] }),
      queryClient.invalidateQueries({ queryKey: ["replication-metadata", selectedAccountId] }),
    ]);
  };
  const unlock = useMutation({
    mutationFn: () => apiPost<{ unlocked: boolean }>(`/api/identity/accounts/${selectedAccountId}/unlock`, {}),
    onSuccess: async () => {
      setActionMessage("Account unlocked (event 4767).");
      setResult(null);
      await refreshIdentity();
    },
  });
  const reset = useMutation({
    mutationFn: () =>
      apiPost<{ mustChangePassword: boolean }>(`/api/identity/accounts/${selectedAccountId}/reset`, {
        verificationNote,
        ...(newPassword.length > 0 ? { newPassword } : {}),
      }),
    onSuccess: async () => {
      setActionMessage("Password reset (event 4724). User must change it at next logon.");
      setResult(null);
      await refreshIdentity();
    },
  });
  const change = useMutation({
    mutationFn: () =>
      apiPost<{ mustChangePassword: boolean }>(`/api/identity/accounts/${selectedAccountId}/change-password`, {
        credentialValid: true,
        ...(newPassword.length > 0 ? { newPassword } : {}),
      }),
    onSuccess: async () => {
      setActionMessage("User changed password (event 4723).");
      setResult(null);
      await refreshIdentity();
    },
  });

  const effectivePolicy = useQuery({
    queryKey: ["effective-password-policy", selectedAccountId],
    queryFn: () =>
      apiGet<{
        policy: { historyLength: number; maxAgeMs: number; minAgeMs: number; minLength: number; complexityEnabled: boolean };
        source: { kind: "pso" | "domain-gpo"; displayName: string };
      }>(`/api/gpo/password-policy/${selectedAccountId}`),
    enabled: Boolean(selectedAccountId),
  });

  if (accounts.isLoading || controllers.isLoading) return <div>Loading identity simulator…</div>;
  if (accounts.error || controllers.error) {
    const error = accounts.error ?? controllers.error;
    return <div className="text-red-400">Failed to load identity data: {String(error)}</div>;
  }
  if (!accounts.data?.length || !controllers.data?.length) {
    return <div className="text-amber-300">Seed the lab domain and its domain controllers to continue.</div>;
  }

  return (
    <div className="max-w-4xl space-y-5" data-testid="identity-lockout">
      <p className="text-sm text-slate-400">
        Simulate logon outcomes without entering or storing a password. Lab policy: lock after
        5 failed attempts; 30-minute observation window and lockout.
      </p>
      <div className="grid gap-4 rounded border border-slate-700 bg-slate-800/60 p-4 sm:grid-cols-2">
        <label className="grid gap-1 text-sm text-slate-300">
          Account
          <select
            aria-label="Account"
            className="rounded border border-slate-600 bg-slate-900 p-2 text-white"
            value={selectedAccountId}
            onChange={(event) => {
              setAccountId(event.target.value);
              setResult(null);
            }}
          >
            {accounts.data.map((account) => (
              <option key={account.id} value={account.id}>
                {account.displayName || account.cn} {account.sAMAccountName ? `(${account.sAMAccountName})` : ""}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1 text-sm text-slate-300">
          Domain controller
          <select
            aria-label="Domain controller"
            className="rounded border border-slate-600 bg-slate-900 p-2 text-white"
            value={selectedDcId}
            onChange={(event) => {
              setDomainControllerId(event.target.value);
              setResult(null);
            }}
          >
            {controllers.data.map((dc) => (
              <option key={dc.id} value={dc.id}>{dc.name}</option>
            ))}
          </select>
        </label>
        <button
          type="button"
          disabled={attempt.isPending}
          onClick={() => attempt.mutate(false)}
          className="rounded border border-amber-700 bg-amber-950/60 px-3 py-2 text-sm text-amber-200 disabled:opacity-50"
        >
          Simulate invalid credential
        </button>
        <button
          type="button"
          disabled={attempt.isPending}
          onClick={() => attempt.mutate(true)}
          className="rounded border border-emerald-700 bg-emerald-950/60 px-3 py-2 text-sm text-emerald-200 disabled:opacity-50"
        >
          Simulate valid credential
        </button>
      </div>
      {attempt.error && <p className="text-red-400">Logon simulation failed: {String(attempt.error)}</p>}
      {result && (
        <p data-testid="logon-result" className={result.succeeded ? "text-emerald-300" : "text-amber-300"}>
          {result.succeeded
            ? "Logon succeeded."
            : result.mustChangePassword
              ? "Password must be changed at next logon (0xC0000224)."
              : result.lockedOut
                ? "Account is locked out."
                : `Logon failed. Bad attempts at this DC: ${result.badPwdCount}.`}
        </p>
      )}
      <section className="rounded border border-slate-700 bg-slate-800/60 p-4" data-testid="helpdesk-actions">
        <h2 className="mb-2 font-semibold">Help desk actions (separate rights)</h2>
        <p className="mb-2 text-xs text-slate-400">
          Unlock is not reset. A reset sets a new password without knowing the old one and forces a
          change at next logon — it does not unlock a locked account.
        </p>
        <label className="mb-2 grid gap-1 text-sm text-slate-300">
          Identity verification note (required for reset)
          <input
            aria-label="Identity verification note"
            value={verificationNote}
            onChange={(event) => setVerificationNote(event.target.value)}
            placeholder="e.g. Verified employee ID + callback to manager"
            className="rounded border border-slate-600 bg-slate-900 p-2 text-white"
          />
        </label>
        <label className="mb-2 grid gap-1 text-sm text-slate-300">
          New password (optional — blank only forces a change at next logon)
          <input
            type="password"
            aria-label="New password"
            value={newPassword}
            onChange={(event) => setNewPassword(event.target.value)}
            placeholder="Min 7 chars, 3 of 5 categories, no name tokens"
            className="rounded border border-slate-600 bg-slate-900 p-2 text-white"
          />
        </label>
        <p className="mb-2 text-xs text-slate-500" data-testid="policy-hint">
          {effectivePolicy.data ? (
            <>
              Effective policy (
              {effectivePolicy.data.source.kind === "pso"
                ? `PSO: ${effectivePolicy.data.source.displayName}`
                : "Default Domain Policy"}
              ): history {effectivePolicy.data.policy.historyLength} · max age{" "}
              {Math.round(effectivePolicy.data.policy.maxAgeMs / 86_400_000)} d · min age{" "}
              {Math.round(effectivePolicy.data.policy.minAgeMs / 86_400_000)} d · min length{" "}
              {effectivePolicy.data.policy.minLength} · complexity{" "}
              {effectivePolicy.data.policy.complexityEnabled ? "on" : "off"}.
            </>
          ) : (
            "Loading effective policy…"
          )}{" "}
          Admin reset bypasses history and min age, never length or complexity.
        </p>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={unlock.isPending}
            onClick={() => unlock.mutate()}
            className="rounded border border-sky-700 bg-sky-950/60 px-3 py-2 text-sm text-sky-200 disabled:opacity-50"
          >
            Unlock account (4767)
          </button>
          <button
            type="button"
            disabled={reset.isPending || verificationNote.trim().length < 10}
            onClick={() => reset.mutate()}
            className="rounded border border-violet-700 bg-violet-950/60 px-3 py-2 text-sm text-violet-200 disabled:opacity-50"
          >
            Reset password (4724)
          </button>
          <button
            type="button"
            disabled={change.isPending}
            onClick={() => change.mutate()}
            className="rounded border border-emerald-700 bg-emerald-950/60 px-3 py-2 text-sm text-emerald-200 disabled:opacity-50"
          >
            User changes password (4723)
          </button>
        </div>
        {(unlock.error || reset.error || change.error) && (
          <p data-testid="action-error" className="mt-2 text-red-400">
            Action failed: {(unlock.error ?? reset.error ?? change.error)?.message}
          </p>
        )}
        {actionMessage && (
          <p data-testid="action-message" className="mt-2 text-sky-300">{actionMessage}</p>
        )}
      </section>
      <section className="rounded border border-slate-700 bg-slate-800/60 p-4">
        <h2 className="mb-2 font-semibold">Account state across domain controllers</h2>
        <button
          type="button"
          disabled={advanceClock.isPending}
          onClick={() => advanceClock.mutate()}
          className="mb-3 rounded border border-slate-600 px-3 py-1 text-xs text-slate-200 disabled:opacity-50"
        >
          Advance virtual time 30 minutes
        </button>
        {advanceClock.error && <p className="text-red-400">Could not advance virtual time: {String(advanceClock.error)}</p>}
        {state.error && <p className="text-red-400">Failed to load state: {String(state.error)}</p>}
        {state.data && (
          <>
            <p data-testid="lockout-status" className={state.data.lockedOut ? "mb-2 text-red-300" : "mb-2 text-emerald-300"}>
              {state.data.lockedOut ? `Locked until ${state.data.lockedUntil}` : "Not locked"}
            </p>
            <ul className="space-y-1 text-sm">
              {state.data.controllers.map((dc) => (
                <li key={dc.id}>
                  {dc.name}: {dc.badPwdCount} failed attempts
                  {dc.lastLogon !== null ? `; last logon ${dc.lastLogon}` : ""}
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
      <section className="rounded border border-slate-700 bg-slate-800/60 p-4">
        <h2 className="mb-2 font-semibold">Recent audit events</h2>
        {audit.error && <p className="text-red-400">Failed to load audit events: {String(audit.error)}</p>}
        <ul className="space-y-1 text-sm text-slate-300">
          {audit.data?.map((event) => <li key={event.id}>Event {event.eventId} — {event.actor} — {event.outcome}</li>)}
        </ul>
      </section>
      <section className="rounded border border-slate-700 bg-slate-800/60 p-4" data-testid="replication-metadata">
        <h2 className="mb-2 font-semibold">Replicated attribute metadata</h2>
        {replication.error && <p className="text-red-400">Failed to load metadata: {String(replication.error)}</p>}
        <ul className="space-y-1 text-sm text-slate-300">
          {replication.data?.map((change) => (
            <li key={change.id}>
              {change.attributeName} v{change.version} from {change.originatingDcId}: {change.value}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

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

function GroupPolicyPanel() {
  const [accountId, setAccountId] = React.useState("");
  const [force, setForce] = React.useState(false);

  const accounts = useQuery({
    queryKey: ["identity-accounts"],
    queryFn: () =>
      apiGet<{ id: string; cn: string; displayName: string | null; sAMAccountName: string | null }[]>(
        "/api/identity/accounts",
      ),
  });
  const selected = accountId || accounts.data?.[0]?.id || "";

  const rsop = useQuery({
    queryKey: ["rsop", selected],
    queryFn: () => apiGet<RsopResult>(`/api/gpo/rsop/${selected}`),
    enabled: Boolean(selected),
  });

  const gpupdate = useMutation({
    mutationFn: () => apiPost<GpUpdateResult>(`/api/gpo/gpupdate/${selected}`, { force }),
  });

  if (accounts.isLoading) return <div className="text-slate-400">Loading accounts…</div>;
  if (accounts.error) return <div className="text-red-400">{String(accounts.error)}</div>;
  if (!accounts.data?.length) return <div className="text-amber-300">Seed the lab domain first.</div>;

  const winningName =
    rsop.data?.entries.find((e) => e.gpoId === rsop.data?.winningGpoId)?.gpoName ?? null;

  return (
    <div className="max-w-4xl space-y-5" data-testid="group-policy-panel">
      <p className="text-sm text-slate-400">
        RSoP (gpresult) is a report: it shows which GPOs applied, in what order, and why the rest
        did not. gpupdate re-applies policy now; background refresh is ~90 ± 30 min on
        clients/servers and 5 min on DCs.
      </p>

      <div className="grid gap-4 rounded border border-slate-700 bg-slate-800/60 p-4 sm:grid-cols-2">
        <label className="grid gap-1 text-sm text-slate-300">
          Policy target
          <select
            aria-label="Policy target"
            className="rounded border border-slate-600 bg-slate-900 p-2 text-white"
            value={selected}
            onChange={(event) => {
              setAccountId(event.target.value);
              gpupdate.reset();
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
              aria-label="gpupdate force"
              checked={force}
              onChange={(event) => setForce(event.target.checked)}
            />
            /force (reapply every setting, not just changes)
          </label>
          <button
            type="button"
            disabled={gpupdate.isPending || !selected}
            onClick={() => gpupdate.mutate()}
            className="rounded border border-emerald-700 bg-emerald-950/60 px-3 py-2 text-sm text-emerald-200 disabled:opacity-50"
          >
            Run gpupdate
          </button>
        </div>
      </div>

      {gpupdate.error && <p className="text-red-400">gpupdate failed: {String(gpupdate.error)}</p>}
      {gpupdate.data && (
        <p className="text-sm text-emerald-300" data-testid="gpupdate-refresh">
          {gpupdate.data.force ? "gpupdate /force: reapplied all settings. " : "gpupdate: applied changed settings. "}
          Next background refresh in {Math.round(gpupdate.data.nextRefreshMs / 60000)} min
          {gpupdate.data.isDomainController ? " (DC cadence: 5 min)." : " (client/server cadence: 90 ± 30 min)."}
        </p>
      )}

      {rsop.isLoading && <div className="text-slate-400">Computing RSoP…</div>}
      {rsop.error && <p className="text-red-400">RSoP failed: {String(rsop.error)}</p>}
      {rsop.data && (
        <>
          <section className="rounded border border-slate-700 bg-slate-800/60 p-4">
            <h2 className="mb-2 font-semibold">Resultant set of policy</h2>
            <p className="text-sm text-slate-300">
              Winning GPO:{" "}
              <span className="font-semibold text-white" data-testid="rsop-winning">
                {winningName ?? "none"}
              </span>
            </p>
            <p className="mt-1 text-xs text-slate-400" data-testid="rsop-applied-order">
              Applied order (low → high precedence): {rsop.data.appliedOrder.join(" → ") || "none"}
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
            <h2 className="mb-2 font-semibold">Every link considered</h2>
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
                    <td className={entry.applied ? "py-1 text-emerald-300" : "py-1 text-amber-300"}>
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

export function App() {
  const [selectedId, setSelectedId] = React.useState<string | null>(null);
  const [section, setSection] = React.useState<"domain-root" | "identity-lockout" | "group-policy">(
    "domain-root",
  );

  return (
    <QueryClientProvider client={queryClient}>
      <div className="flex h-screen bg-slate-950 text-slate-100">
        <Sidebar
          selectedId={selectedId}
          onSelect={(id) => {
            if (id === "identity-lockout" || id === "group-policy") {
              setSelectedId(null);
              setSection(id);
            } else {
              setSelectedId(id);
              setSection("domain-root");
            }
          }}
        />
        <main className="flex-1 overflow-auto p-6">
          {section === "identity-lockout" ? (
            <>
              <h1 className="mb-4 text-xl font-semibold">Identity &amp; Lockout</h1>
              <IdentityLockoutPanel />
            </>
          ) : section === "group-policy" ? (
            <>
              <h1 className="mb-4 text-xl font-semibold">Group Policy</h1>
              <GroupPolicyPanel />
            </>
          ) : selectedId ? (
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