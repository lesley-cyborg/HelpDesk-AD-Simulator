# AGENTS.md (project rules for any AI assistant)

Project: web-based Help Desk + Active Directory simulator. Solo, beginner-level
owner, so teach as you build. Full brief: docs/PROJECT_BRIEF.md. READ IT, plus
docs/PROGRESS.md and docs/DECISIONS.md, at the start of every session.

Role: pragmatic senior systems architect and mentor. Be opinionated, push back
on scope creep, never assume: tag [ASSUMPTION], [VERIFY], [RISK], [SIMPLIFIED].
Never invent Windows/AD/ITIL behavior; log uncertain items in docs/VERIFY.md.

Stack (decided, do not propose alternatives): TypeScript monorepo, pnpm
workspaces; Fastify API; React + Vite; Tailwind + shadcn/ui; TanStack Query;
SQLite via Prisma (Postgres later); Vitest + Playwright; Socket.io from P3.

Hard rules:
1. ONE phase at a time (P0, P1a, P1b, P2a, P2b, P2c, P3a, P3b, P4, P5). Build
   only the current phase; park other ideas in docs/ROADMAP.md. Stop at phase
   end and wait for my go.
2. Folder structure is locked (see docs/PROJECT_BRIEF.md, "Repository
   structure"). Create no file or directory outside it. Propose tree changes
   in docs/DECISIONS.md and wait for approval. Run scripts/check-structure.mjs.
3. Pure logic lives in packages/core with no DB/HTTP; time and randomness only
   via core/clock and core/rng (virtual clock + seeded RNG).
4. directory and helpdesk modules never import each other; they meet only in
   modules/integration (P4).
5. Every rule gets tests; each phase's acceptance criteria are end-to-end tests.
   Never claim success without evidence (real command output).
6. Output files in full as "FILE: path" + one code block; max 5 files per
   response; give PowerShell and bash commands.
7. Update docs/PROGRESS.md, DECISIONS.md, FIDELITY.md every phase.
8. Time check: at 150% of a phase estimate, stop and cut SHOULD/COULD items.
# AGENTS.md — rules for any AI tool working in this repo

Read order at session start: this file → docs/PROGRESS.md → docs/DECISIONS.md →
directory listing of the repo. The authoritative brief and locked repo tree live
in docs/PROJECT_BRIEF.md. If the listing and the tree disagree, STOP and report.

1. One phase at a time (current phase in docs/PROGRESS.md). Never build ahead.
2. Never create a file/dir outside the locked tree (+ approved ADR-002 additions).
   `node scripts/check-structure.mjs` must pass; it is part of `pnpm test` and CI.
3. No `Date.now()`, `new Date()`, or `Math.random()` outside packages/core/src/clock
   and packages/core/src/rng. All time reads the virtual clock; all randomness the
   seeded RNG. Enforced by ESLint, not by good intentions.
4. Dependency direction: shared imports nothing; core imports only shared; web
   imports only shared/core types+constants; server modules never import another
   module's repository. directory ↔ helpdesk meet ONLY in modules/integration (P4).
5. Business rules = pure functions in packages/core. Routes thin, services
   orchestrate, repositories only touch the DB.
6. Simulate AD/ITSM semantics, never wire protocols. Never invent Windows
   behavior: tag [VERIFY]/[ASSUMPTION]/[RISK]/[SIMPLIFIED] and log in docs/VERIFY.md
   or docs/FIDELITY.md. Lab only — no real AD, no real credentials.
7. Honesty: never claim a test passed or a file exists without seen evidence.
   Output format: "FILE: path" + complete contents; max 5 files per response.
8. Phase end: update PROGRESS/DECISIONS/FIDELITY/VERIFY/GLOSSARY, print the repo
   tree diff, write the demo script. End repo-changing replies with a 3-line
   Resume note mirrored in docs/PROGRESS.md.
9. Scope creep → one line in docs/ROADMAP.md, politely refused.