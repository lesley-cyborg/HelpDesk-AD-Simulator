// Enforces the locked tree (docs/PROJECT_BRIEF.md) + ADR-002 additions.
// ADR-006 semantics: exact allowlist for controlled files; free-form source
// trees under listed src/tests/prisma/e2e dirs; generated artifacts ignored.
// Exit 0 = conformant; exit 1 = violation (prints each offending path).
import { readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(fileURLToPath(import.meta.url), "..", "..");

const IGNORE_DIRS = new Set([
  "node_modules", ".git", "dist", "coverage",
  "test-results", "playwright-report", ".vscode",
]);

const ROOT_FILES = new Set([
  "AGENTS.md", "README.md", "package.json", "pnpm-workspace.yaml",
  "tsconfig.base.json", ".editorconfig", ".gitignore", ".env.example",
  "eslint.config.js", "pnpm-lock.yaml",
]);

const GITHUB_FILES = new Set([
  ".github/copilot-instructions.md", ".github/workflows/ci.yml",
]);

const DOCS_FILES = new Set([
  "docs/PROJECT_BRIEF.md", "docs/PROGRESS.md", "docs/DECISIONS.md",
  "docs/ROADMAP.md", "docs/FIDELITY.md", "docs/VERIFY.md", "docs/GLOSSARY.md",
]);

const SCRIPT_FILES = new Set([
  "scripts/check-structure.mjs", "scripts/reset-db.mjs",
  "scripts/seed.mjs", "scripts/scaffold.ps1",
]);

const PACKAGE_ROOT_FILES = {
  "packages/shared": ["package.json", "tsconfig.json"],
  "packages/core": ["package.json", "tsconfig.json"],
  "apps/server": ["package.json", "tsconfig.json", ".env.example"],
  "apps/web": ["package.json", "tsconfig.json", "index.html", "vite.config.ts", "playwright.config.ts"],
};

// Anything beneath these is source/tests — names are free (phase discipline is
// enforced by us, not by this checker).
const SOURCE_ROOTS = [
  "packages/shared/src", "packages/core/src",
  "apps/server/src", "apps/server/tests", "apps/server/prisma",
  "apps/web/src", "apps/web/e2e",
];

const CONTROLLED_DIRS = new Set([
  ".github", ".github/workflows",
  "docs", "docs/phases", "docs/lessons",
  "scripts",
  "packages", "packages/shared", "packages/core",
  "apps", "apps/server", "apps/web",
]);

function isIgnoredFile(name) {
  if (name === ".env.example") return false;
  if (name === ".env" || name.startsWith(".env.")) return true;
  if (name.endsWith(".db") || name.endsWith(".db-journal")) return true;
  if (name.endsWith(".log")) return true;
  return false;
}

function underSourceRoot(rel) {
  return SOURCE_ROOTS.some((r) => rel === r || rel.startsWith(r + "/"));
}

function allowedFile(rel, name) {
  if (!rel.includes("/")) return ROOT_FILES.has(rel);
  if (GITHUB_FILES.has(rel) || DOCS_FILES.has(rel) || SCRIPT_FILES.has(rel)) return true;
  if (/^docs\/phases\/[^/]+\.md$/.test(rel)) return true;
  if (/^docs\/lessons\/[^/]+\.md$/.test(rel)) return true;
  const parent = rel.slice(0, rel.lastIndexOf("/"));
  const list = PACKAGE_ROOT_FILES[parent];
  return Array.isArray(list) && list.includes(name);
}

const violations = [];
function walk(dir) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const rel = relative(root, full).split(sep).join("/");
    const st = statSync(full);
    if (st.isDirectory()) {
      if (IGNORE_DIRS.has(entry)) continue;
      if (underSourceRoot(rel) || CONTROLLED_DIRS.has(rel)) {
        walk(full);
      } else {
        violations.push(`unknown directory: ${rel}/`);
      }
    } else {
      if (isIgnoredFile(entry)) continue;
      if (underSourceRoot(rel)) continue;
      if (allowedFile(rel, entry)) continue;
      violations.push(`stray file: ${rel}`);
    }
  }
}

walk(root);
if (violations.length > 0) {
  console.error("STRUCTURE CHECK FAILED:");
  for (const v of violations.sort()) console.error("  " + v);
  process.exit(1);
}
console.log("Structure OK: tree matches the locked structure (+ ADR-002).");