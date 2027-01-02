# P2b — Delegation, tiering, protected accounts

## Scope delivered
- `core/delegation`: ACE evaluation, protected-account precedence, SDProp cadence,
  tier-crossing rule (pure, unit-tested).
- Schema: `AccessControlEntry`; `tier` and `adminCount` on `DirectoryObject`.
- Seed: `tier0.admin` (T0), `hd.tier1` (T1), `ws.tier2` (T2); three tiered computer
  assets (DC T0, server T1, workstation T2); Finance OU reset/unlock ACEs.
- API: ACE list/create/delete; `POST /api/simulator/sdprop`;
  `POST /api/delegation/tier-check`; delegation enforced in reset/unlock.
- UI: tier badges on users and computers, ACE table on OU properties, SDProp
  button, host-centric tier-crossing check.

## Acceptance
| Criterion | Evidence |
|---|---|
| Delegate resets a user in the delegated OU | `delegation-enforcements` — Finance reset 200 |
| Denied outside the delegated OU | core `no-ace` + ACE scope tests |
| Denied on a Domain Admin inside the OU | API 403 `DELEGATION_DENIED` / `protected-account`; e2e tier badge + protected note |
| Tier-0 credential on a lower-tier host flagged | `delegation-tier-check` (6 tests); e2e FLAGGED on NVT-WS01, PERMITTED for same tier |
| Denied actions audited | reset/unlock write 4724/4767; SDProp writes 4780 |

## Demo script
1. `pnpm db:reset && pnpm db:seed` → expect objects 198, users 157.
2. `pnpm dev`. Find `Tier0 Admin` → tier badge **Tier 0** + protected-account note.
3. Find `Finance` → ACE table shows `resetPassword` / `unlockAccount` for `user-hd-tier1`.
4. Identity & Lockout → **Run SDProp** → stamped count; event 4780 in the audit list.
5. Find `NVT-WS01` → badge **Tier 2**. Pick `Tier0 Admin` → **Check tier crossing**
   → **FLAGGED**, reason "credential exposure risk".
6. Switch to `Workstation Admin Tier2` → check again → **PERMITTED**.

## Simplifications
- SDProp stamps `adminCount=1` only; the AdminSDHolder ACL overwrite is not modeled.
- The tier rule reports a violation; it does not block logon (real enforcement
  needs authentication-policy silos / logon restrictions).
- `actorId` comes from the request body, not an authenticated token.
- Computer placement: DC in `ou-domain-controllers`, server/workstation in `ou-it`.
- Tier-check credential picker lists seeded fixtures only.

## Known gaps (parked in ROADMAP)
- Shared-account audit-risk demo (SHOULD, not built).
- Effective-permissions calculator; inheritance-depth UI.
- Seed RID band collides with the sequential allocator.