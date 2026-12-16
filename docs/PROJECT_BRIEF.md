# REPOSITORY STRUCTURE (AUTHORITATIVE, LOCKED)
Single source of truth for every file path. Do not create files/dirs outside this
tree. ADR-002 tool-required files are marked. check-structure.mjs enforces it.

HelpDesk-AD-Simulator/
├─ AGENTS.md
├─ README.md
├─ package.json                      # root scripts + shared dev tooling
├─ pnpm-workspace.yaml
├─ tsconfig.base.json
├─ eslint.config.js                  # (ADR-002) dependency + clock/RNG rules
├─ .editorconfig
├─ .gitignore
├─ .env.example
├─ .github/
│  ├─ copilot-instructions.md
│  └─ workflows/ci.yml               # P0: lint + test + structure check
├─ docs/
│  ├─ PROJECT_BRIEF.md               # this brief, verbatim
│  ├─ PROGRESS.md                    # phase status + resume note
│  ├─ DECISIONS.md                   # short ADRs
│  ├─ ROADMAP.md                     # parked nice-to-haves
│  ├─ FIDELITY.md                    # real vs simplified behavior
│  ├─ VERIFY.md                      # [VERIFY] items + resolutions
│  ├─ GLOSSARY.md                    # taught terms
│  ├─ phases/                        # one file per phase: scope, acceptance, demo
│  └─ lessons/                       # one file per taught lesson
├─ scripts/
│  ├─ check-structure.mjs            # P0: fails on paths outside the tree
│  ├─ reset-db.mjs                   # P0
│  ├─ seed.mjs                       # P0: idempotent
│  └─ scaffold.ps1                   # P0: creates the P0 skeleton
├─ packages/
│  ├─ shared/                        # P0: types + constants ONLY
│  │  ├─ package.json                # (ADR-002)
│  │  ├─ tsconfig.json               # (ADR-002)
│  │  └─ src/
│  │     ├─ constants/               # uac-flags, event-ids, well-known-rids, ports
│  │     └─ index.ts
│  └─ core/                          # PURE functions. No DB/HTTP/framework imports.
│     ├─ package.json                # (ADR-002)
│     ├─ tsconfig.json               # (ADR-002)
│     └─ src/
│        ├─ clock/                   # P0: virtual clock (THE time source)
│        ├─ rng/                     # P0: seeded RNG (THE randomness source)
│        ├─ dn/                      # P1a: DN parse/build/escape, GUID/SID/RID
│        ├─ lockout/                 # P1b
│        ├─ gpo/                     # P2a: LSDOU precedence, PSO
│        ├─ replication/             # P1b
│        ├─ password/                # P2b: generator, history
│        ├─ calendar/                # P2b: business hours, holidays
│        ├─ sla/                     # P3a
│        └─ runbooks/                # P4: step interpreter
├─ apps/
│  ├─ server/
│  │  ├─ package.json                # (ADR-002)
│  │  ├─ tsconfig.json               # (ADR-002)
│  │  ├─ .env.example                # (ADR-002)
│  │  ├─ prisma/
│  │  │  ├─ schema.prisma            # P0 base; extended P1a/P1b/P2a/P2b/P3a
│  │  │  ├─ migrations/
│  │  │  └─ seed/
│  │  ├─ src/
│  │  │  ├─ main.ts                  # P0
│  │  │  ├─ app.ts                   # P0
│  │  │  ├─ config/                  # P0
│  │  │  ├─ plugins/                 # P0: clock, auth, errors, logging
│  │  │  └─ modules/
│  │  │     ├─ directory/            # P1a (routes, service, repository, schemas)
│  │  │     ├─ audit/                # P1b
│  │  │     ├─ identity/             # P1b auth engine; P4 login
│  │  │     ├─ gpo/                  # P2a
│  │  │     ├─ policy/               # P2b
│  │  │     ├─ scenarios/            # P3b
│  │  │     ├─ helpdesk/             # P3a (NO directory imports)
│  │  │     └─ integration/          # P4: ONLY place directory <-> helpdesk meet
│  │  └─ tests/
│  │     ├─ api/                     # P0 first; grows each phase
│  │     └─ scenarios/               # P3b acceptance suite
│  └─ web/
│     ├─ package.json                # (ADR-002)
│     ├─ tsconfig.json               # (ADR-002)
│     ├─ index.html                  # (ADR-002)
│     ├─ vite.config.ts              # (ADR-002)
│     ├─ playwright.config.ts        # (ADR-002)
│     ├─ src/
│     │  ├─ main.tsx                 # P0
│     │  ├─ app/                     # P0: shell, routing, locked-nav
│     │  ├─ components/              # P0 base; grows
│     │  ├─ lib/                     # P0: api client, query client
│     │  └─ features/
│     │     ├─ ad-console/           # P1a -> P2b
│     │     ├─ helpdesk/             # P3a
│     │     ├─ learn/                # P5
│     │     └─ scenarios/            # P3b
│     └─ e2e/                        # P0 first spec; one per phase