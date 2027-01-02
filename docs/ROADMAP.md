# ROADMAP.md — future work & parked ideas

Strict phase order. Each entry: goal → acceptance (from PROJECT_BRIEF) → build
sketch (locked-tree paths only) → estimate. Parked ideas at the bottom need an
ADR before building. Nothing here is "in progress".

## 0. Completion backlog (do BEFORE opening new phases)

### P1b gaps (brief acceptance not yet met)
- ✅ **Password reset + manual unlock** (~2 h) — DONE —  POST reset (4724, sets pwdLastSet=0,
  identity-verification note required) and POST unlock (4767) in modules/identity;
  UI buttons on the Identity panel; API tests. Reset ≠ change (4723 needs old pw).
- ✅ **Password policy math** (~3 h) — DONE — core/password-policy: history 24, max age 42 d,
  min age 1 d, min length 7, complexity on (real defaults); change (4723) rejects
  with the right reason per rule; hashes stored (FIDELITY: real AD uses NT hashes).
- ✅**LDAP filter search** (~3 h) — core/ldap-filter: =, &, |, !, *, >=, <=, presence,
  bit-AND 1.2.840.113556.1.4.803; golden-file tests; search endpoint with
  base/onelevel/subtree + page size 1000.
- ✅**Dormant-account lag** (~2 h) — lastLogonTimestamp updates only when older than
  ~14 d minus random 0–5 d offset [VERIFY]; UI shows imprecision; seed one ~90-day
  stale user as the first scripted incident.

### P1a UX gaps
- ✅ ADUC Find box, right-hand list columns, status bar (count + current DN),
  properties tabs (General/Account/Member Of/Organization) (~3 h);
  GPO-link-to-CN=Users rejection stub test (with P2a).

## P2a — Groups & Group Policy (next phase, ~10–14 h)
- ✅ **Security vs distribution;** scopes + single-domain nesting rules; effective
  membership incl. primary group; AGDLP. GPO: LSDOU precedence, link order,
  Enforced beats Block, security filtering, versionNumber, refresh 90±30 min
  (DCs 5 min), gpupdate/gpresult RSoP view.
- ✅ Build: core/groups + core/gpo (pure + unit tests); schema Gpo/GpoLink/PSO;
  modules/gpo… lives under directory per locked tree; web ad-console tabs + RSoP;
  seed Default Domain Policy + Default Domain Controllers Policy; PSO for admins.
- ✅ Acceptance: nested membership correct; illegal nesting rejected; LSDOU +
  Enforced-beats-Block + filtering-exclusion RSoP cases; PSO overrides domain policy.

## P2b — Delegation, tiering, protected accounts (~8 h)
OU-scoped ACEs + Delegation wizard; Tier 0/1/2 separate admin accounts;
AdminSDHolder/SDProp (60 min, PDC Emulator) sets adminCount=1 → delegated help
desk DENIED on protected accounts even inside the OU; denials audited.
Build: core/delegation; directory module checks; web wizard + tier badges.
Acceptance: delegate resets inside OU, denied outside, denied on Domain Admin.

## P2c — Infrastructure views & protocol traces (~10 h)
core/kerberos + core/dns; DNS zone with A/SRV (_ldap._tcp.dc._msdcs, _kerberos,
_gc); full DNS→AS-REQ(pre-auth)→TGT(10 h/renew 7 d)→TGS→service-ticket trace with
ports (53/88/464/389/636/3268/445); skew >5 min fails; faults: wrong DNS, one/both
DCs down; shares/printers with effective access = most restrictive.
Build: web features/infra; trace viewer component.

## P3a — Help desk core (~16–20 h)
modules/helpdesk (NO directory imports before P4); core/sla +
core/business-calendar (the most test-worthy module). INC/REQ numbering,
transition table, Impact×Urgency matrix, Pending pauses SLA (reason required),
Resolved→auto-close 3 business days + reopen window, merge keeps history,
approvals, notifications log, local login, minimal reports.
Acceptance: full lifecycle with exactly one correct breach across weekend +
holiday; invalid transitions rejected; every SLA edge unit-tested.

## P3b — Intake, knowledge, scenarios (~12 h)
Phone log + caller-verification script; simulated mailbox→ticket; KB lifecycle;
~10 deterministic scenarios (locked account, expired pw, disabled, wrong OU,
missing group, GPO conflict, DNS misconfig, DC outage, dormant review,
social-engineering reset caller); problem records group repeating incidents.

## P4 — Integration (~10 h, wiring not rewriting)
modules/integration is the ONLY directory↔helpdesk meeting point. Login =
simulated Kerberos/LDAP; roles from AD groups (AGDLP payoff); ticket actions
respect delegation + verification, audit BOTH sides linked by ticket number;
new-hire/offboarding runbooks; 4625 burst auto-opens security ticket.

## P5 — Career & gamification (~6 h)
core/points; daily quotas (~5 tickets + 1 call), six-step ladder [propose for
approval], leaderboard, tutorial. Points only for verifiably correct fixes.

## P6 — Deferred (LOCKED until requested)
Multi-DC replication lag, multi-domain UI, sites/subnets, Change management,
WMI/loopback, Recycle Bin restore, CSAT, CSV import, real read-only LDAP facade.

## Parked engineering (ADR required first)
- TS 7 native compiler when typescript-eslint supports it (#12518).
- Prisma 7 + prisma.config.ts (tree amendment; removes package.json#prisma warning).
- Postgres provider swap (core untouched).
- scripts/migrate.mjs wrapper (tree amendment) so `db:migrate` resolves the SQLite
  URL exactly like seed/reset — ends the CLI-vs-runtime path drift permanently.
- Dedupe tests/api/object-lifecycle.test.ts vs directory-mutations.test.ts
  (overlapping coverage; keep the richer one).
- eslint-plugin-react-hooks; shadcn/ui vendored into components/ui; dark-mode toggle.
- GPO authoring UI + group-membership editor (P2a acceptance covered by API tests).

- Password-hash cost ordering: run cheap policy checks (length/complexity/name/
  age) before `matchesPasswordHistory`, and skip the history scan entirely on
  admin reset where history is bypassed. Saves ~25 scrypt calls per rejected
  change. Needs a full-function rewrite verified against the real file — a
  nested-block diff lost the `!check.ok` guard, `storePassword`, and a closing
  brace, breaking all 15 suites.

- Seed RID allocation: fixtures use hardcoded RIDs (2000-2003, 3001-3003) while
  the create-object endpoint allocates sequentially from the same space. A fresh
  fixture whose RID was already consumed by a test-created row fails to seed with
  P2002 on objectSid. Reserve an explicit fixture band the allocator skips, or
  derive fixture RIDs from max+1 at seed time.

