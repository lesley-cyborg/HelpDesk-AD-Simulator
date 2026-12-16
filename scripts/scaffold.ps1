# ForgeDesk P0 scaffold. Creates the locked P0 skeleton. Idempotent: never
# overwrites an existing file. Run from anywhere; repo root = parent of /scripts.
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot

$dirs = @(
  '.github', '.github/workflows',
  'docs', 'docs/phases', 'docs/lessons',
  'scripts',
  'packages/shared/src', 'packages/shared/src/constants',
  'packages/core/src', 'packages/core/src/clock', 'packages/core/src/rng',
  'apps/server/prisma', 'apps/server/prisma/migrations', 'apps/server/prisma/seed',
  'apps/server/src', 'apps/server/src/config', 'apps/server/src/plugins',
  'apps/server/src/modules', 'apps/server/tests', 'apps/server/tests/api',
  'apps/web/src', 'apps/web/src/app', 'apps/web/src/components', 'apps/web/src/lib',
  'apps/web/e2e'
)

# P0 stub files ONLY (later-phase files are filled in later parts / phases).
$files = @(
  'AGENTS.md', 'README.md', 'package.json', 'pnpm-workspace.yaml', 'tsconfig.base.json',
  '.editorconfig', '.gitignore', '.env.example',
  '.github/copilot-instructions.md', '.github/workflows/ci.yml',
  'docs/PROJECT_BRIEF.md', 'docs/PROGRESS.md', 'docs/DECISIONS.md', 'docs/ROADMAP.md',
  'docs/FIDELITY.md', 'docs/VERIFY.md', 'docs/GLOSSARY.md', 'docs/phases/p0-foundation.md',
  'scripts/check-structure.mjs', 'scripts/reset-db.mjs', 'scripts/seed.mjs',
  'packages/shared/src/index.ts',
  'packages/shared/src/constants/uac-flags.ts',
  'packages/shared/src/constants/event-ids.ts',
  'packages/shared/src/constants/well-known-rids.ts',
  'packages/shared/src/constants/ports.ts',
  'packages/core/src/clock/index.ts', 'packages/core/src/clock/clock.ts',
  'packages/core/src/clock/clock.test.ts',
  'packages/core/src/rng/index.ts', 'packages/core/src/rng/rng.ts',
  'packages/core/src/rng/rng.test.ts',
  'apps/server/prisma/schema.prisma',
  'apps/server/src/main.ts', 'apps/server/src/app.ts', 'apps/server/src/config/index.ts',
  'apps/server/src/plugins/clock.ts', 'apps/server/src/plugins/auth.ts',
  'apps/server/src/plugins/errors.ts', 'apps/server/src/plugins/logging.ts',
  'apps/web/src/main.tsx',
  'apps/web/src/app/App.tsx', 'apps/web/src/app/Shell.tsx',
  'apps/web/src/app/routes.tsx', 'apps/web/src/app/LockedNav.tsx',
  'apps/web/src/lib/api.ts', 'apps/web/src/lib/query.ts'
)

$newDirs = 0; $newFiles = 0
foreach ($d in $dirs) {
  $p = Join-Path $root $d
  if (-not (Test-Path $p)) { New-Item -ItemType Directory -Path $p -Force | Out-Null; $newDirs++ }
}
foreach ($f in $files) {
  $p = Join-Path $root $f
  if (-not (Test-Path $p)) { New-Item -ItemType File -Path $p -Force | Out-Null; $newFiles++ }
}
Write-Host "Scaffold complete. Root: $root"
Write-Host "Created $newDirs new directories, $newFiles new stub files (existing files untouched)."
Write-Host "NOTE: stubs are EMPTY. Do not run pnpm install until Part 2 fills the manifests."