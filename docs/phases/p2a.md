# P2a — Groups & Group Policy

## Scope delivered
- core/groups: groupType parsing (security bit + scope), single-domain nesting rules,
  cycle-safe effective membership, implicit primary-group membership.
- core/gpo: LSDOU precedence, link order within a container, Block Inheritance,
  Enforced (processed last), security filtering (deny beats allow), versionNumber,
  refresh cadence (90 ± 30 min clients/servers, 5 min DCs).
- Schema: Gpo, GpoLink (container-scoped), PasswordSettingsObject; DirectoryObject
  gains gpoBlockInheritance.
- Seed: Default Domain Policy (domain root), Default Domain Controllers Policy
  (Domain Controllers OU), privileged PSO on Domain Admins, Administrator → Domain Admins.
- API: /api/gpo/rsop/:id, /api/gpo/links (GET/POST with container rejection),
  /api/gpo/password-policy/:accountId, /api/gpo/gpupdate/:id,
  /api/groups/:id/members (GET/POST/DELETE), /api/groups/member-of/:objectId.
- UI: Group Policy section with RSoP table, winning GPO, skip reasons, container
  chain, Block Inheritance badges, gpupdate + /force; Identity panel shows the
  resolved password policy and its source.

## Acceptance → evidence
| Criterion | Evidence |
|---|---|
| Nested-group effective membership correct | tests/api/groups-membership.test.ts (user → Glob-A → Glob-B → Local) |
| Illegal nesting rejected | same file: 409 NESTING_NOT_ALLOWED (Domain Local into Global) |
| LSDOU precedence | tests/api/gpo-rsop.test.ts + core/gpo golden tests |
| Enforced beats Block Inheritance | tests/api/gpo-rsop.test.ts (Block blocks Default Domain Policy; Enforced survives) |
| Security-filtering exclusion | tests/api/gpo-rsop.test.ts (allow-list miss → not-allowed) |
| PSO overrides domain policy | tests/api/pso-policy.test.ts + e2e/group-policy.spec.ts |

## Demo script (verified by the commands below)
1. `pnpm db:reset && pnpm db:seed` — 192 objects, 2 GPOs, 2 links, 1 PSO.
2. Group Policy → target `user-1000` → RSoP shows Default Domain Policy applied and winning.
3. Tick `/force`, Run gpupdate → "reapplied all settings", next refresh 60–120 min.
4. Identity & Lockout → Account `Administrator` → policy hint reads PSO, min length 14.
5. Switch to a seeded employee → hint reads Default Domain Policy, min length 7.
6. `curl -s -X POST localhost:3001/api/gpo/links -H 'content-type: application/json'
   -d '{"gpoId":"gpo-default-dc-policy","containerId":"obj-cn-users"}'` → 409 CONTAINER_NOT_LINKABLE.

## Parked (ROADMAP)
GPO authoring UI (create GPO, toggle Enforced/Block, edit security filter) and a
group-membership editor. Acceptance for those paths is covered by API tests with
real fixtures; the UI is a later slice.