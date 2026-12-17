# PROGRESS.md

Current phase: **P0 — Foundation + walking skeleton** (estimate 14 focused h;
150% stop at 21 h; actual so far: 0 h logged — user logs focused time here).

|Phase|Status|
|-|-|
|P0 Foundation|IN PROGRESS — Part 1 of \~10 delivered in chat|
|P1a–P6|LOCKED (strict order, see docs/PROJECT\_BRIEF.md)|

## Part plan (P0 COMPLETE)

1. ✅ scaffold.ps1, AGENTS.md, copilot-instructions.md, DECISIONS, PROGRESS
2. ✅ root configs (package.json, workspace, tsconfig.base, .gitignore, .editorconfig)
3. ✅ .env.example, eslint.config.js, check-structure.mjs, README, ROADMAP
4. ✅ PROJECT_BRIEF, FIDELITY, VERIFY, GLOSSARY, phases/p0-foundation.md
5. ✅ workspace manifests/tsconfigs
6. ✅ shared constants (UAC, RIDs/SIDs, event IDs, ports)
7. ✅ core clock  tests (4 passing)
8. ✅ core RNG  tests (4 passing)
9. ✅ core DN + tests (6 passing)
10. ✅ Prisma schema + init migration + idempotent seed + reset/seed scripts
11a.✅ server config + clock/auth/errors/logging plugins
11b.✅ app + main + /api/domain/root + /api/health + API test (2 passing)
12. ✅ web shell + locked nav + domain-root e2e (1 passing)
**P0 COMPLETE.** All acceptance criteria met.

## Part plan (P1a IN PROGRESS)

1. ✅ DN parse/build/escape logic  tests (6 passing)
2. 🔄 Schema extension + OU hierarchy + built-in containers + built-in accounts/groups
3. (next) 150 employees seed + API tree view + web UI

## Phase: P1a Part 2 (schema extension + built-ins seed).

Last completed: DN logic proven (6 tests); schema extended with real AD attributes; seed script creates OU hierarchy + built-in containers + built-in accounts/groups.
Next: migrate dev + seed twice (idempotent) + gates + commit -> P1a Part 3 (150 employees + API tree view + web UI).
