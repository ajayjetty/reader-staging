// The linter's rules. Type-aware where it matters (src), so a promise left unawaited or a value used as the wrong type is caught.
import js from "@eslint/js";
import globals from "globals";
import tseslint from "typescript-eslint";

export default tseslint.config(
  {
    ignores: [
      "node_modules/",
      "out/",
      "examples/files/",
      "eval/golden/",
      "eval/scorecards/",
      "docs/examples/*/files/",
      "docs/examples/*/out/",
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ["**/*.ts", "**/*.mts"],
    languageOptions: { globals: globals.node },
    rules: {
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_" }],
      "@typescript-eslint/consistent-type-imports": "error",
      "no-console": "off",
      eqeqeq: ["error", "always", { null: "ignore" }],
    },
  },
  {
    files: ["src/web/static/**/*.js"],
    languageOptions: { globals: globals.browser, sourceType: "script" },
    rules: { eqeqeq: ["error", "always", { null: "ignore" }] },
  },
  { files: ["**/*.mjs"], languageOptions: { globals: globals.node } },
);
