# FIDELITY.md — where the simulator simplifies real AD/ITSM

Tags: [SIMPLIFIED] deliberate simplification · [ASSUMPTION] choice to veto ·
[RISK] known gap · [VERIFY] confirm against real behavior (see VERIFY.md).
Append every phase; never delete history.

## P0 — Foundation
- [SIMPLIFIED] No wire protocols. We simulate AD/ITSM *semantics* in TypeScript;
  no real LDAP/Kerberos/DNS traffic. Real AD speaks LDAP (389/636), Kerberos (88),
  etc. — we model their effects, not their packets.
- [SIMPLIFIED] One SQLite database via Prisma. Real AD stores ntds.dit per DC with
  multi-master replication; we model replication logically in P1b, not physically.
- [SIMPLIFIED] One virtual clock + one seeded RNG. Real time is wall-clock and
  GUIDs/random are non-deterministic; ours is injectable + fast-forwardable so
  tests and demos are reproducible.
- [SIMPLIFIED] Auth P0–P3a injects a fixed lab persona (Jordan Blake). Real AD
  authenticates via Kerberos/NTLM; local login arrives P3a, AD-backed login P4.
- [ASSUMPTION] Domain `novatide.local` (lab convention). Real AD should use a
  subdomain of an owned public domain; `.local` collides with mDNS. Taught, not hidden.
- [ASSUMPTION] Single DirectoryObject table (ADR-004). Mirrors AD's single flat
  database; per-type tables would be a refactor, not a fidelity gain.
- [SIMPLIFIED] Deterministic DB identities: explicit string IDs + a fixed lab
  domain SID (no Prisma cuid()/random), so seeds/tests/scenarios reproduce. Real
  AD generates random objectGUID/SID; ours come from the seeded RNG (P1a).
- [SIMPLIFIED] No DB wall-clock defaults (@default(now())); meaningful timestamps
  are set from the virtual clock when introduced (P1b), keeping time deterministic.