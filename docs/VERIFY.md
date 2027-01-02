# VERIFY.md — claims to confirm against real behavior before relying on them

## Verified (with evidence)

- TS 7.0.2 is the native Go compiler; typescript-eslint supports >=4.8.4 <6.1.0
  -> pin TS 5.9.3 (ADR-007).
- Prisma 7 removed package.json#prisma + requires prisma.config.ts -> pin 6.19.3.
- pnpm 11 removed onlyBuiltDependencies; allowBuilds map enforced (postinstalls ran).
- Vite 8 (rolldown) + @vitejs/plugin-react 6 + @tailwindcss/vite 4.3.5 compatible.
- effect ReDoS fixed 3.22.1 (GHSA-7589-6fvf-x4pw); override applied, audit clear of it.
- deepmerge-ts stack exhaustion (GHSA-ggr8-5vv4-36mx) fixed in v8. The pnpm
  override pins ^8.0.3 over @prisma/config's 7.1.5 dependency. Its only runtime
  call passes plain `deepmerge` to c12 for the developer-owned Prisma config.
  Verified with Prisma schema validation, client generation, recursive-graph
  merge reproduction, 44 unit/API tests, lint/build, and
  `pnpm audit --audit-level high` (no advisories).
  Revisit when Prisma updates @prisma/config (prisma/orm#30052).



## P2b — Delegation and SDProp
- AdminSDHolder template contents and which groups trigger protection (verify
  RID list matches real AD: 512 Domain Admins, 518 Schema Admins, 519 Enterprise
  Admins, 544 Administrators, plus operators groups).
- SDProp interval is 60 minutes on PDC Emulator only; other DCs do not run it.
- Whether `adminCount` can be manually cleared or if SDProp re-stamps it on the
  next cycle (real AD: SDProp re-stamps if the user is still in a protected group).

## P2a: Groups & Group Policy
- [ ] Open Group Policy panel
- [ ] Select Administrator → RSoP shows Default Domain Policy
- [ ] Run gpupdate → success message with refresh time
- [ ] Run gpupdate /force → "Reapplied all settings"
- [ ] Select regular user → RSoP shows same GPOs
- [ ] Open user properties → Groups tab → Member Of shows Domain Users
- [ ] Try to add Domain Admins to Domain Local group → rejected (AGDLP)
- [ ] Check password policy hint → Administrator shows "14 characters" (PSO)
- [ ] Check password policy hint → regular user shows "7 characters" (domain default)

## P2a Part 3b — to confirm on Microsoft Learn / a lab DC
- Default Domain Policy GUID {31B2F340-016D-11D2-945F-00C04FB984F9} and Default
  Domain Controllers Policy GUID {6AC1786C-016F-11D2-945F-00C04FB984F9}.
- Default Domain Policy is linked at the domain root; Default Domain Controllers
  Policy at the Domain Controllers OU, both link order 1, not enforced.
- Whether a PSO applied to a global security group reaches a user via that
  group's membership (our assumption) or requires direct user application.
- Forest-root Administrator's default group memberships beyond Domain Admins.  


## Verified at P1a (schema + seed, sourced)

- UAC values for Administrator (66048), Guest/krbtgt (66050): MS Learn KB305144.
- Well-known RIDs (500 Administrator, 501 Guest, 502 krbtgt, 512 Domain Admins,
  etc.): MS Learn "Security identifiers".
- Group groupType negative = security, positive = distribution. Real values:
  -2147483646 = Global Security, -2147483644 = Domain Local Security,
  -2147483640 = Universal Security. We use Global Security for built-ins.
- CN=Users/CN=Computers/CN=Builtin are containers, NOT OUs. GPOs cannot link to
  them (reject the link in P2a). Teach why real admins redirect new objects to OUs.
- Domain Controllers OU is protected from accidental deletion by default.
- P1a: DN escaping/building, sAMAccountName format, UPN format, objectGUID/SID
  generation, and protected Domain Controllers OU behavior are covered by tests.
  Tombstone retention behavior remains a lab simplification; confirm real deletion
  and restore semantics when P1b+ adds lifecycle work.
- Non-replicated `badPwdCount` and `lastLogon` are stored per DC
  (Microsoft Learn, https://learn.microsoft.com/en-us/windows/win32/ad/attributes).
- Bad-password maintenance compares the prior badPasswordTime to the effective
  observation window, resets to one when outside the window, and applies the
  threshold to lockoutTime ([MS-SAMR] account lockout state maintenance,
  https://learn.microsoft.com/en-us/openspecs/windows_protocols/ms-samr/11b31f55-f447-4a63-bbf7-be4c4853c23e).
- Reset vs change vs unlock are distinct actions/rights: 4724 admin reset (old
  password unknown), 4723 user change (old password known), 4767 unlock.
  Source: Ultimate Windows Security encyclopedia (4767 entry)  MS Learn.
- Complexity verified on Microsoft Learn "Password must meet complexity
  requirements": no samAccountName (check skipped if < 3 chars) and no displayName
  token >= 3 chars (split on comma, period, hyphen, underscore, space, #, tab);
  characters from three of five categories.
- Default Domain Policy values (history 24, max age 42 d, min age 1 d, min length 7)
  cross-checked against AWS Managed Microsoft AD docs, which mirror Windows defaults.
- 0xC0000071 = expired password (same NTLM 4776 error-code table).

## Verified at P0 (shared constants, sourced)

- UAC bit flags  composites (512/514/4096/532480): MS Learn KB305144. FIDELITY:
  LOCKOUT & PASSWORD_EXPIRED are computed (msDS-User-Account-Control-Computed),
  not writable UAC bits — model read-only in P1b.
- Well-known RIDs/SIDs: MS Learn "Security identifiers". Builtin domain id = 32;
  domain SID = S-1-5-21-<sub1>-<sub2>-<sub3>-<RID>; objectGUID never changes,
  objectSID changes on cross-domain move (old SID -> sIDHistory).
- AD ports + RPC dynamic 49152-65535: MS Learn firewall article. NTLM 4776 error
  codes (C000006A wrong pwd, C0000234 locked, C0000072 disabled, C0000224
  must-change-at-next-logon) verified for the P1b/P4 identity engine.
- Security event IDs (4624/4625/4740/4767/4776/5136...): Ultimate Windows Security
  Encyclopedia + MS Sentinel reference.

## To verify when implemented (by phase)

- P1a: DN escaping rules; sAMAccountName <=20 / UPN rules; objectGUID/SID generation.
  (UAC flags  RIDs/SIDs already verified at P0 — see above.)
- P2a: GPO processing order (LSDOU: Local, Site, Domain, OU), enforcement/blocking,
  security filtering; PSO precedence.
- P3a: ITIL incident vs request vs problem; SLA pause-on-hold semantics.
  Each item: confirm against Microsoft docs / real behavior, then move to Verified.
- PSO ranking: direct-user link beats group link; lowest precedence within a link type
- Enforced-vs-enforced across levels: we process the deeper link last. Confirm on a lab DC."

## P2a: Groups & Group Policy
- [ ] Open Group Policy panel
- [ ] Select Administrator → RSoP shows Default Domain Policy
- [ ] Run gpupdate → success message with refresh time
- [ ] Run gpupdate /force → "Reapplied all settings"
- [ ] Select regular user → RSoP shows same GPOs
- [ ] Open user properties → Groups tab → Member Of shows Domain Users
- [ ] Try to add Domain Admins to Domain Local group → rejected (AGDLP)
- [ ] Check password policy hint → Administrator shows "14 characters" (PSO)
- [ ] Check password policy hint → regular user shows "7 characters" (domain default)

## P2c — Kerberos
- Check ordering in AS-REQ: does a real KDC evaluate the pre-auth timestamp
  (skew) before verifying the pre-auth proof, and verify the proof before
  returning account-state errors (disabled / locked / expired)? Our order is
  skew -> pre-auth -> account state.
- Which KRB error code a Windows KDC actually returns for each account state:
  KDC_ERR_CLIENT_REVOKED vs KDC_ERR_NAME_EXP vs a generic pre-auth failure.
- Whether a service ticket's endtime is always clamped to the TGT endtime, and
  how the RENEWABLE / RENEWABLE-OK flags affect the service ticket's renew-till.
- Boundary behaviour at exactly the skew tolerance and exactly ticket expiry
  (we treat exactly-5-minutes as tolerated and exactly-expiry as expired).

## P2c — DNS / SRV
- Exact AD service-locator names in a real zone: `_ldap._tcp.dc._msdcs.<domain>`,
  `_kerberos._tcp.<domain>`, `_gc._tcp.<domain>` (plus site-scoped variants and
  `_kpasswd._tcp`, which we do not model yet).
- RFC 2782 weighted selection: confirm the running-sum boundary behaviour and
  that weight-0 records are meant to have a small but non-zero chance.
- What a Windows client actually does when the preferred DNS server answers but
  is not authoritative for the zone — does it fall back to the alternate server,
  and after what timeout? Our model fails the lookup immediately.
- Whether a client retries the next SRV target on connection failure, and how
  many it tries before giving up.

## P2c — logon trace ordering
- Confirm the real client order: SRV lookup, then AS-REQ, then TGS-REQ, then the
  LDAP bind — and whether a cached valid TGT genuinely suppresses the AS-REQ on
  a subsequent logon (our `skipped` outcome).
- Confirm which conversation reports clock skew: we fail at AS-REQ, not DNS.
- Whether an LDAP simple bind can still fail after a successful TGS-REQ (e.g.
  signing/channel-binding requirements). We model it as always succeeding.
- Whether the client retries the next SRV target on Kerberos failure as well as
  on connection failure; we only retry within the DNS step.



