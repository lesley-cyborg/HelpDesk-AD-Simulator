# VERIFY.md — claims to confirm against real behavior before relying on them

## Verified (with evidence)
- TS 7.0.2 is the native Go compiler; typescript-eslint supports >=4.8.4 <6.1.0
  -> pin TS 5.9.3 (ADR-007).
- Prisma 7 removed package.json#prisma + requires prisma.config.ts -> pin 6.19.3.
- pnpm 11 removed onlyBuiltDependencies; allowBuilds map enforced (postinstalls ran).
- Vite 8 (rolldown) + @vitejs/plugin-react 6 + @tailwindcss/vite 4.3.5 compatible.
- effect ReDoS fixed 3.22.1 (GHSA-7589-6fvf-x4pw); override applied, audit clear of it.
- deepmerge-ts stack exhaustion (GHSA-ggr8-5vv4-36mx) fixed only in v8 (major).
  Accepted risk (ADR-008): @prisma/config merges OUR config only — no untrusted or
  recursive input reaches deepmerge in this lab, so exploitability is negligible.
  Revisit when Prisma bumps @prisma/config (prisma/orm#30052).

## To verify when implemented (by phase)
- P1a: UAC flag bit values; well-known RIDs/SIDs (Administrator 500, Guest 501,
  Domain Admins 512, etc.); DN escaping rules; sAMAccountName <=20 / UPN rules.
- P1b: lastLogon (non-replicated, per-DC) vs lastLogonTimestamp (replicated,
  ~14-day granularity); badPwdCount/lockout semantics; replication metadata.
- P2a: GPO processing order (LSDOU: Local, Site, Domain, OU), enforcement/blocking,
  security filtering; PSO precedence.
- P3a: ITIL incident vs request vs problem; SLA pause-on-hold semantics.
Each item: confirm against Microsoft docs / real behavior, then move to Verified.