# PROGRESS.md

**P1a — Directory Service Foundation** (locked) (estimate 14 focused h;
150% stop at 21 h; actual so far: 0 h logged — user logs focused time here).

|Phase|Status|
|-|-|
|P0 Foundation|IN PROGRESS — Part 1 of \~10 delivered in chat|
|P1a–P6|LOCKED (strict order, see docs/PROJECT\_BRIEF.md)|

### Phase P0 — Foundation ✅
- Locked repo structure (check-structure.mjs)
- Toolchain: TS 5.9.3, Prisma 6.19.3, Vite 8, Vitest 5, pnpm 11
- Living docs: PROJECT_BRIEF, FIDELITY, VERIFY, GLOSSARY, ROADMAP
- Core: Clock + RNG + DN parser (12 tests)
- Database: Forest → Tree → Domain + idempotent seed
- Server: Fastify + plugins + 2 routes (domain-root, health)
- Web: Shell with locked nav + domain root display
- Security: effect ReDoS patched, deepmerge-ts risk accepted
- **Hours: ~19h (completed 2025-01-12)**
- **Commits: 8a9f3e2 → 0846baf (P0 part 12)**
**P0 COMPLETE.** All acceptance criteria met.

### Phase P1a — Directory Service Foundation (locked)

1. ✅ DN parse/build/escape logic  tests (6 passing)
2. 🔄 Schema extension + OU hierarchy + built-in containers + built-in accounts/groups
3. (next) 150 employees seed + API tree view + web UI

- P1a Part 1 DONE: migration applied, seed proven idempotent (41 objects); committed f8578d1 + pushed.
- P1a Part 2 DONE: 150 employees seed + /api/domain/tree endpoint + web tree view; committed b23b332 + pushed.
- P1a Part 3: Interactive tree + object detail view (DN, SID, GUID, UAC flags)

## Resume note

Phase: P0 COMPLETE ✅
Phase: P1a Part 3 (interactive tree + object detail) — UI merged.
Last completed: b23b332 (191 objects); App.tsx merged (selection + detail panel; QueryClientProvider + locked nav + DomainRootCard kept); e2e hardened + navigation test added.
Next: web tsc + lint + structure + e2e (2 passing) + commit -> Part 4 (object-detail API test; create/rename/move/delete, protected OU, tombstones; fix server buildDn domain-root to DC=novatide,DC=local).
