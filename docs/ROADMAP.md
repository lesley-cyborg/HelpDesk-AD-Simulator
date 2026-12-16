# ROADMAP.md — parked ideas (scope creep refused here, not forgotten)

Post-P6 / nice-to-have (do NOT build during P0–P6 without an ADR):
- Adopt TS 7 native compiler once typescript-eslint supports it (issue #12518).
- Migrate Prisma 6 -> 7 (needs prisma.config.ts tree-amendment ADR).
- Swap SQLite -> Postgres (Prisma provider change; core untouched).
- Replace the simulator with a real LDAP backend (the payoff of pure core logic).
- shadcn/ui components vendored into apps/web/src/components/ui (P1a, ADR-005).
- eslint-plugin-react-hooks + stricter web lint (post-P0).
- Dark-mode toggle, leaderboard/points polish (COULD items, parked).