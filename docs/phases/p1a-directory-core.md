# P1a — Directory Service Foundation

## Scope
Forest→tree→domain→OU model; built-ins seeded; 150 employees / 8 departments;
DN/GUID/SID/RID logic in core; create/rename/move/soft-delete with protection and
tombstones; interactive tree + object properties.

## Acceptance (brief) vs status
- [x] Create user in OU → correct DN and SID (API tests)
- [x] Duplicate sAMAccountName / UPN / CN rejected (409)
- [x] Move preserves objectGUID and objectSID; DN recomputes
- [x] Protected OU cannot be deleted (Domain Controllers OU → 409)
- [x] Seed idempotent (191 objects, twice identical)
- [ ] ADUC Find box, right-list columns, status-bar DN, properties tabs — UX gap,
      tracked in ROADMAP §0
- [ ] GPO link to CN=Users rejected (stub test) — lands with P2a

## Demo
1. `pnpm db:reset && pnpm db:seed && pnpm dev`
2. Expand Novatide → Employees → IT; click a user: DN/SID/GUID/UAC badges.
3. API: POST create OU under Novatide → PATCH rename → PATCH move to root →
   DELETE → appears in /api/domain/tombstones.
4. DELETE Domain Controllers OU → 409 PROTECTED_FROM_DELETION.

## Status
Core slice COMPLETE (23→29 core tests; mutations + lifecycle API tests green).
UX gaps above are open SHOULD items; do not claim full P1a acceptance until closed.