# PROGRESS.md

Current phase: **P0 — Foundation + walking skeleton** (estimate 14 focused h;
150% stop at 21 h; actual so far: 0 h logged — user logs focused time here).

|Phase|Status|
|-|-|
|P0 Foundation|IN PROGRESS — Part 1 of \~10 delivered in chat|
|P1a–P6|LOCKED (strict order, see docs/PROJECT\_BRIEF.md)|

## Part plan (P0)

1. ✅ delivered: scaffold.ps1, AGENTS.md, copilot-instructions.md, DECISIONS, PROGRESS
2. ✅ delivered: root configs (package.json, workspace, tsconfig.base, .gitignore, .editorconfig)
3. ✅ delivered: 4 workspace manifests + eslint.config.js + ADR-007 pins
4. ✅ delivered: 4 workspace tsconfigs + root .env.example
5. ✅ delivered: server .env.example, index.html, vite.config.ts, playwright.config.ts, check-structure.mjs

## Open items

Q1–Q3 answered 2026-12-16: greenfield; app name = HelpDesk-AD-Simulator
(company/domain/persona kept [ASSUMPTION]); ADR-002 approved.
Full filtered listing verified 2026-12-16: matches locked tree + ADR-002 files delivered so far; no strays. GitHub repo had prior Copilot commits / PR #1; working tree clean Toolchain verified: node 24.16.0, pnpm 11.12.0, TS 5.9.3, ESLint 10.17.0, typescript-eslint 8.76.0, Prisma 6.19.3, Vite 8.4.4, Vitest 5.1.2, React 19.3.1.
Git verified: origin = lesley-cyborg/HelpDesk-AD-Simulator, main pushed (2959631).
RESOLVED: tsconfigs saved; lint/build/web-tsc all exit 0; committed 0846baf, pushed to main. Parts 3+4 complete.
apps/server/.env confirmed (True). Part 5 committed 943e119 + pushed.
- DONE: structure acceptance PROVEN (0 -> stray 1 -> 0); 
  fix committed 2135302 pushed; apps/server/.env.example tracked.
- SECURITY confirmed: pnpm audit now 1 high (deepmerge-ts, accepted); effect gone.
  Committed 8341c10 + pushed. GitHub banner lags Dependabot re-scan.
- Part 6 living docs committed cd4cc59 + pushed. GitHub now reports 1 high
  (effect alert closed on re-scan; deepmerge-ts accepted risk remains).
- GIT CLEAN: rebase --quit cleared orphaned state; master deleted (was 7fe5ce4,
  a superseded subset of main). Single branch: main [origin/main]. Landmine gone.
- p0-foundation.md reviewed + approved (aligns with brief; save UTF-8 if em-dashes
  look garbled in editor).
- Part 7 DONE: PROJECT_BRIEF populated; clock 4/4 pass; build/lint/structure green;
  committed fcbf4b0. (Vitest 5 fails empty test stubs -> rng.test.ts was empty.)
- Part 8 DONE: 8/8 core tests green (clock 4 + rng 4); ee9c147 pushed. Core
  foundation (clock + rng) complete.
- Part 9 DONE: shared build/lint/structure green; core 8/8; e3ef49d pushed.
- Part 10 DONE: reset works; committed 33a5295 + pushed. Database layer complete.
- Part 11a FIX: fastify-plugin was never installed (Part 3 omission) -> 18 TS
  errors, all cascades. Installed it; plugin source was correct.
- Part 11b DONE: app + main + /api/domain/root + /api/health + API test committed + pushed.
- Part 12 (FINAL P0): web shell (dark sidebar, INFRASTRUCTURE/KNOWLEDGE locked nav)
  renders domain root; Playwright e2e test. When committed, P0 acceptance complete.

## Resume note

## Phase: P0, Part 5 complete + security/git triage.

Phase: P0, Part 12 (FINAL — web shell + e2e).
Last completed: 11b committed + pushed; web shell + Playwright e2e delivered.
Next: dev smoke test + lint/structure + e2e (Playwright browsers installed first) + commit -> P0 complete -> Part 13 = P1a kickoff (DirectoryObject seed + UAC/SID/DN logic).