# Phase 2a: Groups & Group Policy

**Status:** ✅ Complete  
**Commit:** `b2f483d`  
**Duration:** ~12 hours (estimate: 10–14 h)

## Scope

Delivered full group management and Group Policy simulation:

### Part 1 — Core Groups Logic
- `core/groups`: parsing `groupType` bitmask (security vs distribution, scope)
- Nesting rules (AGDLP: Global in Global, Universal in Universal, anything in Domain Local)
- Effective membership resolution with cycle detection
- `getUserMemberships()` for Member Of tab

### Part 2 — Core GPO Logic
- `core/gpo`: LSDOU precedence evaluation
- Link order within a container (lower = higher precedence)
- Block Inheritance vs Enforced (Enforced wins)
- Security filtering (deny beats allow, empty = Authenticated Users)
- Refresh cadence (90±30 min clients, 5 min DCs)

### Part 3 — Schema + Seed
- `Gpo`, `GpoLink`, `PasswordSettingsObject` models
- Default Domain Policy (password/lockout policy)
- Default Domain Controllers Policy
- Privileged Accounts PSO (min length 14, 30-day max age)
- Administrator → Domain Admins membership

### Part 4 — API
- `POST /api/groups/:id/members` with nesting validation
- `GET /api/groups/:id/members` (effective)
- `GET /api/groups/:id/members/direct`
- `DELETE /api/groups/:id/members/:memberId`
- `GET /api/gpo/rsop/:objectId` (full RSoP)
- `GET /api/gpo/links/:containerId`
- `POST /api/gpo/gpupdate/:objectId` (with optional `/force`)

### Part 5 — UI
- Groups tab in ObjectDetailPanel (Member Of)
- Group management UI (add/remove members with nesting checks)
- Group Policy panel (RSoP table + gpupdate action)
- E2E tests for all acceptance criteria

## Acceptance Criteria (all passing)

✅ **LSDOU precedence**: RSoP shows GPOs in Local → Site → Domain → OU order  
✅ **Enforced beats Block**: Enforced GPOs apply even when child blocks inheritance  
✅ **Security filtering exclusion**: GPOs with no matching security filter are skipped  
✅ **PSO overrides domain policy**: Administrator requires 14-char passwords (not 7)

## Test Coverage

- **Core:** 145 passing (116 existing + 29 new group/GPO tests)
- **Server:** 68 passing (46 existing + 22 new API tests)
- **E2E:** 9 passing (6 existing + 3 new group policy tests)

## Demo Script

1. **Open the app**: `pnpm dev`
2. **Navigate to Identity & Lockout**
3. **Select "Administrator"** → notice policy hint shows "14 characters" (PSO override)
4. **Select a regular user** (e.g., `user-1000`) → policy shows "7 characters" (domain default)
5. **Navigate to Group Policy**
6. **Select "Administrator"** → RSoP table shows applied GPOs
7. **Click "Run gpupdate"** → success message with next refresh time
8. **Check the box for "/force"** → run again → message says "Reapplied all settings"
9. **Open Object Properties** for a user → "Groups" tab shows Member Of
10. **Try to add Domain Admins to a Domain Local group** → rejected (AGDLP violation)

## Files Added/Modified

### Core
- `packages/core/src/groups/` (new directory, 4 files)
- `packages/core/src/gpo/` (new directory, 3 files)

### Server
- `apps/server/prisma/schema.prisma` (Gpo, GpoLink, PasswordSettingsObject)
- `apps/server/src/modules/directory/groups.service.ts` (new)
- `apps/server/src/modules/directory/gpo.service.ts` (new)
- `apps/server/src/modules/directory/gpo-rsop.service.ts` (new)
- `apps/server/src/app.ts` (routes)
- `apps/server/tests/api/groups-membership.test.ts` (new)
- `apps/server/tests/api/gpo.test.ts` (new)
- `apps/server/tests/api/gpo-rsop.test.ts` (new)

### Web
- `apps/web/src/app/GroupPolicyPanel.tsx` (new)
- `apps/web/src/app/App.tsx` (nav + routing)
- `apps/web/e2e/group-policy.spec.ts` (new)

### Docs
- `docs/phases/P2a.md` (this file)
- `docs/PROGRESS.md` (phase completion)
- `docs/FIDELITY.md` (Group Policy section)
- `docs/VERIFY.md` (GPO verification checklist)

## Known Simplifications

1. **No SYSVOL simulation**: GPO settings are stored as JSON in the database, not as files in a SYSVOL share.
2. **No WMI filtering**: GPOs apply to all targeted objects; no WMI filter support.
3. **No loopback processing**: User and computer policies are evaluated independently.
4. **Simplified refresh**: gpupdate is instant; no background timer in the UI.

## Next Phase

**P2b: Delegation, Tiering, Protected Accounts** (~8–10 h)
- Tier model (Tier 0/1/2)
- Delegation of Control wizard
- AdminSDHolder / SDProp protection
- Protected Users group