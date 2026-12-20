# P1b — Identity, Lockout, Audit, and Per-DC State

## Scope

- Pure lockout and replication rules in `packages/core`.
- Seed the two lab domain controllers: NVT-DC01 and NVT-DC02.
- Store non-replicated account state per DC (bad-password count/time and last logon).
- Simulate logon attempts without accepting or storing real passwords.
- Record simulated Windows security events using the existing shared event IDs.
- Expose the identity, DC-state, audit, and replication actions through the API and UI.

## Lab policy

- [SIMPLIFIED] Account lockout threshold: 5 failed attempts.
- [SIMPLIFIED] Observation window: 30 minutes.
- [SIMPLIFIED] Lockout duration: 30 minutes.
- [SIMPLIFIED] `badPwdCount` remains DC-local; lockout status is reflected across both
  lab DCs immediately because the simulator uses one shared SQLite database.

## Acceptance

1. Re-seeding creates exactly two domain controllers and is idempotent.
2. Core tests prove threshold, observation-window reset, lockout duration, and
   deterministic replication conflict resolution using injected time/state.
3. API tests prove failed/successful logon state is DC-specific, audit events are
   recorded, lockout blocks attempts, and expiry permits a later attempt.
4. The UI can select a DC, simulate credential outcomes, and display lockout and
   audit state; Playwright verifies the complete UI/API/database flow.
5. `pnpm lint`, `pnpm build`, `pnpm test`, and `pnpm e2e` pass.

## Fidelity notes

- [SIMPLIFIED] Logon requests represent credential outcomes (`valid` or `invalid`);
  the simulator does not store or validate real passwords.
- [SIMPLIFIED] Replication is logical over a shared store; lockout status is
  immediately visible to both lab DCs.
- [VERIFY] Lockout propagation details and update timing for replicated attributes
  vary by Windows configuration; this lab deliberately uses immediate shared state.

## Demo

1. Run `pnpm db:seed`, then `pnpm dev`.
2. Open the Identity & Lockout panel and choose an account and domain controller.
3. Simulate five invalid credential outcomes at one DC; observe the account lock.
4. Confirm the second DC shows the shared lockout and inspect the audit records.
5. Advance virtual time by 30 minutes in the panel, then simulate
   a valid outcome and inspect per-DC last logon and replication metadata.

## Status

- [x] Two domain controllers seed idempotently; account state is initialized per DC.
- [x] Pure lockout and deterministic replication conflict rules have tests.
- [x] API and UI flows record success/failure/lockout events and show per-DC state.
- [x] Lockout expiry clears state and allows a later simulated successful logon.
- [x] Virtual time can be advanced through the simulator API and UI.
- [x] Lint, build, structure, unit/API, and Playwright acceptance checks pass.
