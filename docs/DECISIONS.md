# DECISIONS.md — short ADRs. Newest first.

## 

## ADR: GPO / GpoLink / PSO shape (P2a Part 3)
- **GPO is its own model**, not a `DirectoryObject` row. ADR-004's single table is
  for directory objects; GPO attributes would be NULL for every one of them. The
  real AD container DN is kept in `gpcPath`. [SIMPLIFIED]
- **`GpoLink.containerId` → `DirectoryObject.id`** so links target the real tree
  (`obj-domain-root`, `ou-*`). Container-vs-OU rejection stays a service rule.
- **JSON as `String`** (`securityFilter`, `settings`): SQLite has no Prisma `Json`.
  Matches the existing `AuditEvent.details` pattern.
- **PSO durations in ms**, not FILETIME ticks, so `core/password-policy` consumes
  them directly. [SIMPLIFIED] vs real AD's negative 100-ns intervals.
- **No `createdAt`/`updatedAt`** on the new models: wall-clock defaults would
  violate the virtual-clock rule.
- Hand-written SQL migrations are banned; Prisma generates them. A stray
  `20260127_gpo_schema` (Postgres syntax, sorted before `init`) was deleted.

## ADR-010 (Accepted 2026-12-20) — P1b identity and replication
- Lab lockout policy: 5 failures, 30-minute observation window, 30-minute lockout.
  This is a user-selected training policy, not a claim about a Windows default.
- `badPwdCount`, `badPasswordTime`, and `lastLogon` are stored per domain controller;
  lockoutTime and lastLogonTimestamp are shared replicated attributes.
- Replication is logical over one SQLite store. Per-attribute metadata records
  version, originating virtual time, originating DC, and value; conflict selection
  is deterministic.
- Logon simulations accept a boolean credential outcome and never store a password.
- New object GUID streams use SimState's persisted counter so restarting the app
  does not restart at a previously-used seeded GUID.

## ADR-009 (Accepted 2026-12-20) — P1a directory mutations
- Directory mutations use the same one-table DirectoryObject model (ADR-004).
- Rename and move are explicit PATCH operations on CN and parentId.
- Deletion is soft: isDeleted + deletedAt + lastKnownDn; deleted rows remain in
  SQLite and are omitted from tree/object-detail responses.
- Protected objects and non-empty OUs are guarded against deletion.
- Domain roots cannot be renamed or moved; objects cannot be moved across domains.
- Object identity remains deterministic: objectGUID is seeded-RNG-derived with
  RFC 4122 UUIDv4 version/variant bits, and account-like objectSIDs use the domain
  SID plus the next available RID.

## ADR-008 (Accepted 2026-12-16; updated 2026-12-20) — transitive Prisma advisories triage
Both advisories are transitive through @prisma/config (Prisma 6.19.3).
- effect <=3.22.0 (GHSA-7589-6fvf-x4pw, ReDoS): override ^3.22.1 in
  pnpm-workspace.yaml. Remove once Prisma updates @prisma/config (track
  prisma/orm#31125).
- deepmerge-ts <8.0.0 (GHSA-ggr8-5vv4-36mx, stack exhaustion): override ^8.0.3.
  @prisma/config pins 7.1.5 but uses only the plain `deepmerge` export as the
  c12 merger for `prisma.config.ts`. This crosses a major version, so schema
  validation, Prisma client generation, tests, and builds are verified before
  relying on it. Revisit when Prisma updates @prisma/config (track
  prisma/orm#30052).


## ADR-007 (Accepted 2026-12-16) — toolchain pins, evidence-based

typescript pinned to 5.x: latest (7.0.2) is the native Go compiler;
typescript-eslint supports >=4.8.4 <6.1.0, so TS7 breaks our lint gate.
Revisit TS7 after P6 (track typescript-eslint issue #12518).
prisma + @prisma/client pinned to 6.x: v7 removed package.json#prisma (our seed hook) and requires prisma.config.ts (outside the locked tree) plus an engine rewrite.
Revisit after P6 via a tree-amendment ADR.
pnpm pinned 11.12.0 via packageManager (from installed version).
pnpm 11 removed onlyBuiltDependencies; allowBuilds map replaces it in pnpm-workspace.yaml.
CI must use pnpm 11 (pnpm 10 ignores allowBuilds).
Confirmed installed 2026-12-16: TS 5.9.3, ESLint 10.17.0,
typescript-eslint 8.76.0, Prisma 6.19.3, Vite 8.4.4, Vitest 5.1.2, React 19.3.1. allowBuilds verified: prisma/esbuild postinstalls ran.

## ADR-006 (Accepted [ASSUMPTION]) — structure-checker semantics

check-structure.mjs uses an allowlist: exact paths for named root/docs/scripts
files; inside listed source directories, phase-appropriate files are allowed;
unknown directories and stray root files FAIL. Generated artifacts are ignored:
node_modules/, dist/, coverage/, test-results/, playwright-report/,
apps/server/prisma/dev.db*, apps/server/.env,*.log. Rationale: the tree lists
directories, not every future filename; the acceptance test (stray file fails)
still holds.

## ADR-005 (Accepted [ASSUMPTION]) — small P0 choices

* Shared dev tooling (typescript, eslint, vitest) lives in the ROOT package.json;
runtime deps live in each workspace package. "Root scripts only" is read as
"no app code at root", not "no devDeps".
* shadcn/ui components are deferred to P1a (first real UI) and will be vendored
into apps/web/src/components/ui — no components.json, no CLI.
* Tailwind v4 via its Vite plugin (no tailwind.config / postcss file). [VERIFY]
confirm against the installed version in Part 2.
* Auth P0–P3a: the auth plugin injects a fixed lab persona (Jordan Blake) on
every request; real local login arrives P3a, AD-backed login P4. Recorded in
FIDELITY.md as [SIMPLIFIED].
* .local domain is a lab convention (mDNS collision in real networks); real AD
should use a subdomain of an owned public domain. Taught, not hidden.

## ADR-004 (Accepted [ASSUMPTION]) — one DirectoryObject table

All object classes (ou/container/user/computer/group/contact/share/printer/
serviceAccount) share one table with an objectClass discriminator + nullable
real attributes; per-DC state lives in a separate DcObjectState table (P1b).
Mirrors AD's single flat database (ntds.dit), keeps DN/GUID/SID logic in one
place, and avoids a schema rewrite at P1a. Veto if you prefer per-type tables.

## ADR-003 (Accepted 2026-12-16) — names

App: HelpDesk-AD-Simulator (user's choice, 2026-12-16). Company: Novatide Logistics. Domain/forest: novatide.local,
NetBIOS NOVATIDE. DCs: NVT-DC01/02. Persona: Lesley Ninja (lninja), L1 Service
Desk. OU scheme: Admin{Tier0,Tier1,Tier2}, Novatide{Employees{Finance,
HumanResources,IT,Sales,CustomerService,Warehouse,Fleet,Operations},Servers},
Workstations, ServiceAccounts, SharedAccounts, Groups{Security,Distribution}.

## ADR-002 (Accepted 2026-12-16) — tree amendment (tool-required files)

The locked stack cannot run without these 13 files, which the locked tree omits.
On approval, docs/PROJECT_BRIEF.md's tree section is updated (protocol step 5):
packages/shared/package.json      packages/shared/tsconfig.json
packages/core/package.json        packages/core/tsconfig.json
apps/server/package.json          apps/server/tsconfig.json
apps/web/package.json             apps/web/tsconfig.json
eslint.config.js                  (flat config: dependency + clock/RNG rules)
apps/web/index.html               (Vite entry)
apps/web/vite.config.ts           (React + Tailwind plugin + /api dev proxy)
apps/web/playwright.config.ts     (e2e)
apps/server/.env.example          (DATABASE_URL; real .env is gitignored)
No other additions. Anything else still requires a new ADR.

## ADR-001 (Accepted — fixed by brief) — stack

TypeScript pnpm monorepo: Fastify + Prisma/SQLite API, React+Vite SPA,
Vitest + Playwright, pure logic in packages/core. Why: one language end-to-end
means a solo beginner debugs one mental model; SQLite + Prisma gives real
migrations with zero server setup (Postgres later is a provider swap); keeping
clock/lockout/GPO/SLA math framework-free in core makes it unit-testable and
reusable when a real LDAP backend replaces the simulator.

