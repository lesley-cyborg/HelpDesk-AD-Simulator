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
- [SIMPLIFIED] objectGUID generation uses seeded RNG for determinism. Real AD
  assigns random GUIDs; ours reproduce from the same seed.
- [SIMPLIFIED] P1b stores lastLogon and badPwdCount per DC; lockoutTime and
  lastLogonTimestamp use one shared store.
- [SIMPLIFIED] No physical replication or replication lag. Changes are visible
  immediately across both simulated DCs. P1b records logical attribute metadata,
  but does not model network replication queues or USNs.
- [ASSUMPTION] Administrator UAC = 66048 (NORMAL_ACCOUNT | DONT_EXPIRE_PASSWORD).
  Real AD defaults to 512; we set DONT_EXPIRE as a common configured choice.
- [ASSUMPTION] Guest + krbtgt UAC = 66050 (NORMAL_ACCOUNT | DONT_EXPIRE_PASSWORD |
  ACCOUNTDISABLE). Both are disabled by default in real AD.
- [SIMPLIFIED] Group groupType values are negative (security groups) or positive
  (distribution). Real AD uses bitwise flags; we model the common subset.

## P1a — Directory Service Foundation

- [SIMPLIFIED] Deletion is represented by `isDeleted`, `deletedAt`, and `lastKnownDn`
  fields; the API exposes tombstones. Real AD uses deleted-object state and a
  tombstone lifetime, while our lab keeps the deleted row indefinitely.
- [ASSUMPTION] Protected objects reject deletion with HTTP 409, and objects with
  active children reject deletion. Domain Controllers OU is seeded protected.
- [SIMPLIFIED] New object GUIDs and SIDs use the seeded RNG and next available
  domain RID; real AD generates these according to its own identity algorithms.

## P1b — Identity, Lockout, Audit, and Per-DC State

- [SIMPLIFIED] The training lockout policy is 5 failures in a 30-minute
  observation window, followed by a 30-minute lockout. These are configurable
  phase inputs selected by the user, not Windows defaults.
- [SIMPLIFIED] Bad-password counters are local to the DC receiving each attempt.
  The shared lockoutTime makes a lockout immediately visible through both DCs.
- [SIMPLIFIED] Successful logons immediately update lastLogonTimestamp and create
  logical replication metadata; real AD applies its own update frequency and
  replication behavior.
- [SIMPLIFIED] Logon API requests supply a valid/invalid outcome, not a password.
  No credential is stored or checked.
- [SIMPLIFIED] Audit records imitate selected Windows event IDs and are simulator
  records, not native Windows Security logs.

### P1b gap-fill — reset / change / unlock
- [SIMPLIFIED] Reset (4724) requires a free-text identity-verification note (>= 10
  chars) rather than a real scripted verification workflow. Reset sets
  pwdLastSet=0 and deliberately does NOT unlock (separate right).
- [SIMPLIFIED] Change (4723) takes a boolean "old credential valid" outcome; no
  password is stored or hashed yet. History/age/complexity math is the next slice
  (ROADMAP §0). Real AD stores NT hashes.
- [SIMPLIFIED] Unlock (4767) clears lockoutTime and every per-DC counter instantly;
  real AD clears counters as DCs learn of the unlock.
- [SIMPLIFIED] Passwords are hashed with scrypt (node:crypto, 64-byte key) and a
  random per-user salt; real AD stores NT (MD4) hashes. Salts use
  crypto.randomBytes — a deliberate exception to the seeded-RNG rule, because a
  predictable salt is a vulnerability. Hashes and salts are never returned by the API.
- [SIMPLIFIED] newPassword is optional on reset/change: omitted = force-change
  flag only (the ADUC checkbox); supplied = a full policy-checked password set.
- Real: max-age expiry fails a correct bind with 0xC0000071; DONT_EXPIRE_PASSWORD
  and max age 0 disable expiry. History 24 / max 42 d / min 1 d / min length 7 /
  complexity on are the real Default Domain Policy values.
- [VERIFY] Admin reset bypassing history and min age (length/complexity still
  enforced) is our reading of the documented behaviour; confirm on a lab DC.
- [SIMPLIFIED] LDAP search scope is O(n) over all objects. Real AD uses indexes
  for large directories; our 191-object dataset is fine.
- [SIMPLIFIED] Page size 1000 is a hard cap; we return `truncated: true` if the
  result set exceeds it. Real AD uses paged-results controls with cookies.
- [ASSUMPTION] Attribute selection defaults to `id`, `cn`, `objectClass`, `dn`.
  Callers can request specific fields.  

## P2a Part 3b — seeded Group Policy fixtures
- Real: every domain has Default Domain Policy (domain root) and Default Domain
  Controllers Policy (DC OU), identified by fixed GUIDs. Simulated: same GUIDs in
  `gpcPath`, same link targets, link order 1, not enforced. No divergence.
- Real: domain password defaults are history 24 / max 42 d / min 1 d / length 7 /
  complexity on / reversible off. Simulated: stored verbatim in the GPO settings
  JSON. Divergence: none.
- [ASSUMPTION] Lockout 5 attempts / 30 min duration / 30 min window is a
  CONFIGURED lab choice. The Windows default threshold is 0 (never lock).
- [SIMPLIFIED] Default Domain Controllers Policy settings are `{}`. The real GPO
  carries user-rights assignments and audit policy, outside our small catalog.
- [SIMPLIFIED] GPO settings/filter are JSON strings, not SYSVOL files; SQLite has
  no Json column type.
- Real: Administrator is a member of Domain Admins. Simulated: seeded explicitly
  (our earlier seed omitted it). [SIMPLIFIED] the forest-root Administrator also
  belongs to Enterprise/Schema Admins in real AD; not seeded yet.
- [SIMPLIFIED] PSO lockout values mirror the domain lab policy; PSO enforcement
  in the bind/password path is wired in Part 4, not yet active.
  
## P2a Part 4a — RSoP endpoint + GPO links
- Real: GPOs link to Site/Domain/OU only; containers (CN=Users, CN=Computers) are
  not linkable. Simulated: `createGpoLink` rejects non-domain/non-OU targets with
  409 CONTAINER_NOT_LINKABLE. Divergence: sites not modelled until P2c/P6.
- Real: Block Inheritance blocks all ancestor links, including Default Domain
  Policy; Enforced overrides it and is processed last. Simulated: identical,
  via core/gpo `evaluateRsop`. Divergence: none.
- Real: security filtering needs Read + Apply for the target's token.
  [SIMPLIFIED] one allow/deny list; deny beats allow; empty list = Authenticated
  Users. Token = object id + effective groups (incl. primary group).
- [ASSUMPTION] RSoP is computed for user/computer objects only; other classes
  return 400 RSOP_TARGET_INVALID.
- [SIMPLIFIED] ancestor chain uses one query per level (depth ≤ 5 here); a real
  directory would use an indexed ancestry lookup.

## P2a Part 4b — group membership API
- Real: nesting follows AGDLP direction (Global may hold Global; Domain Local may
  hold Global/Universal/Domain Local; Universal may hold Global/Universal).
  Simulated: `canNest` enforced server-side, 409 NESTING_NOT_ALLOWED. Divergence:
  cross-domain nesting not modelled (single domain).
- Real: primary group membership is implicit (no member link). Simulated: resolved
  from `primaryGroupId` matched against the group SID's RID. Divergence: none.
- Real: adds/removes log 4728/4732/4756 and 4729/4733/4757 by container scope.
  Simulated: identical IDs. Divergence: none.
- [SIMPLIFIED] cycles are tolerated by the resolver rather than rejected at write
  time; only self-membership is rejected. Real AD rejects circular nesting.

## P2a Part 4c — PSO precedence
- Real: a PSO replaces (does not merge with) the domain password policy for its
  targets. Simulated: `resolveEffectivePasswordPolicy` returns the PSO wholesale.
- [VERIFY] Ranking rule implemented: direct-to-user PSO outranks group-linked;
  within a link type the lowest precedence wins. Confirm against a lab DC.
- Real: with no PSO, the domain policy from Default Domain Policy applies.
  Simulated: read from that GPO's settings JSON. Divergence: none.
- Known gap (Part 5): the Identity panel still shows a static "min length 7"
  hint; it must render the resolved policy per account.

## P2a Part 5a — gpupdate + effective-policy endpoint
- Real: background refresh ~90 min with a random offset up to 30 min on
  clients/servers; every 5 min on DCs. Simulated: `nextRefreshDelayMs` from
  core/gpo, driven by the seeded RNG. Divergence: none.
- Real: `gpupdate /force` reapplies all settings, not just changed ones.
  [SIMPLIFIED] we report `reappliedAll` but do not track per-setting change
  detection, so a non-force run returns the same RSoP.
- [ASSUMPTION] DC detection = ancestor chain contains `ou-domain-controllers`.
  DC computer objects are not seeded as DirectoryObjects yet.
- Fixed gap: the Identity panel showed a hard-coded "min length 7"; it now
  renders the resolved policy and names its source (PSO vs Default Domain Policy).

## P2a Part 5b — RSoP view + gpupdate
- Real: gpresult/RSoP lists applied GPOs in precedence order and reports why others
  were excluded. Simulated: same, with skipReason ∈ blocked | denied | not-allowed |
  disabled-gpo | disabled-link. Divergence: no per-setting merge view (catalog is small).
- Real: gpupdate /force reapplies all settings. [SIMPLIFIED] we report reappliedAll
  but do not track per-setting change detection.
- [ASSUMPTION] DC detection for the 5-min cadence = ancestor chain contains
  ou-domain-controllers; DC computer objects are not seeded as DirectoryObjects.
- Known gap: the properties sheet's Member Of tab is still the P1a stub; the data
  is available at /api/groups/member-of/:objectId and will be wired in a later slice.  

## P2b: Groups & Group Policy
- **groupType bitmask**: Security (bit 31)  scope (bits 0–3: Global=2, Domain Local=4, Universal=8)
- **Nesting rules**: AGDLP (Accounts → Global → Domain Local → Permissions)
- **Effective membership**: Recursive resolution with cycle detection
- **LSDOU precedence**: Local → Site → Domain → OU (OU wins)
- **Link order**: Lower number = higher precedence within a container
- **Block Inheritance**: Stops parent GPOs from applying
- **Enforced**: Overrides Block Inheritance (processed last)
- **Security filtering**: deny beats allow; empty filter = Authenticated Users
- **PSO precedence**: Lowest number wins; direct user link beats group link
- **Refresh cadence**: 90 ± 30 min (clients/servers), 5 min (DCs)
- **gpupdate /force**: Reapplies all settings, not just changed

## P2b — Delegation, tiering, protected accounts
- Real: AdminSDHolder/SDProp runs every 60 min on PDC Emulator, stamps adminCount=1
  on protected group members, overwrites ACL. Simulated: `POST /api/simulator/sdprop`
  triggers the sweep; protected groups identified by RID (512, 518, 519, 544).
- Real: OU delegation grants specific rights (reset password, unlock, etc.) to
  principals. Simulated: `AccessControlEntry` model with principalId, right,
  scopeObjectId, inherits, deny flags.
- Real: Tier model (0/1/2) isolates credentials by privilege level. Simulated:
  `tier` field on DirectoryObject; UI shows badges; no cross-tier host enforcement
  yet (would require computer object tier tracking).
- [SIMPLIFIED] SDProp ACL overwrite is not modeled; we only stamp adminCount=1.
  Real AD replaces the entire security descriptor from AdminSDHolder template.
- [SIMPLIFIED] Delegation check uses `actorId` from request body; real AD uses
  the authenticated caller's token. P1b tests pass `actorId` explicitly.

## P2b Part 5a — tier-crossing rule wired end-to-end
- Real: a credential may only be used on assets of its own tier (0 = DC/AD,
  1 = servers, 2 = workstations). Simulated: `POST /api/delegation/tier-check`
  reads `tier` from both directory objects and calls core `tierViolation`.
- [ASSUMPTION] Computer placement: DC in `ou-domain-controllers`, server and
  workstation in `ou-it`. Real AD uses dedicated Servers / Workstations OUs.
- [ASSUMPTION] `hd.tier1` is labelled Tier 1. Microsoft's guidance is that
  account management inherits the tier of the accounts managed, so a help desk
  that can reset Tier-0 accounts is effectively Tier 0. [VERIFY] on Learn.
- [SIMPLIFIED] The rule reports a violation; it does not block the logon. Real
  enforcement needs authentication-policy silos / logon restrictions.

## P2c Part 1 — Kerberos ticket semantics
- Real: TGT 10 h, renewal to 7 days, service ticket 10 h, skew tolerance 5 min.
  Simulated: identical constants in `KERBEROS_POLICY`; pure functions take
  `nowMs` so the virtual clock drives every decision.
- Real: renewal does not extend the absolute renew-till. Simulated: `renewTgt`
  copies `renewUntilMs` unchanged — a day-6 renewal still dies on day 7.
- Real: a service ticket cannot outlive its TGT. Simulated: lifetime is
  `min(10 h, TGT remaining)`.
- [SIMPLIFIED] No crypto, no AP-REQ/AP-REP, no ticket flags. Service tickets
  inherit the TGT renewal window instead of modelling RENEWABLE individually.
- [SIMPLIFIED] `accountExpiresAtMs: null` means never; real AD uses 0 and
  int64-max sentinels.
- [ASSUMPTION] Failure-check order is skew -> pre-auth -> account state, so an
  unauthenticated caller cannot probe account existence. Logged in VERIFY.md.  

## P2c Part 2 — DNS service location 
- Real: clients locate DCs via SRV records; priority then weighted choice (RFC 2782); the SRV record carries the port. 
  Simulated: identical ordering in `orderSrvRecords`, port read from the record, no port constants duplicated. 
- Real: a client pointed at a non-authoritative DNS server cannot locate AD even when every DC is healthy. 
  Simulated: `not-authoritative` failure, which is the acceptance case "fails at the SRV step". 
- Real: one DC down, clients use another. Simulated: unavailable targets are skipped and the next ordered candidate is returned. 
- [SIMPLIFIED] No resolver, no caching/TTL, no recursion, no site-scoped locator names, no alternate-DNS fallback. A reachable-but-wrong server fails at once. - [SIMPLIFIED] Weighted choice takes an injected `RandomInt` callback rather than importing the RNG module, keeping the function pure and pinnable in tests.

## P2c Part 2a — logon trace
- Real: a domain logon is four separate conversations — DNS SRV lookup (53),
  Kerberos AS-REQ (88), TGS-REQ (88), LDAP bind (389). Simulated: `buildLogonTrace`
  composes the DNS and Kerberos cores into ordered, port-labelled steps and
  reports which step failed.
- Real: an expired TGT cannot be reused; the client must authenticate again.
  Simulated: a valid cached TGT marks AS-REQ `skipped`; an expired one re-runs
  AS-REQ with "re-authentication required" in the detail.
- Real: a client with a wrong DNS server cannot locate AD even when every DC is
  healthy. Simulated: the trace stops at `dns-srv` with `not-authoritative` and
  never reaches Kerberos.
- Real: one DC down, clients use another. Simulated: `availableTargets` filters
  the ordered SRV list, so the surviving DC is chosen and the trace completes.
- [SIMPLIFIED] The LDAP bind step always succeeds once a service ticket exists;
  no separate bind credential check, no SASL, no LDAPS variant.
- [ASSUMPTION] Ports are injected (`TracePorts`) rather than imported from
  shared, keeping this module dependency-free. The server supplies `AD_PORT`.

