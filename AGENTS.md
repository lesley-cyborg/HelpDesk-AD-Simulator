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
