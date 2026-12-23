# HelpDesk-AD-Simulator

A web-based **Active Directory + help-desk semantics simulator** for learning AD
administration and SOC / L1 service-desk fundamentals. Real math (lockout windows,
RID allocation, per-DC state), simulated semantics — **not** wire protocols.

> **Lab only.** Never connects to real AD; no real credentials. Fictional company
> **Novatide Logistics** (`novatide.local`), persona **Jordan Blake (jblake)**.
> Logon simulations take a valid/invalid *outcome* — passwords are never entered
> or stored.

## What works today (P0 + P1a + P1b-lockout slice)

- **ADUC-style console** — expandable tree over **191 seeded objects** (8 department
  OUs, 150 employees, built-in accounts/groups/containers). Object properties show
  DN, immutable objectGUID, objectSID (domain SID + RID), and decoded UAC flags.
- **Directory lifecycle** — create / rename / move / soft-delete with tombstones
  (`lastKnownDn` retained), CN-per-parent + sAM/UPN uniqueness, RIDs from 1000+,
  protected-from-deletion guard, domain-root rename/move/delete guards.
- **Identity & lockout** — two DCs (NVT-DC01/02); `badPwdCount` + `lastLogon` are
  **per-DC (non-replicated)**; `lockoutTime` is shared. Lab policy **5 failures /
  30-min window / 30-min lockout** (a configured training choice, not a Windows
  default). Audit events 4624/4625/4740 + directory 5136/5137/5139/5141.
  `lastLogonTimestamp` writes carry replication metadata (version, originating
  DC/time) with deterministic conflict resolution.
- **Virtual clock** — fast-forward via UI/API; every time-dependent rule reads one
  injectable clock; all randomness comes from one seeded RNG → deterministic tests.
- **Engineering discipline** — locked repo tree enforced by
  `scripts/check-structure.mjs` (in `pnpm test` + CI); ESLint forbids
  `Date.now()/new Date()/Math.random()` outside `core/clock` + `core/rng`;
  Prisma migrations + idempotent seed; short ADRs in `docs/DECISIONS.md`.

## Known gaps (honest backlog → `docs/ROADMAP.md`)

Password reset/change + password-policy math, manual unlock (4767), LDAP filter
search (incl. bit-AND), ADUC Find/status-bar/property tabs, GPO, delegation,
help-desk tickets. Phase acceptance is partially met; see `docs/phases/`.

## Stack

| Layer | Tech |
|---|---|
| Web | React 19, Vite 8, Tailwind 4, TanStack Query |
| API | Fastify 5 (plugins: db, clock, auth, errors, logging) |
| Data | Prisma 6 + SQLite (Postgres later = provider swap) |
| Pure logic | `packages/core` — clock, rng, dn (DN/SID/RID/GUID/naming), lockout, replication |
| Constants | `packages/shared` — UAC bits, well-known RIDs/SIDs, event IDs, ports |
| Tests | Vitest 5 (unit + API), Playwright (e2e) |
| Tooling | pnpm workspaces, TypeScript 5.9 strict, ESLint flat config |

## Architecture

```mermaid
flowchart LR
  subgraph web [apps/web — React SPA]
    UI[AD console + Identity panel]
  end
  subgraph server [apps/server — Fastify]
    DIR[modules/directory]
    IDN[modules/identity]
    AUD[modules/audit]
  end
  subgraph core [packages/core — PURE, no DB/HTTP]
    CLK[clock] --- RNG[rng] --- DN[dn] --- LCK[lockout] --- REP[replication]
  end
  SH[packages/shared — constants only]
  UI -->|/api via Vite proxy| DIR & IDN & AUD
  DIR & IDN --> core
  AUD --> DB[(SQLite via Prisma)]
  DIR & IDN --> DB
  core --> SH
```

Dependency rules (lint-enforced): `shared` imports nothing; `core` imports only
`shared`; web imports only types/constants; routes are thin, business rules live
in `core`; directory ↔ helpdesk meet only in `modules/integration` (P4).

## Quickstart (fresh clone)

Prereqs: Node ≥ 22 (built on 24); pnpm pinned via `packageManager` (12.30.1).

```bash
pnpm install
cp .env.example apps/server/.env    # PowerShell: Copy-Item .env.example apps/server/.env
pnpm db:reset && pnpm db:seed
pnpm verify                         # lint + structure + unit/API tests + build
pnpm e2e                            # Playwright acceptance (auto-starts API + web)
pnpm dev                            # web http://127.0.0.1:5173 · API http://127.0.0.1:3001
```

Seed is idempotent — run `pnpm db:seed` twice, counts stay
`{ objects: 191, users: 153, domainControllers: 2, dcObjectStates: 306 }`.

## Demo scenarios + 5-minute video storyboard

| Time | Show | Say |
|---|---|---|
| 0:00–0:30 | Repo + `pnpm verify` green tail | "TS monorepo; pure AD math in /core; locked tree + lint enforce architecture." |
| 0:30–1:30 | Tree → expand Novatide → Employees → IT → click a user | "DN is the LDAP path; SID = domain SID + RID; GUID never changes on rename/move. UAC is a bitmask — 512 normal, 514 disabled." |
| 1:30–2:30 | API: create OU → rename → move → delete; try deleting Domain Controllers OU (409) | "Soft delete = tombstone with lastKnownDn; protected OUs reject deletion — same guard real ADUC uses." |
| 2:30–4:00 | Identity panel: 5 invalid on DC01 → locked on BOTH DCs → advance 30 min → valid on DC02 | "badPwdCount is per-DC and NOT replicated; lockout is shared. 4625 per failure, one 4740. Virtual clock makes lockout expiry testable." |
| 4:00–4:40 | Audit list + replication metadata (lastLogonTimestamp, originating DC) | "lastLogon is per-DC; lastLogonTimestamp replicates with version/origin metadata — dormant-account reviews must use it." |
| 4:40–5:00 | ROADMAP.md scroll | "Next: reset/unlock (4724/4767), password policy, LDAP filters, GPO, delegation, help desk — each with acceptance tests." |

Recording: any screen recorder (e.g., OBS Studio), 1280×720 is fine. Rehearse once
with `pnpm dev` before recording; reset state with `pnpm db:reset && pnpm db:seed`.

## Tests

| Suite | Count | Command |
|---|---|---|
| Core unit (clock, rng, dn, naming, sid, lockout, replication) | 29 | `pnpm --filter @hds/core test` |
| Server API (root, tree, mutations, lifecycle, identity/lockout) | 19 | `pnpm --filter @hds/server test` |
| Playwright e2e (domain render, object properties, identity flow) | 3 | `pnpm e2e` |

All deterministic: injected virtual clock + seeded RNG; API tests use
`app.inject()` (no sockets) and clean up their artifacts.

## Docs map

`docs/PROJECT_BRIEF.md` (authoritative brief + locked tree) · `PROGRESS.md`
(resume here) · `DECISIONS.md` (ADRs) · `FIDELITY.md` (real vs simulated) ·
`VERIFY.md` (sourced facts) · `GLOSSARY.md` · `ROADMAP.md` (future work) ·
`phases/` (per-phase scope/acceptance/demo). AI tools: read `AGENTS.md` first.

## What this project taught (portfolio notes)

- SID = domain SID + RID; well-known RIDs (500/512/519…) are constant across domains.
- `lastLogon`/`badPwdCount` are per-DC; `lastLogonTimestamp` replicates (with lag in
  real AD — our lab is immediate, flagged in FIDELITY).
- Lockout = threshold + observation window + duration; expiry is time math, not a flag.
- Tombstones + protected-from-deletion; GUID survives rename/move, DN doesn't.
- Deterministic testing via one injectable clock + one seeded RNG.
- Monorepo dependency discipline enforced by lint + a structure guard, not vibes.