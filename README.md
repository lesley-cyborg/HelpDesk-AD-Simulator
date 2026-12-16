# HelpDesk-AD-Simulator

A web-based **Help Desk + Active Directory simulator** for learning networking,
AD administration, and SOC / help-desk fundamentals. It simulates AD/ITSM
*semantics* (lockout math, password policy, GPO precedence, Kerberos/LDAP/DNS
traces, SLA clocks) — **not** real wire protocols.

> **Lab only.** Never connects to real AD and never uses real credentials.
> Fictional company: Novatide Logistics (`novatide.local`). Persona: Jordan Blake.

## Stack
TypeScript pnpm monorepo · Fastify API · React + Vite SPA · Tailwind v4 ·
TanStack Query · SQLite via Prisma (Postgres later) · Vitest + Playwright ·
GitHub Actions. Pure logic lives in `packages/core` (no DB/HTTP, one virtual
clock + one seeded RNG).

## Prerequisites
- Node.js >= 22 (developed on 24)
- pnpm 11.12.0 (pinned via `packageManager`; `corepack enable` or install standalone)

## Setup
```bash
pnpm install
cp .env.example apps/server/.env        # bash
# PowerShell: Copy-Item .env.example apps/server/.env
```

## Scripts (root)
| Command | What it does |
| --- | --- |
| `pnpm lint` | ESLint (dependency rules + clock/RNG bans) |
| `pnpm structure` | check-structure.mjs (locked-tree guard) |
| `pnpm test` | structure check + unit/API tests |
| `pnpm build` | typecheck all packages + build web |
| `pnpm dev` | run API + web (walking skeleton — landing in P0) |
| `pnpm e2e` | Playwright acceptance specs |
| `pnpm db:migrate` / `db:seed` / `db:reset` | Prisma migrations + idempotent seed |
| `pnpm verify` | lint + test + build (the DoD gate) |

## Status
**P0 (Foundation) in progress.** Install, lint, typecheck, and the structure
guard work today; the walking skeleton (API + web + DB rendering the domain
root) and tests land in the remaining P0 parts. See `docs/PROGRESS.md`.

## Layout & rules
The authoritative repo tree and build phases live in `docs/PROJECT_BRIEF.md`.
AI tools: read `AGENTS.md` first. Decisions: `docs/DECISIONS.md`. Fidelity vs
real AD: `docs/FIDELITY.md`.