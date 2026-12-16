// @ts-check
import js from "@eslint/js";
import globals from "globals";
import tseslint from "typescript-eslint";

// Locked rules (docs/PROJECT_BRIEF.md): dependency direction + one clock + one RNG.
// The cross-module repository ban is added in P1a, when server modules exist.
export default tseslint.config(
  {
    ignores: [
      "**/node_modules/**",
      "**/dist/**",
      "coverage/**",
      "test-results/**",
      "playwright-report/**",
      "apps/server/prisma/migrations/**",
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  { languageOptions: { globals: { ...globals.node } } },
  {
    files: ["apps/web/**/*.{ts,tsx}"],
    languageOptions: { globals: { ...globals.browser } },
  },
  // One virtual clock, one seeded RNG. Everything else is deterministic.
  {
    files: ["**/*.{ts,tsx,js,mjs,cjs,mts,cts}"],
    ignores: ["packages/core/src/clock/**", "packages/core/src/rng/**"],
    rules: {
      "no-restricted-syntax": [
        "error",
        {
          selector: "NewExpression[callee.name='Date']",
          message: "new Date() banned outside core/clock — inject the virtual clock.",
        },
        {
          selector: "CallExpression[callee.name='Date']",
          message: "Date() banned outside core/clock — inject the virtual clock.",
        },
        {
          selector:
            "CallExpression[callee.object.name='Date'][callee.property.name='now']",
          message: "Date.now() banned outside core/clock — inject the virtual clock.",
        },
        {
          selector:
            "CallExpression[callee.object.name='Math'][callee.property.name='random']",
          message: "Math.random() banned outside core/rng — use the seeded RNG.",
        },
      ],
    },
  },
  // shared imports nothing from the monorepo.
  {
    files: ["packages/shared/**"],
    rules: {
      "no-restricted-imports": ["error", { patterns: ["@hds/*"] }],
    },
  },
  // core imports only shared; never frameworks or apps.
  {
    files: ["packages/core/**"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            "@hds/server",
            "@hds/web",
            "fastify",
            "@prisma/client",
            "react",
            "react-dom",
          ],
        },
      ],
    },
  },
  // web: types-only from core (constants live in shared); never server code.
  {
    files: ["apps/web/**"],
    rules: {
      "@typescript-eslint/no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "@hds/core",
              allowTypeImports: true,
              message: "Web imports TYPES only from core; constants live in @hds/shared.",
            },
          ],
          patterns: [
            {
              group: ["@hds/core/*"],
              allowTypeImports: true,
              message: "Web imports TYPES only from core; constants live in @hds/shared.",
            },
            {
              group: ["@hds/server", "@hds/server/*"],
              message: "Web must never import server code.",
            },
          ],
        },
      ],
    },
  },
);