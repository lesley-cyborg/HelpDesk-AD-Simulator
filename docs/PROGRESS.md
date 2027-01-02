# PROGRESS.md

**Current phase: P1b — Identity, Lockout, Audit, and Per-DC State (COMPLETE).**

|Phase|Status|
|-|-|
|P0 Foundation|COMPLETE|
|P1a Directory Service Foundation|COMPLETE|
|P1b Identity, Lockout, Audit, and Replication|COMPLETE|
|P2a–P6|LOCKED (strict order, see docs/PROJECT\_BRIEF.md)|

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
2. ✅ Schema extension + OU hierarchy + built-in containers + built-in accounts/groups
3. ✅ 150 employees seed + API tree view + interactive object detail UI
4. ✅ Create, rename, move, soft-delete, protected deletion, and tombstone API

- P1a Part 1 DONE: migration applied, seed proven idempotent (41 objects); committed f8578d1 + pushed.
- P1a Part 2 DONE: 150 employees seed + /api/domain/tree endpoint + web tree view; committed b23b332 + pushed.
- P1a Part 3 DONE: interactive tree + object detail view (DN, SID, GUID, UAC flags).
- P1a Part 4 DONE: object-detail API; create/rename/move/soft-delete; protected OU rule; tombstones; core DN builder used for domain/root DNs.
- P1a COMPLETE: 23 core tests + 9 server API tests pass; lint/build/structure pass;
  2 Playwright tests pass.
- P1b DONE: seeded NVT-DC01/02 + per-DC bad-password/last-logon state; 5/30/30
  lockout flow; simulated audit trail; lastLogonTimestamp metadata; UI for state,
  audit, and replication history.
- P1b COMPLETE: 29 core tests + 12 server API tests + 3 Playwright tests pass;
  lint/build/structure pass; seed idempotency verified.
- P1b lockout slice COMPLETE: 29 core + 19 server API tests (count corrected after
  object-lifecycle spec) + 3 Playwright specs; lint/build/structure pass; seed
  idempotent. Acceptance GAPS (reset 4724 / unlock 4767, password policy, LDAP
  filter, dormant lag) tracked in ROADMAP §0 — phase not fully accepted yet.
- Docs handoff (Option C): README rewritten (setup/architecture/demos/5-min video
  storyboard), ROADMAP = future-work plan, p1a phase doc added.

## P2a: Groups & Group Policy ✅ COMPLETE
 - **Status:** Complete (commit b2f483d)
 - **Commit:** `b2f483d` (2026-01-28)
 - **Duration:** ~12 hours
-- **Remaining:**
-  - Part 4: API endpoints (POST /groups, GET /groups/:id/members, etc.)
-  - Part 5: UI (groups tab, GPO editor, RSoP view)
- **Delivered:**
  - Core groups logic (parsing, nesting, effective membership)
  - Core GPO logic (LSDOU, link order, Block/Enforced, security filtering)
  - Schema (Gpo, GpoLink, PasswordSettingsObject)
  - Seed (Default Domain Policy, Default DC Policy, Privileged PSO)
  - API (groups CRUD, GPO RSoP, gpupdate)
  - UI (groups tab, Group Policy panel, gpupdate action)
  - E2E (3 acceptance tests)
- **Acceptance:** All criteria passing
   - ✅ LSDOU precedence
   - ✅ Enforced beats Block
   - ✅ Security filtering exclusion
   - ✅ PSO overrides domain policy  

## Resume note
Phase: P2c Part 2a — logon-trace builder (pure core).
Last completed: Kerberos + DNS cores green at c53c7e3 (193 core tests); remote URL corrected to AD-Simulator.git; AD_PORT export name and schema gaps confirmed.
Next: 208 core tests green + commit → Part 2b (migration: DnsRecord + Share models, DomainController FSMO/GC/isOnline; seed; trace API).