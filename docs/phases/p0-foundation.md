# P0 — Foundation + Walking Skeleton

## Scope
- MUST: locked repo tree + scaffold.ps1; pnpm monorepo (install/build); Prisma +
  SQLite migration (Forest->Tree->Domain->OU) + idempotent seed; virtual clock +
  seeded RNG in packages/core (lint bans Date.now/new Date/Math.random elsewhere);
  Fastify GET /api/domain/root; React shell (dark sidebar, INFRASTRUCTURE/KNOWLEDGE,
  locked future nav); 1 unit + 1 API + 1 e2e test; check-structure.mjs wired into
  CI + pnpm test; all 7 docs + PROJECT_BRIEF + AGENTS + copilot-instructions.
- SHOULD (cut first): user-card/points-strip placeholders, /api/health, status-bar polish.
- COULD (parked): theming toggle, empty-state art.

## Acceptance
1. UI renders the domain root from the DB via the API (1 unit + 1 API + 1 e2e test).
2. Tree matches the locked structure; check-structure passes AND fails on a stray file. [PROVEN]
3. AGENTS.md + .github/copilot-instructions.md exist; PROJECT_BRIEF.md holds the full brief.
4. Seed + migrations run clean from an empty DB, twice (idempotent).

## Status
- [x] Locked tree + scaffold; structure guard proven (0 -> stray 1 -> 0).
- [x] Toolchain pinned + verified (TS 5.9.3, Prisma 6.19.3, Vite 8, Vitest 5, pnpm 11).
- [x] Lint (dependency + clock/RNG rules) + typecheck green.
- [x] Living docs seeded (FIDELITY, VERIFY, GLOSSARY, ROADMAP); security triaged (ADR-008).
- [ ] PROJECT_BRIEF.md (full brief) — next part.
- [ ] shared constants; core clock/rng + unit tests.
- [ ] Prisma schema + migration + idempotent seed; reset-db/seed scripts.
- [ ] Server: config, plugins, /api/domain/root (+/api/health) + API test.
- [ ] Web: shell + locked nav + lib; renders domain root; e2e test.
- [ ] CI workflow (lint + test + structure).

## Demo script (complete when the skeleton lands)
1. pnpm install
2. pnpm db:reset && pnpm db:seed   (idempotent; run twice to prove)
3. pnpm dev  -> open http://127.0.0.1:5173 -> domain root "novatide.local" visible.
4. pnpm test (unit + API + structure) and pnpm e2e -> all green.

## Estimate
14 focused hours; hard stop for scope cuts at 21 h (150%). Log actuals in PROGRESS.md.